import { Injectable } from '@nestjs/common';

import { AppError } from '../../../common/errors/app-error';
import { RequestContext, type ClientInfo } from '../../../common/http/request-context';
import { ShopContext } from '../../../infrastructure/prisma/shop-context';
import { ShopDatabases } from '../../../infrastructure/prisma/shop-databases';
import { RateLimiterService } from '../../../infrastructure/rate-limit/rate-limiter.service';
import { UnitOfWork } from '../../../infrastructure/unit-of-work/unit-of-work';
import { AuditService } from '../../audit';
import { AuthUsersRepository, type LoginCandidate } from '../persistence/auth-users.repository';

import { PasswordHasher } from './password-hasher';
import { SessionService } from './session.service';

import type { ShopKey } from '../../../infrastructure/prisma/shops';
import type { LoginInput } from '@pos/validation';

export interface LoginResult {
  userId: string;
  shop: ShopKey;
  token: string;
  expiresAt: Date;
}

const INVALID = 'Invalid username or password.';

type FailureReason = 'UNKNOWN_USER' | 'BAD_PASSWORD' | 'DISABLED';

/**
 * `login` (F-01, SYSTEM_DESIGN.md §2.1). One generic error for every failure, constant work for
 * unknown usernames, rate limits per username+IP and per IP, and an audit row either way.
 *
 * Multi-shop (ADR-054): the username is looked up shop by shop, the hinted shop first, and the shop
 * that holds it decides where the password is checked and the session is created. Usernames are
 * unique across shops, so the search stops at the first match and later shops stay asleep. The error
 * never says which shops were checked.
 */
@Injectable()
export class LoginService {
  constructor(
    private readonly users: AuthUsersRepository,
    private readonly hasher: PasswordHasher,
    private readonly sessions: SessionService,
    private readonly limiter: RateLimiterService,
    private readonly audit: AuditService,
    private readonly uow: UnitOfWork,
    private readonly request: RequestContext,
    private readonly shops: ShopContext,
    private readonly databases: ShopDatabases,
  ) {}

  async execute(input: LoginInput, hint: ShopKey | undefined): Promise<LoginResult> {
    const client = this.request.client();
    const ip = client.ip ?? 'unknown';
    await this.limiter.consume('login-ip', ip);
    await this.limiter.consume('login', `${input.username}|${ip}`);

    const order = this.databases.ordered(hint);
    for (const shop of order) {
      const user = await this.shops.run(shop, () => this.users.findForLogin(input.username));
      if (user !== null) {
        return this.shops.run(shop, () => this.signIn(shop, user, input.password, client));
      }
    }
    await this.hasher.verifyUnknownUser(input.password);
    // The failure is recorded in the first shop checked: its database is awake already.
    const first = order[0];
    if (first !== undefined) {
      await this.shops.run(first, () => this.recordFailure(null, 'UNKNOWN_USER'));
    }
    throw new AppError('UNAUTHENTICATED', INVALID);
  }

  private async signIn(
    shop: ShopKey,
    user: LoginCandidate,
    password: string,
    client: ClientInfo,
  ): Promise<LoginResult> {
    const valid = await this.hasher.verify(user.passwordHash, password);
    if (!valid || user.status !== 'ACTIVE') {
      await this.recordFailure(user.id, valid ? 'DISABLED' : 'BAD_PASSWORD');
      throw new AppError('UNAUTHENTICATED', INVALID);
    }
    return this.uow.run(async () => {
      const session = await this.sessions.create(user.id, client);
      await this.audit.record('auth.loginSucceeded', user.id, {
        entityType: 'user',
        entityId: user.id,
      });
      return { userId: user.id, shop, ...session };
    });
  }

  private recordFailure(userId: string | null, reason: FailureReason): Promise<void> {
    return this.uow.run(() =>
      this.audit.record('auth.loginFailed', null, {
        // The typed username is not stored: it may be a mistyped password.
        ...(userId === null ? {} : { entityType: 'user', entityId: userId }),
        metadata: { reason },
      }),
    );
  }
}
