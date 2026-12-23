/**
 * The shops this deployment serves (DECISIONS.md ADR-054). Each shop has its own PostgreSQL database
 * (one Neon project per shop); nothing is shared between them except the code and Redis. Adding a
 * shop means adding its key here and its URL variables to the API's environment schema.
 */
export const SHOPS = ['shop1', 'shop2'] as const;

export type ShopKey = (typeof SHOPS)[number];

/** The live shop from before multi-shop: legacy session tokens and import jobs belong to it. */
export const DEFAULT_SHOP: ShopKey = 'shop1';

export function isShopKey(value: unknown): value is ShopKey {
  return typeof value === 'string' && (SHOPS as readonly string[]).includes(value);
}

type EnvLike = Readonly<Record<string, unknown>>;

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/** `SHOP1_DATABASE_URL` and `SHOP1_DIRECT_DATABASE_URL` for `shop1`, and so on. */
export function shopEnvNames(shop: ShopKey): { pooled: string; direct: string } {
  const prefix = shop.toUpperCase();
  return { pooled: `${prefix}_DATABASE_URL`, direct: `${prefix}_DIRECT_DATABASE_URL` };
}

/**
 * The pooled URL the API uses for `shop`. `shop1` falls back to `DATABASE_URL`, so the live shop keeps
 * working unchanged until `SHOP1_DATABASE_URL` is set.
 */
export function shopDatabaseUrl(shop: ShopKey, env: EnvLike): string | undefined {
  const own = nonEmpty(env[shopEnvNames(shop).pooled]);
  return own ?? (shop === DEFAULT_SHOP ? nonEmpty(env['DATABASE_URL']) : undefined);
}

/** The direct (non-pooled) URL migrations use for `shop`; `shop1` falls back to `DIRECT_DATABASE_URL`. */
export function shopDirectUrl(shop: ShopKey, env: EnvLike): string | undefined {
  const own = nonEmpty(env[shopEnvNames(shop).direct]);
  return own ?? (shop === DEFAULT_SHOP ? nonEmpty(env['DIRECT_DATABASE_URL']) : undefined);
}

/** Shops with a pooled URL, in `SHOPS` order. A shop without one is not served. */
export function configuredShops(env: EnvLike): ShopKey[] {
  return SHOPS.filter((shop) => shopDatabaseUrl(shop, env) !== undefined);
}
