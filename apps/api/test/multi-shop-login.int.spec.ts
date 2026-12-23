import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createUser, whoAmI, type TestUser } from './support/auth';
import { flushTestRedis } from './support/services';
import { signIn, startTwoShops, type TwoShops } from './support/two-shops';

/** Two shops on one API instance (ADR-054): which database a sign-in reaches, and in what order. */
let shops: TwoShops;
let inShop1: TestUser;
let inShop2: TestUser;
const bootStatements = { shop1: -1, shop2: -1 };

beforeAll(async () => {
  shops = await startTwoShops();
  bootStatements.shop1 = shops.h.statements.count;
  bootStatements.shop2 = shops.shop2.statements.count;
  inShop1 = await createUser(shops.h, { username: 'ms.one' });
  inShop2 = await createUser(shops.h, { username: 'ms.two', shop: 'shop2' });
});

afterAll(async () => {
  await shops.stop();
});

const resetCounters = async (): Promise<void> => {
  await flushTestRedis(); // no login rate-limit carry-over between cases
  shops.h.statements.reset();
  shops.shop2.statements.reset();
};

describe('multi-shop sign-in (ADR-054)', () => {
  it('sends no statement to any shop database while starting', () => {
    expect(bootStatements).toEqual({ shop1: 0, shop2: 0 });
  });

  it('signs each user in to their own shop; the session and the hint name it', async () => {
    const one = await signIn(shops.h.url, inShop1);
    expect(one.session).toMatch(/^__Host-pos_sid=shop1\.[\w-]{43}$/);
    expect(one.hint).toBe('shop1');
    const two = await signIn(shops.h.url, inShop2);
    expect(two.session).toMatch(/^__Host-pos_sid=shop2\.[\w-]{43}$/);
    expect(two.hint).toBe('shop2');
    expect(await whoAmI(shops.h.url, two.session ?? '')).toBe('ms.two');
    expect(await whoAmI(shops.h.url, one.session ?? '')).toBe('ms.one');
  });

  it('checks the hinted shop first and stops at the first match', async () => {
    await resetCounters();
    expect((await signIn(shops.h.url, inShop2, 'shop2')).hint).toBe('shop2');
    expect(shops.h.statements.count).toBe(0); // shop1 was never asked
    expect(shops.shop2.statements.count).toBeGreaterThan(0);

    await resetCounters();
    expect((await signIn(shops.h.url, inShop1, 'shop1')).hint).toBe('shop1');
    expect(shops.shop2.statements.count).toBe(0);
  });

  it('falls back to the other shops when the hint is wrong, unknown or missing', async () => {
    for (const hint of ['shop1', 'nowhere', undefined]) {
      await resetCounters();
      const result = await signIn(shops.h.url, inShop2, hint);
      expect(result.session, String(hint)).toMatch(/=shop2\./);
      expect(shops.h.statements.count, String(hint)).toBeGreaterThan(0); // shop1 was tried first
    }
  });

  it('answers every failure with the same error, whichever shop was asked', async () => {
    await resetCounters();
    const attempts = [
      { username: 'ms.one', password: 'not-the-password' },
      { username: 'ms.two', password: 'not-the-password' },
      { username: 'ms.nobody', password: 'not-the-password' },
    ];
    for (const attempt of attempts) {
      const result = await signIn(shops.h.url, attempt, 'shop2');
      expect(result.code, attempt.username).toBe('UNAUTHENTICATED');
      expect(result.session, attempt.username).toBeUndefined();
      expect(result.hint, attempt.username).toBeUndefined();
    }
  });

  it('refuses public sign-up while two shops are configured', async () => {
    const response = await fetch(`${shops.h.url}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        query: 'mutation SignUp($input: SignUpInput!) { signUp(input: $input) }',
        variables: {
          input: {
            username: 'ms.self',
            fullName: 'Self Service',
            password: 'self-service-pass-1',
            role: 'CASHIER',
            signupSecret: 'x'.repeat(32),
          },
        },
      }),
    });
    const body = (await response.json()) as { errors?: { extensions?: { code?: unknown } }[] };
    expect(body.errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
  });
});
