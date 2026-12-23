import { describe, expect, it } from 'vitest';

import { SESSION_COOKIE, SHOP_HINT_COOKIE, readSessionToken, readShopHint } from './session-cookie';

import type { SessionRequest } from '../../common/auth/principal';

const SECRET = 'a'.repeat(43);

function withCookie(header: string): SessionRequest {
  return { headers: { cookie: header } } as SessionRequest;
}

describe('readSessionToken (ADR-054)', () => {
  it('reads the shop prefix and the secret', () => {
    expect(readSessionToken(withCookie(`${SESSION_COOKIE}=shop2.${SECRET}`))).toEqual({
      shop: 'shop2',
      secret: SECRET,
    });
  });

  it('treats a cookie from before multi-shop as shop1', () => {
    expect(readSessionToken(withCookie(`${SESSION_COOKIE}=${SECRET}`))).toEqual({
      shop: 'shop1',
      secret: SECRET,
    });
  });

  it('refuses unknown shops and malformed values without a lookup', () => {
    for (const value of [`shop9.${SECRET}`, `SHOP1.${SECRET}`, `.${SECRET}`, 'shop1.short', '']) {
      expect(readSessionToken(withCookie(`${SESSION_COOKIE}=${value}`))).toBeNull();
    }
    expect(readSessionToken(withCookie(''))).toBeNull();
  });

  it('prefers the parsed cookie of an HTTP request', () => {
    const request = {
      headers: { cookie: `${SESSION_COOKIE}=shop1.${SECRET}` },
      cookies: { [SESSION_COOKIE]: `shop2.${SECRET}` },
    } as unknown as SessionRequest;
    expect(readSessionToken(request)?.shop).toBe('shop2');
  });
});

describe('readShopHint', () => {
  it('accepts known shops only', () => {
    expect(readShopHint(withCookie(`${SHOP_HINT_COOKIE}=shop2`))).toBe('shop2');
    expect(readShopHint(withCookie(`${SHOP_HINT_COOKIE}=elsewhere`))).toBeUndefined();
    expect(readShopHint(withCookie('other=1'))).toBeUndefined();
  });
});
