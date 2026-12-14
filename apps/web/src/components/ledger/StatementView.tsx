'use client';

import { BookOpenIcon, DownloadIcon } from 'lucide-react';

import {
  balanceText,
  formatBusinessDate,
  formatMonth,
  formatRs,
  type StatementLabels,
} from '@pos/domain';

import { CursorPager, type PagedConnection } from '@/components/data/CursorPager';
import { EmptyState } from '@/components/data/EmptyState';
import { Button } from '@/components/ui/button';
import { useFileDownload } from '@/hooks/useFileDownload';
import { userMessageOf } from '@/lib/errors/graphql-error';

import { LedgerTable } from './LedgerTable';
import { StatementPeriodPicker } from './StatementPeriodPicker';

import type { BalanceLabels, LedgerEntry } from './khata-labels';
import type { StatementPeriodState } from './useStatementPeriod';

/** `customerStatement` / `vendorStatement` as the screen reads it (API.md §6.1). */
export interface StatementTotals {
  month: string | null;
  from: string | null;
  to: string;
  openingBalance: string;
  raised: string;
  lowered: string;
  closingBalance: string;
  entryCount: number;
}

export interface StatementLabelSet {
  balance: BalanceLabels;
  totals: StatementLabels;
  entries: Readonly<Record<string, string>>;
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 rounded-lg border bg-card p-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </div>
  );
}

function periodText(summary: StatementTotals): string {
  const to = formatBusinessDate(summary.to);
  return summary.month === null || summary.from === null
    ? `Lifetime: every entry up to ${to}`
    : `${formatMonth(summary.month)}: ${formatBusinessDate(summary.from)} to ${to}`;
}

/** The period and its four figures: brought forward, what raised and lowered it, the close. */
function StatementFigures({
  summary,
  labels,
}: {
  summary: StatementTotals;
  labels: StatementLabelSet;
}) {
  return (
    <>
      <p className="text-sm text-muted-foreground">{periodText(summary)}</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Figure
          label="Balance brought forward"
          value={balanceText(summary.openingBalance, labels.balance)}
        />
        <Figure label={labels.totals.raised} value={formatRs(summary.raised)} />
        <Figure label={labels.totals.lowered} value={formatRs(summary.lowered)} />
        <Figure
          label="Closing balance"
          value={balanceText(summary.closingBalance, labels.balance)}
        />
      </div>
    </>
  );
}

/** A file name the browser saves: the party's name and the period (never sent to the server). */
function fileName(partyName: string, month: string | null, format: string): string {
  const name = partyName.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'Khata';
  return `${name} statement ${month ?? 'lifetime'}.${format}`;
}

/**
 * One party's statement (F-45, D-32): a month or the lifetime, its totals from the server's SQL
 * sums, the entries oldest first in pages of 50, and CSV/PDF downloads of the whole period.
 */
export function StatementView({
  state,
  partyName,
  exportPath,
  labels,
  summary,
  entries,
  error,
}: {
  state: StatementPeriodState;
  partyName: string;
  /** `/v1/exports/<kind>-statement?<kind>Id=…`; the format and period are added here. */
  exportPath: string;
  labels: StatementLabelSet;
  summary: StatementTotals | undefined;
  entries: (PagedConnection & { nodes: readonly LedgerEntry[] }) | undefined;
  error: unknown;
}) {
  const { download, busy } = useFileDownload();
  const { period } = state;
  const month = period.lifetime ? period.month : (period.month ?? summary?.month ?? null);
  const fileMonth = period.lifetime ? null : month;
  const save = (format: 'csv' | 'pdf') => {
    const query = fileMonth === null ? 'lifetime=true' : `month=${fileMonth}`;
    void download(
      `${exportPath}&format=${format}&${query}`,
      fileName(partyName, fileMonth, format),
    );
  };
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatementPeriodPicker month={month} lifetime={period.lifetime} onChange={state.choose} />
        <div className="flex gap-2">
          {(['csv', 'pdf'] as const).map((format) => (
            <Button
              key={format}
              variant="outline"
              disabled={busy || (!period.lifetime && month === null)}
              onClick={() => {
                save(format);
              }}
            >
              <DownloadIcon /> {format.toUpperCase()}
            </Button>
          ))}
        </div>
      </div>
      {error !== undefined && <p className="text-destructive">{userMessageOf(error)}</p>}
      {summary !== undefined && <StatementFigures summary={summary} labels={labels} />}
      {entries?.nodes.length === 0 && (
        <EmptyState icon={BookOpenIcon}>No khata entries in this period.</EmptyState>
      )}
      {entries !== undefined && entries.nodes.length > 0 && (
        <div>
          <div className="rounded-xl border bg-card">
            <LedgerTable
              entries={entries.nodes}
              typeLabels={labels.entries}
              balanceHeading="Balance"
            />
          </div>
          <CursorPager
            pages={state.pages}
            connection={{ ...entries, totalCount: summary?.entryCount ?? null }}
          />
        </div>
      )}
    </div>
  );
}
