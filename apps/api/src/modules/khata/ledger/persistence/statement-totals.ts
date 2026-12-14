import { Prisma } from '@pos/database';

import type { TransactionalClient } from '../../../../infrastructure/prisma/transactional-client';
import type { PartyKind, StatementRange, StatementTotals } from '../party-store';

const LEDGERS: Readonly<Record<PartyKind, { table: string; key: string }>> = {
  customer: { table: 'customer_ledger_entries', key: 'customer_id' },
  vendor: { table: 'vendor_ledger_entries', key: 'vendor_id' },
};

/**
 * A statement's totals in one statement over one party's entries (F-45, rule 2: SQL sums over
 * complete data, never sums of a page). The balance is Σ amounts (DATABASE.md §12), so the opening
 * balance is the sum before `from` and the closing balance the sum up to `to`; a file's snapshot
 * (`until`) leaves out anything posted after the download started.
 */
export async function statementTotals(
  db: TransactionalClient,
  kind: PartyKind,
  partyId: string,
  range: StatementRange,
): Promise<StatementTotals> {
  const { table, key } = LEDGERS[kind];
  const before =
    range.from === null ? Prisma.sql`false` : Prisma.sql`e.business_date < ${range.from}::date`;
  const upTo =
    range.to === null ? Prisma.sql`true` : Prisma.sql`e.business_date <= ${range.to}::date`;
  const within =
    range.from === null ? upTo : Prisma.sql`e.business_date >= ${range.from}::date AND ${upTo}`;
  const snapshot =
    range.until === null
      ? Prisma.empty
      : Prisma.sql`AND (e.created_at, e.id) <= (${range.until.createdAt}::timestamptz, ${range.until.id}::bigint)`;
  const [row] = await db.client.$queryRaw<StatementTotals[]>`
    SELECT coalesce(sum(e.amount) FILTER (WHERE ${before}), 0)::text AS opening,
           coalesce(sum(e.amount) FILTER (WHERE ${within} AND e.amount > 0), 0)::text AS raised,
           coalesce(-sum(e.amount) FILTER (WHERE ${within} AND e.amount < 0), 0)::text AS lowered,
           coalesce(sum(e.amount) FILTER (WHERE ${upTo}), 0)::text AS closing,
           count(*) FILTER (WHERE ${within})::int AS "entryCount"
    FROM ${Prisma.raw(table)} e
    WHERE e.${Prisma.raw(key)} = ${partyId}::uuid ${snapshot}`;
  if (row === undefined) throw new Error('aggregate returned no row');
  return row;
}
