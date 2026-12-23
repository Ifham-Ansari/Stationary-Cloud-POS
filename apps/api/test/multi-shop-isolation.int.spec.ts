import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ShopContext } from '../src/infrastructure/prisma/shop-context';
import { BootstrapAdminService } from '../src/modules/staff';

import { createUser, whoAmI } from './support/auth';
import { CATEGORIES } from './support/catalog';
import { errorCode, postGraphql } from './support/graphql-client';
import { CREATE_STAFF, asUser } from './support/staff';
import { signIn, startTwoShops, type TwoShops } from './support/two-shops';

/** Shop data never crosses shops (ADR-054): reads, forged cookies, usernames, temporary passwords. */
let shops: TwoShops;
let cookie1 = '';
let cookie2 = '';

const ME = '{ me { username mustChangePassword } }';
const CHANGE = 'mutation Change($input: ChangePasswordInput!) { changePassword(input: $input) }';
const categoryNames = async (cookie: string, headers: Record<string, string> = {}) => {
  const response = await postGraphql<{ categories: { nodes: { name: string }[] } }>(
    shops.h.url,
    CATEGORIES,
    { variables: { first: 50 }, headers: { cookie, ...headers } },
  );
  return response.body.data?.categories.nodes.map((node) => node.name) ?? errorCode(response);
};

beforeAll(async () => {
  shops = await startTwoShops();
  await shops.h.prisma().category.create({ data: { name: 'Shop One Pens' }, select: { id: true } });
  await shops.shop2
    .prisma()
    .category.create({ data: { name: 'Shop Two Ink' }, select: { id: true } });
  const one = await createUser(shops.h, { username: 'iso.one', role: 'ADMIN' });
  cookie1 = (await signIn(shops.h.url, one)).session ?? '';
});

afterAll(async () => {
  await shops.stop();
});

describe('a temporary password (create-admin, ADR-054)', () => {
  const bootstrap = (username: string, password: string) =>
    shops.h.app
      .get(ShopContext)
      .run('shop2', () =>
        shops.h.app.get(BootstrapAdminService).execute({ username, fullName: username, password }),
      );

  it('refuses a username another shop already uses', async () => {
    await expect(bootstrap('ISO.ONE', 'temporary-pass-1')).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    expect(await shops.shop2.prisma().user.count()).toBe(0);
  });

  it('allows only me, logout and changePassword until the admin sets a new password', async () => {
    await bootstrap('iso.two', 'temporary-pass-1');
    expect(await shops.h.prisma().user.count({ where: { username: 'iso.two' } })).toBe(0);
    const temporary =
      (await signIn(shops.h.url, { username: 'iso.two', password: 'temporary-pass-1' })).session ??
      '';
    expect(temporary).toMatch(/=shop2\./);
    const me = await asUser(shops.h.url, temporary, ME);
    expect(me.body.data).toEqual({ me: { username: 'iso.two', mustChangePassword: true } });
    expect(await categoryNames(temporary)).toBe('PASSWORD_CHANGE_REQUIRED');

    const changed = await asUser(shops.h.url, temporary, CHANGE, {
      input: { currentPassword: 'temporary-pass-1', newPassword: 'own-shop2-pass-1' },
    });
    expect(changed.body.data).toEqual({ changePassword: true });
    expect((await asUser(shops.h.url, temporary, ME)).body.data).toEqual({
      me: { username: 'iso.two', mustChangePassword: false },
    });
    cookie2 = temporary;
  });
});

describe('shop isolation (ADR-054)', () => {
  it("each shop's users read only their own shop's data, whatever the request says", async () => {
    expect(await categoryNames(cookie1)).toEqual(['Shop One Pens']);
    expect(await categoryNames(cookie2)).toEqual(['Shop Two Ink']);
    expect(await categoryNames(cookie1, { 'x-shop': 'shop2' })).toEqual(['Shop One Pens']);
    expect(await categoryNames(`${cookie2}; shop_hint=shop1`)).toEqual(['Shop Two Ink']);
  });

  it('rejects a session cookie whose shop prefix is forged, unknown or missing', async () => {
    const secret = cookie1.split('.').pop() ?? '';
    expect(await whoAmI(shops.h.url, `__Host-pos_sid=shop2.${secret}`)).toBe('UNAUTHENTICATED');
    expect(await whoAmI(shops.h.url, `__Host-pos_sid=shop9.${secret}`)).toBe('UNAUTHENTICATED');
    expect(await whoAmI(shops.h.url, '')).toBe('UNAUTHENTICATED');
    // An unprefixed cookie is a pre-multi-shop session, which can only be shop1's.
    expect(await whoAmI(shops.h.url, `__Host-pos_sid=${secret}`)).toBe('iso.one');
    const secret2 = cookie2.split('.').pop() ?? '';
    expect(await whoAmI(shops.h.url, `__Host-pos_sid=${secret2}`)).toBe('UNAUTHENTICATED');
  });

  it("creates staff in the admin's own shop, with usernames unique across shops", async () => {
    const input = (username: string) => ({
      input: { username, fullName: 'Till Two', password: 'till-two-pass-1', role: 'CASHIER' },
    });
    const taken = await asUser(shops.h.url, cookie2, CREATE_STAFF, input('Iso.One'));
    expect(errorCode(taken)).toBe('CONFLICT');
    expect(taken.body.errors?.[0]?.extensions?.['fieldErrors']).toHaveProperty('username');

    const created = await asUser(shops.h.url, cookie2, CREATE_STAFF, input('iso.till'));
    expect(created.body.errors).toBeUndefined();
    expect(await shops.shop2.prisma().user.count({ where: { username: 'iso.till' } })).toBe(1);
    expect(await shops.h.prisma().user.count({ where: { username: 'iso.till' } })).toBe(0);
    const again = await asUser(shops.h.url, cookie1, CREATE_STAFF, input('iso.till'));
    expect(errorCode(again)).toBe('CONFLICT');
  });
});
