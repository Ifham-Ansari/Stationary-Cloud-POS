import { describe, expect, it } from 'vitest';

import {
  configuredShops,
  isShopKey,
  shopDatabaseUrl,
  shopDirectUrl,
  shopEnvNames,
} from './shops.js';

const LEGACY = 'postgresql://legacy@localhost/one';
const ONE = 'postgresql://one@localhost/one';
const TWO = 'postgresql://two@localhost/two';

describe('shop registry (ADR-054)', () => {
  it('names each shop variable after the shop key', () => {
    expect(shopEnvNames('shop2')).toEqual({
      pooled: 'SHOP2_DATABASE_URL',
      direct: 'SHOP2_DIRECT_DATABASE_URL',
    });
    expect(isShopKey('shop1')).toBe(true);
    expect(isShopKey('shop3')).toBe(false);
    expect(isShopKey(undefined)).toBe(false);
  });

  it('falls back to DATABASE_URL and DIRECT_DATABASE_URL for shop1 only', () => {
    const env = { DATABASE_URL: LEGACY, DIRECT_DATABASE_URL: LEGACY };
    expect(shopDatabaseUrl('shop1', env)).toBe(LEGACY);
    expect(shopDirectUrl('shop1', env)).toBe(LEGACY);
    expect(shopDatabaseUrl('shop2', env)).toBeUndefined();
    expect(shopDirectUrl('shop2', env)).toBeUndefined();
    expect(configuredShops(env)).toEqual(['shop1']);
  });

  it('prefers the shop variables and ignores empty values', () => {
    const env = {
      DATABASE_URL: LEGACY,
      SHOP1_DATABASE_URL: ONE,
      SHOP2_DATABASE_URL: TWO,
      SHOP2_DIRECT_DATABASE_URL: '  ',
    };
    expect(shopDatabaseUrl('shop1', env)).toBe(ONE);
    expect(shopDatabaseUrl('shop2', env)).toBe(TWO);
    expect(shopDirectUrl('shop2', env)).toBeUndefined();
    expect(configuredShops(env)).toEqual(['shop1', 'shop2']);
    expect(configuredShops({ SHOP2_DATABASE_URL: TWO })).toEqual(['shop2']);
  });
});
