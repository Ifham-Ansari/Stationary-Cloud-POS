import { Inject, Injectable } from '@nestjs/common';

import { ClockService } from '../../../common/time/clock.service';
import { APP_CONFIG, type AppConfig } from '../../../config/app-config';
import { CacheKeys } from '../../../infrastructure/cache/cache-keys';
import { CacheService } from '../../../infrastructure/cache/cache.service';
import { ShopContext } from '../../../infrastructure/prisma/shop-context';
import { ShopDatabases } from '../../../infrastructure/prisma/shop-databases';
import { SessionsRepository } from '../persistence/sessions.repository';
import { readSessionToken } from '../session-cookie';

import {
  REVOKED_MARKER,
  SESSION_CACHE_TTL_SECONDS,
  decodeCached,
  encodeCached,
  principalFromCache,
} from './session-cache';
import {
  hashSessionToken,
  newSessionToken,
  sessionCookieValue,
  tokenHashHex,
  type TokenHash,
} from './session-token';

import type { Principal, PrincipalResolver, SessionRequest } from '../../../common/auth/principal';
import type { ClientInfo } from '../../../common/http/request-context';
import type { ShopKey } from '../../../infrastructure/prisma/shops';

const HOUR = 3_600_000;
const TOUCH_AFTER_MS = 15 * 60_000;

/**
 * Server-side sessions (ADR-011, SYSTEM_DESIGN.md §2.2): creation on login and resolution on every
 * request. Redis holds a 300 s principal cache and revocation tombstones; PostgreSQL decides. A
 * session lives in its shop's database and its cookie names that shop (ADR-054): the row must exist
 * there, so the shop in a principal is never the client's choice.
 */
@Injectable()
export class SessionService implements PrincipalResolver {
  constructor(
    private readonly sessions: SessionsRepository,
    private readonly cache: CacheService,
    private readonly clock: ClockService,
    private readonly shops: ShopContext,
    private readonly databases: ShopDatabases,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Inside the login transaction, in the user's shop. Returns the cookie value and its expiry. */
  async create(userId: string, client: ClientInfo): Promise<{ token: string; expiresAt: Date }> {
    const shop = this.shops.require();
    const now = this.clock.now();
    const absoluteExpiresAt = new Date(
      now.getTime() + this.config.SESSION_ABSOLUTE_DAYS * 24 * HOUR,
    );
    const { token, tokenHash } = newSessionToken();
    await this.sessions.insert({
      userId,
      tokenHash,
      idleExpiresAt: this.idleExpiry(now, absoluteExpiresAt),
      absoluteExpiresAt,
      ip: client.ip,
      userAgent: client.userAgent,
    });
    await this.sessions.prune();
    return { token: sessionCookieValue(shop, token), expiresAt: absoluteExpiresAt };
  }

  async resolve(request: SessionRequest): Promise<Principal | null> {
    const token = readSessionToken(request);
    if (token === null || !this.databases.isConfigured(token.shop)) {
      return null;
    }
    const tokenHash = hashSessionToken(token.secret);
    const key = CacheKeys.session(token.shop, tokenHashHex(tokenHash));
    const raw = await this.cache.getRaw(key);
    if (raw === REVOKED_MARKER) {
      return null;
    }
    const now = this.clock.now();
    const cached = decodeCached(raw);
    if (cached !== null && now.getTime() < cached.expiresAt) {
      return principalFromCache(cached, token.shop);
    }
    return this.shops.run(token.shop, () => this.loadFromDatabase(token.shop, tokenHash, key, now));
  }

  private async loadFromDatabase(
    shop: ShopKey,
    tokenHash: TokenHash,
    key: string,
    now: Date,
  ): Promise<Principal | null> {
    const session = await this.sessions.findActive(tokenHash, now);
    if (session === null) {
      return null;
    }
    let idleExpiresAt = session.idleExpiresAt;
    if (now.getTime() - session.lastSeenAt.getTime() > TOUCH_AFTER_MS) {
      idleExpiresAt = this.idleExpiry(now, session.absoluteExpiresAt);
      await this.sessions.touch(session.id, now, idleExpiresAt);
    }
    const principal: Principal = {
      sessionId: session.id,
      userId: session.userId,
      role: session.role,
      shop,
      mustChangePassword: session.mustChangePassword,
    };
    if (principal.mustChangePassword) {
      return principal; // never cached: the flag must clear as soon as the password changes
    }
    const expiresAt = Math.min(idleExpiresAt.getTime(), session.absoluteExpiresAt.getTime());
    // NX: a fill racing a revocation can never overwrite the tombstone (SYSTEM_DESIGN.md §2.2).
    await this.cache.setRaw(
      key,
      encodeCached(principal, expiresAt),
      SESSION_CACHE_TTL_SECONDS,
      true,
    );
    return principal;
  }

  private idleExpiry(now: Date, absoluteExpiresAt: Date): Date {
    const idle = now.getTime() + this.config.SESSION_IDLE_HOURS * HOUR;
    return new Date(Math.min(idle, absoluteExpiresAt.getTime()));
  }
}
