import { encodeCursor } from '../../../common/pagination/cursor.codec';
import { toDateColumn } from '../../../common/time/date-column';

import { entryCursor } from './party-where';

import type { EntryCursor, LedgerRow, StatementWindow } from './party-store';

/** Statements read oldest first, so the running balance goes from opening to closing (F-45). */
const STATEMENT_SORT = 'CREATED_ASC';

export const STATEMENT_ORDER = [{ createdAt: 'asc' }, { id: 'asc' }] as const;

export function statementCursor(after: string | null | undefined): EntryCursor | null {
  return entryCursor(after, STATEMENT_SORT);
}

export function statementEndCursor(row: Pick<LedgerRow, 'createdAt' | 'id'>): string {
  return encodeCursor(STATEMENT_SORT, row.createdAt.toISOString(), row.id.toString());
}

/** Rows after `cursor` (exclusive) or up to `until` (inclusive), in `(created_at, id)` order. */
function beyond(cursor: EntryCursor, side: 'after' | 'upTo') {
  return side === 'after'
    ? {
        OR: [
          { createdAt: { gt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { gt: cursor.id } },
        ],
      }
    : {
        OR: [
          { createdAt: { lt: cursor.createdAt } },
          { createdAt: cursor.createdAt, id: { lte: cursor.id } },
        ],
      };
}

/**
 * Statement `where`: one party, the business dates of the period (none for the lifetime
 * statement), rows after the page cursor and, for a file, up to its snapshot. The ledger index
 * `(party, created_at, id)` serves it.
 */
export function statementWhere(
  partyField: 'customerId' | 'vendorId',
  partyId: string,
  window: StatementWindow,
) {
  const { from, to, cursor, until } = window;
  const bounds = [
    ...(cursor === null ? [] : [beyond(cursor, 'after')]),
    ...(until === null ? [] : [beyond(until, 'upTo')]),
  ];
  return {
    [partyField]: partyId,
    ...(from === null && to === null
      ? {}
      : {
          businessDate: {
            ...(from === null ? {} : { gte: toDateColumn(from) }),
            ...(to === null ? {} : { lte: toDateColumn(to) }),
          },
        }),
    ...(bounds.length === 0 ? {} : { AND: bounds }),
  };
}
