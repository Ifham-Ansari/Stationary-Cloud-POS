import { existsSync } from 'node:fs';

import { configuredShops, isShopKey, type ShopKey } from '../infrastructure/prisma/shops';

/** Outside production, `apps/api/.env` supplies what the shell did not set (it never overrides). */
export function loadLocalEnv(): void {
  if (process.env['NODE_ENV'] !== 'production' && existsSync('.env')) {
    process.loadEnvFile('.env');
  }
}

/**
 * The shops a CLI acts on (ADR-054): one configured shop by key, or every configured shop for `all`
 * when `allowAll`. Throws a console message when the value names no configured shop.
 */
export function selectShops(value: string | undefined, allowAll: boolean): ShopKey[] {
  const configured = configuredShops(process.env);
  if (allowAll && value === 'all') {
    return configured;
  }
  if (isShopKey(value) && configured.includes(value)) {
    return [value];
  }
  const choices = allowAll ? [...configured, 'all'] : configured;
  throw new Error(
    `Choose a configured shop: ${choices.join(', ')}. A shop is configured when its ` +
      'SHOPn_DATABASE_URL (or DATABASE_URL for shop1) is set.',
  );
}
