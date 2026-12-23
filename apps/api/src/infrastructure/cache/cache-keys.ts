import type { ShopKey } from '../prisma/shops';

/**
 * The only place Redis keys are built (INSTRUCTIONS.md §9). Every family is listed with its TTL
 * and invalidation in SYSTEM_DESIGN.md §6.2. Each environment has its own Redis, so keys carry
 * no environment prefix. Shops share one Redis (ADR-054), so everything holding shop data carries
 * the shop; rate limits stay global because they run before a shop is known (login) and are keyed
 * by values that are unique across shops (usernames, user ids, IPs).
 */
export const REDIS_NAMESPACE = 'pos:v1';

/** Reference-data families cached with generation-based invalidation. */
export const CACHE_FAMILIES = ['categories', 'settings'] as const;
export type CacheFamily = (typeof CACHE_FAMILIES)[number];

/** `pos:v1:shop2`: the prefix of one shop's keys and channels. */
export function shopNamespace(shop: ShopKey): string {
  return `${REDIS_NAMESPACE}:${shop}`;
}

export const CacheKeys = {
  session: (shop: ShopKey, tokenHashHex: string): string =>
    `${shopNamespace(shop)}:sess:${tokenHashHex}`,
  generation: (shop: ShopKey, family: CacheFamily): string =>
    `${shopNamespace(shop)}:gen:${family}`,
  reference: (shop: ShopKey, family: CacheFamily, generation: number, variant: string): string =>
    `${shopNamespace(shop)}:ref:${family}:g${String(generation)}:${variant}`,
  ai: (shop: ShopKey, feature: string, hash: string): string =>
    `${shopNamespace(shop)}:ai:${feature}:${hash}`,
  rateLimit: (bucket: string, key: string): string => `${REDIS_NAMESPACE}:rl:${bucket}:${key}`,
} as const;
