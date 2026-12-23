import { DEFAULT_SHOP, isShopKey, type ShopKey } from '../../infrastructure/prisma/shops';

import type { SessionRequest } from '../../common/auth/principal';
import type { CookieOptions, Response } from 'express';

/**
 * Session cookie (ADR-011): `__Host-` prefix (Secure, Path=/, no Domain), HttpOnly, SameSite=Strict.
 * The web app and API are same-site (pos.<domain> → api.<domain>; localhost in development).
 */
export const SESSION_COOKIE = '__Host-pos_sid';

/**
 * Which shop to check first at the next login (ADR-054). Only an optimisation that avoids waking the
 * other shops' databases: the shop is always decided by the username and password.
 */
export const SHOP_HINT_COOKIE = 'shop_hint';

const BASE: CookieOptions = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' };
const HINT_MAX_AGE_MS = 365 * 24 * 3_600_000;

/** `<shop>.<secret>`, the secret being 32 random bytes as base64url (exactly 43 characters). */
const TOKEN_FORMAT = /^(?:([a-z0-9]{1,16})\.)?([\w-]{43})$/;

/**
 * Sessions created before multi-shop carry no shop prefix; they all live in shop1's database. Remove
 * this fallback once they have expired (SESSION_ABSOLUTE_DAYS after the multi-shop release, ADR-054).
 */
const LEGACY_SESSION_SHOP: ShopKey = DEFAULT_SHOP;

export interface SessionToken {
  /** Where to look the session up. A wrong prefix finds no row there, so it cannot cross shops. */
  shop: ShopKey;
  /** The random part; its SHA-256 is `sessions.token_hash`. */
  secret: string;
}

/**
 * The session token of an HTTP request (parsed by cookie-parser) or a WebSocket upgrade request,
 * where no Express middleware runs, so the raw `Cookie` header is read instead. An unknown shop
 * prefix is refused here, without touching any database.
 */
export function readSessionToken(request: SessionRequest): SessionToken | null {
  const match = TOKEN_FORMAT.exec(cookieOf(request, SESSION_COOKIE) ?? '');
  const shop = match?.[1] ?? LEGACY_SESSION_SHOP;
  const secret = match?.[2];
  return secret !== undefined && isShopKey(shop) ? { shop, secret } : null;
}

/** The shop the last login on this browser belonged to, if it names a known shop. */
export function readShopHint(request: SessionRequest): ShopKey | undefined {
  const hint = cookieOf(request, SHOP_HINT_COOKIE);
  return isShopKey(hint) ? hint : undefined;
}

function cookieOf(request: SessionRequest, name: string): string | undefined {
  const parsed = request.cookies?.[name];
  if (parsed !== undefined) {
    return parsed;
  }
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) {
      return value.join('=');
    }
  }
  return undefined;
}

export function setSessionCookie(
  response: Response,
  token: string,
  expiresAt: Date,
  now: Date,
): void {
  response.cookie(SESSION_COOKIE, token, {
    ...BASE,
    maxAge: Math.max(0, expiresAt.getTime() - now.getTime()),
  });
}

export function setShopHint(response: Response, shop: ShopKey): void {
  response.cookie(SHOP_HINT_COOKIE, shop, { ...BASE, maxAge: HINT_MAX_AGE_MS });
}

export function clearSessionCookie(response: Response): void {
  response.clearCookie(SESSION_COOKIE, BASE);
}
