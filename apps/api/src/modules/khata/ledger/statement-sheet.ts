import {
  balanceText,
  CUSTOMER_BALANCE_LABELS,
  CUSTOMER_ENTRY_LABELS,
  CUSTOMER_STATEMENT_LABELS,
  formatBusinessDate,
  formatMonth,
  formatRs,
  PAYMENT_METHOD_LABEL,
  VENDOR_BALANCE_LABELS,
  VENDOR_ENTRY_LABELS,
  VENDOR_STATEMENT_LABELS,
  type BusinessDate,
} from '@pos/domain';

import { moneyText } from '../../../common/graphql/scalars';
import { safeText, type ExportColumn, type ExportSheet } from '../../../infrastructure/files/sheet';

import type { LedgerEntryView } from './party-queries.service';
import type { LedgerRow, PartyKind, PartyRow, StatementSummary } from './party-store';

/** One line of a statement file: an entry, or the balance brought forward or carried at the end. */
export interface StatementLine {
  date: BusinessDate | null;
  type: string;
  bill: string | null;
  method: string | null;
  note: string | null;
  raised: string | null;
  lowered: string | null;
  balance: string;
}

export interface StatementFile {
  name: string;
  /** The month, or "lifetime" (for the audit row). */
  period: string;
  sheet: ExportSheet<StatementLine>;
}

type StatementEntry = LedgerEntryView<LedgerRow & { billNumber?: string | null | undefined }>;

const KINDS = {
  customer: {
    title: 'Customer',
    entries: CUSTOMER_ENTRY_LABELS as Readonly<Record<string, string>>,
    balance: CUSTOMER_BALANCE_LABELS,
    totals: CUSTOMER_STATEMENT_LABELS,
  },
  vendor: {
    title: 'Vendor',
    entries: VENDOR_ENTRY_LABELS as Readonly<Record<string, string>>,
    balance: VENDOR_BALANCE_LABELS,
    totals: VENDOR_STATEMENT_LABELS,
  },
} as const;

/** `customer-statement-2026-12` / `vendor-statement-lifetime`: no names in headers (rule 10). */
export function statementFileName(kind: PartyKind, summary: Pick<StatementSummary, 'month'>) {
  return `${kind}-statement-${summary.month ?? 'lifetime'}`;
}

function columns(kind: PartyKind): ExportColumn<StatementLine>[] {
  const { totals } = KINDS[kind];
  return [
    { header: 'Date', width: 11, inPdf: true, isDate: true, value: (line) => line.date },
    { header: 'Type', width: 18, inPdf: true, value: (line) => line.type },
    ...(kind === 'customer'
      ? [{ header: 'Bill', width: 14, inPdf: true, value: (line: StatementLine) => line.bill }]
      : []),
    { header: 'Method', width: 13, inPdf: true, value: (line) => line.method },
    { header: 'Note', width: 30, inPdf: true, value: (line) => line.note },
    { header: totals.raised, width: 14, inPdf: true, isMoney: true, value: (line) => line.raised },
    {
      header: totals.lowered,
      width: 14,
      inPdf: true,
      isMoney: true,
      value: (line) => line.lowered,
    },
    { header: 'Balance', width: 14, inPdf: true, isMoney: true, value: (line) => line.balance },
  ];
}

function toLine(kind: PartyKind, entry: StatementEntry): StatementLine {
  const amount = moneyText(entry.amount);
  const raises = !amount.startsWith('-');
  return {
    date: entry.businessDate,
    type: KINDS[kind].entries[entry.type] ?? entry.type,
    bill: safeText(entry.billNumber ?? null),
    method: entry.paymentMethod === null ? null : PAYMENT_METHOD_LABEL[entry.paymentMethod],
    note: safeText(entry.note),
    raised: raises ? amount : null,
    lowered: raises ? null : amount.slice(1),
    balance: moneyText(entry.balanceAfter),
  };
}

const summaryLine = (date: BusinessDate | null, type: string, balance: string): StatementLine => ({
  date,
  type,
  bill: null,
  method: null,
  note: null,
  raised: null,
  lowered: null,
  balance,
});

async function* lines(
  kind: PartyKind,
  summary: StatementSummary,
  entries: AsyncIterable<StatementEntry[]>,
): AsyncGenerator<StatementLine[]> {
  yield [summaryLine(summary.from, 'Balance brought forward', summary.openingBalance)];
  for await (const batch of entries) {
    yield batch.map((entry) => toLine(kind, entry));
  }
  yield [summaryLine(summary.to, 'Closing balance', summary.closingBalance)];
}

/**
 * A khata statement file (F-45, D-32): entries oldest first between the balance brought forward and
 * the closing balance; the PDF also prints the party, the period and the totals under its title.
 */
export function statementSheet(input: {
  kind: PartyKind;
  party: PartyRow;
  summary: StatementSummary;
  entries: AsyncIterable<StatementEntry[]>;
  printedOn: BusinessDate;
}): ExportSheet<StatementLine> {
  const { kind, party, summary, printedOn } = input;
  const labels = KINDS[kind];
  const period = summary.month === null ? 'Lifetime' : formatMonth(summary.month);
  const to = formatBusinessDate(summary.to);
  const range =
    summary.from === null
      ? `All entries up to ${to}`
      : `${formatBusinessDate(summary.from)} to ${to}`;
  return {
    title: `${labels.title} statement: ${period}`,
    subtitle: [
      `${labels.title}: ${party.name}${party.phone === null ? '' : `, ${party.phone}`}`,
      `Period: ${range}. Printed on ${formatBusinessDate(printedOn)}.`,
      `Balance brought forward: ${balanceText(summary.openingBalance, labels.balance)}`,
      `${labels.totals.raised}: ${formatRs(summary.raised)}. ${labels.totals.lowered}: ${formatRs(summary.lowered)}. Entries: ${String(summary.entryCount)}.`,
      `Closing balance: ${balanceText(summary.closingBalance, labels.balance)}`,
    ],
    columns: columns(kind),
    batches: lines(kind, summary, input.entries),
  };
}
