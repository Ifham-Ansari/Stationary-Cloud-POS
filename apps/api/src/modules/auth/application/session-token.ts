import { createHash, randomBytes } from 'node:crypto';

import type { ShopKey } from '../../../infrastructure/prisma/shops';

/** SHA-256 digest as Prisma's `Bytes` type expects it (a plain ArrayBuffer-backed Uint8Array). */
export type TokenHash = Uint8Array<ArrayBuffer>;

/** A new session secret (sent only in the cookie) and the hash stored in `sessions.token_hash`. */
export function newSessionToken(): { token: string; tokenHash: TokenHash } {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashSessionToken(token) };
}

export function hashSessionToken(token: string): TokenHash {
  return new Uint8Array(createHash('sha256').update(token).digest());
}

/** The cookie value: the shop whose database holds the session row, then the secret (ADR-054). */
export function sessionCookieValue(shop: ShopKey, secret: string): string {
  return `${shop}.${secret}`;
}

/** Hex form used in the session cache key. */
export function tokenHashHex(tokenHash: Uint8Array): string {
  return Buffer.from(tokenHash).toString('hex');
}
