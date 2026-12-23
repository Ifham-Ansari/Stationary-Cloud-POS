import type { ErrorCode } from '@pos/contracts';

/**
 * An expected failure with a contract error code (API.md §4). `details` are safe to show to the
 * client (e.g. `fieldErrors`, `quote`, `retryAfterSeconds`) and go into `extensions`.
 */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: Readonly<Record<string, unknown>> = {},
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/** Every code that is not a plain 400 (bad input). */
const HTTP_STATUS: Partial<Record<ErrorCode, number>> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  PASSWORD_CHANGE_REQUIRED: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  INTERNAL_SERVER_ERROR: 500,
  AI_UNAVAILABLE: 503,
  CONFLICT: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  PRICE_CHANGED: 409,
  QUOTE_MISMATCH: 409,
  REFUND_EXCEEDS_REMAINING: 409,
  BALANCE_NOT_ZERO: 409,
  HAS_HISTORY: 409,
  LAST_ADMIN: 409,
};

/** HTTP status for REST responses carrying an error code. */
export function httpStatusFor(code: ErrorCode): number {
  return HTTP_STATUS[code] ?? 400;
}
