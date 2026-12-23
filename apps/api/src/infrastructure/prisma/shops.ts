/**
 * The shop registry (ADR-054) for code outside the persistence layers: which shops exist and where
 * their databases are. It lives in `@pos/database` so the migration runner shares it; this file is
 * the API's single bridge to it (dependency rule `database-consumers`).
 */
export {
  DEFAULT_SHOP,
  SHOPS,
  configuredShops,
  isShopKey,
  shopDatabaseUrl,
  shopEnvNames,
  type ShopKey,
} from '@pos/database';
