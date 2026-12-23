import { afterEach, describe, expect, it, vi } from 'vitest';

import { assertLocalUrl, requireTestEnv, singleDatabaseEnv } from './env.js';

const saved = process.env['TEST_REDIS_URL'];
afterEach(() => {
  if (saved === undefined) {
    delete process.env['TEST_REDIS_URL'];
  } else {
    process.env['TEST_REDIS_URL'] = saved;
  }
});

describe('assertLocalUrl', () => {
  it.each([
    'postgresql://u:p@localhost:5432/db',
    'redis://127.0.0.1:6379',
    'postgresql://[::1]/db',
  ])('accepts local %s', (url) => {
    expect(() => {
      assertLocalUrl(url);
    }).not.toThrow();
  });

  it('refuses remote hosts so tests can never touch production', () => {
    expect(() => {
      assertLocalUrl('postgresql://u:p@ep-x.neon.tech/db');
    }).toThrow(/non-local host "ep-x.neon.tech"/);
  });
});

describe('requireTestEnv', () => {
  it('returns the value when set', () => {
    process.env['TEST_REDIS_URL'] = 'redis://localhost:6379';
    expect(requireTestEnv('TEST_REDIS_URL')).toBe('redis://localhost:6379');
  });

  it('fails loudly with instructions when missing', () => {
    delete process.env['TEST_REDIS_URL'];
    expect(() => requireTestEnv('TEST_REDIS_URL')).toThrow(/pnpm services:up/);
  });
});

describe('singleDatabaseEnv', () => {
  const LOCAL = 'postgresql://u:p@localhost:5432/e2e';

  it('blanks every shop URL, so only the test database is left', () => {
    vi.stubEnv('SHOP1_DATABASE_URL', 'postgresql://u:p@ep-x.neon.tech/live');
    vi.stubEnv('SHOP2_DIRECT_DATABASE_URL', 'postgresql://u:p@ep-y.neon.tech/live');
    vi.stubEnv('DATABASE_URL', 'postgresql://u:p@ep-x.neon.tech/live');
    const env = singleDatabaseEnv(LOCAL);
    expect(env['DATABASE_URL']).toBe(LOCAL);
    expect(env['SHOP1_DATABASE_URL']).toBe('');
    expect(env['SHOP2_DIRECT_DATABASE_URL']).toBe('');
    expect(JSON.stringify(Object.values(env))).not.toContain('neon.tech/live');
    vi.unstubAllEnvs();
  });

  it('refuses a remote database', () => {
    expect(() => singleDatabaseEnv('postgresql://u:p@ep-x.neon.tech/db')).toThrow(/non-local/);
  });
});
