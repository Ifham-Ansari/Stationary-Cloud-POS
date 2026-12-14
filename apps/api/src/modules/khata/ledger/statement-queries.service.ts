import { Injectable } from '@nestjs/common';

import { monthOf, monthRange, type BusinessDate, type BusinessMonth } from '@pos/domain';

import { AppError } from '../../../common/errors/app-error';
import { moneyText } from '../../../common/graphql/scalars';
import { ClockService } from '../../../common/time/clock.service';

import { entryPage, toEntryView, type LedgerEntryView } from './party-queries.service';
import { statementFileName, statementSheet, type StatementFile } from './statement-sheet';
import { statementCursor, statementEndCursor } from './statement-where';

import type {
  EntryCursor,
  LedgerRow,
  PageRequest,
  PartyRow,
  PartyStore,
  StatementRange,
  StatementSummary,
} from './party-store';
import type { StatementPeriod } from '@pos/validation';

/** Rows per database read while writing a statement file (API.md §9, as for product exports). */
const STATEMENT_BATCH_SIZE = 500;

/** A requested statement, resolved: its month (null for lifetime) and business dates. */
interface ResolvedPeriod {
  month: BusinessMonth | null;
  from: BusinessDate | null;
  to: BusinessDate | null;
}

// `never` data: statements only read, so any store of the kind fits.
type Store<Row extends PartyRow, Entry extends LedgerRow> = PartyStore<Row, never, Entry>;

/**
 * Khata statements (F-45, D-32), shared by customers and vendors: a month or the lifetime, with SQL
 * totals, entries oldest first in keyset pages of ≤ 50, and files streamed in batches of 500.
 * Archived parties keep their statements (D-12).
 */
@Injectable()
export class StatementQueries {
  constructor(private readonly clock: ClockService) {}

  async summary<Row extends PartyRow, Entry extends LedgerRow>(
    store: Store<Row, Entry>,
    partyId: string,
    period: StatementPeriod,
  ): Promise<StatementSummary> {
    await this.requireParty(store, partyId);
    return this.totals(store, partyId, this.resolve(period), null);
  }

  async entries<Row extends PartyRow, Entry extends LedgerRow>(
    store: Store<Row, Entry>,
    partyId: string,
    period: StatementPeriod,
    page: PageRequest,
  ) {
    const range = rangeOf(this.resolve(period), null);
    const cursor = statementCursor(page.after);
    const rows = await store.listStatementEntries(partyId, {
      ...range,
      take: page.first + 1,
      cursor,
    });
    return entryPage(rows, page.first, statementEndCursor, async () => {
      return (await store.statementTotals(partyId, range)).entryCount;
    });
  }

  /** A statement file as of now: entries posted while it is written are left out of it. */
  async file<
    Row extends PartyRow,
    Entry extends LedgerRow & { billNumber?: string | null | undefined },
  >(store: Store<Row, Entry>, partyId: string, period: StatementPeriod): Promise<StatementFile> {
    const party = await this.requireParty(store, partyId);
    const resolved = this.resolve(period);
    const [newest] = await store.listEntries(partyId, { since: null, take: 1, cursor: null });
    const until = newest === undefined ? null : { createdAt: newest.createdAt, id: newest.id };
    const summary = await this.totals(store, partyId, resolved, until);
    return {
      name: statementFileName(store.kind, summary),
      period: summary.month ?? 'lifetime',
      sheet: statementSheet({
        kind: store.kind,
        party,
        summary,
        entries: this.batches(store, partyId, rangeOf(resolved, until)),
        printedOn: this.clock.businessDate(),
      }),
    };
  }

  /** A month, every entry (`lifetime`), or the current business month when neither is asked. */
  private resolve(period: StatementPeriod): ResolvedPeriod {
    if (period?.lifetime === true) {
      return { month: null, from: null, to: null };
    }
    const month = period?.month ?? monthOf(this.clock.businessDate());
    return { month, ...monthRange(month) };
  }

  private async requireParty<Row extends PartyRow, Entry extends LedgerRow>(
    store: Store<Row, Entry>,
    partyId: string,
  ): Promise<Row> {
    const party = await store.findById(partyId);
    if (party === null) {
      throw new AppError('NOT_FOUND', `This ${store.kind} does not exist.`);
    }
    return party;
  }

  private async totals<Row extends PartyRow, Entry extends LedgerRow>(
    store: Store<Row, Entry>,
    partyId: string,
    period: ResolvedPeriod,
    until: EntryCursor | null,
  ): Promise<StatementSummary> {
    const totals = await store.statementTotals(partyId, rangeOf(period, until));
    return {
      month: period.month,
      from: period.from,
      to: period.to ?? this.clock.businessDate(),
      openingBalance: moneyText(totals.opening),
      raised: moneyText(totals.raised),
      lowered: moneyText(totals.lowered),
      closingBalance: moneyText(totals.closing),
      entryCount: totals.entryCount,
    };
  }

  private async *batches<Row extends PartyRow, Entry extends LedgerRow>(
    store: Store<Row, Entry>,
    partyId: string,
    range: StatementRange,
  ): AsyncGenerator<LedgerEntryView<Entry>[]> {
    const take = STATEMENT_BATCH_SIZE;
    let cursor: EntryCursor | null = null;
    for (;;) {
      const rows = await store.listStatementEntries(partyId, { ...range, take, cursor });
      if (rows.length > 0) {
        yield rows.map(toEntryView);
      }
      const last = rows.at(-1);
      if (last === undefined || rows.length < take) {
        return;
      }
      cursor = { createdAt: last.createdAt, id: last.id };
    }
  }
}

function rangeOf(period: ResolvedPeriod, until: EntryCursor | null): StatementRange {
  return { from: period.from, to: period.to, until };
}
