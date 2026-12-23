import { shopNamespace } from '../cache/cache-keys';

import type { ShopKey } from '../prisma/shops';

/** Who receives an event (API.md §7.1): all staff, admins only, or one user. */
export type Audience = 'staff' | 'admin' | `user:${string}`;

const USER_AUDIENCE = /^user:[0-9a-f-]{36}$/;

export function userAudience(userId: string): Audience {
  return `user:${userId}`;
}

export function isAudience(value: string): value is Audience {
  return value === 'staff' || value === 'admin' || USER_AUDIENCE.test(value);
}

/**
 * Redis channel carrying one audience's events in one shop (SYSTEM_DESIGN.md §6.2, ADR-054): a
 * shop's sockets subscribe to its own channels only, so events never cross shops.
 */
export function channelFor(shop: ShopKey, audience: Audience): string {
  return `${shopNamespace(shop)}:ev:${audience}`;
}
