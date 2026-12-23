import { USER_ROLES, type UserRole } from '@pos/contracts';

import type { Principal } from '../../../common/auth/principal';
import type { ShopKey } from '../../../infrastructure/prisma/shops';

export const SESSION_CACHE_TTL_SECONDS = 300;
export const REVOKED_MARKER = 'REVOKED';

/** What the session cache stores under `CacheKeys.session(shop, hash)` (SYSTEM_DESIGN.md §2.2). */
export interface CachedPrincipal {
  sessionId: string;
  userId: string;
  role: UserRole;
  expiresAt: number;
}

function isUserRole(value: unknown): value is UserRole {
  return (USER_ROLES as readonly unknown[]).includes(value);
}

export function encodeCached(principal: Principal, expiresAt: number): string {
  const { sessionId, userId, role } = principal;
  return JSON.stringify({ sessionId, userId, role, expiresAt } satisfies CachedPrincipal);
}

export function decodeCached(raw: string | null): CachedPrincipal | null {
  if (raw === null || raw === REVOKED_MARKER) {
    return null;
  }
  try {
    const { sessionId, userId, role, expiresAt } = JSON.parse(raw) as Record<string, unknown>;
    return typeof sessionId === 'string' &&
      typeof userId === 'string' &&
      typeof expiresAt === 'number' &&
      isUserRole(role)
      ? { sessionId, userId, role, expiresAt }
      : null;
  } catch {
    return null;
  }
}

/**
 * The principal of a cache hit. Only sessions without a temporary password are ever cached (the
 * flag must clear the moment the password changes), so a cached session never has one.
 */
export function principalFromCache(cached: CachedPrincipal, shop: ShopKey): Principal {
  return {
    sessionId: cached.sessionId,
    userId: cached.userId,
    role: cached.role,
    shop,
    mustChangePassword: false,
  };
}
