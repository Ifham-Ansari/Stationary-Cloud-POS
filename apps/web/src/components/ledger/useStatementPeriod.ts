'use client';

import { useState } from 'react';

import { useCursorPages } from '@/hooks/useCursorPages';

/** A statement choice (F-45): a month, the lifetime, or `month: null` for the current month. */
export interface StatementPeriodChoice {
  month: string | null;
  lifetime: boolean;
}

/**
 * State of one open statement: the chosen period and keyset pages of its entries. `variables` is
 * the GraphQL `period` (null lets the server pick the current business month); a new period
 * returns to the first page.
 */
export function useStatementPeriod() {
  const pages = useCursorPages();
  const [period, setPeriod] = useState<StatementPeriodChoice>({ month: null, lifetime: false });
  const variables = period.lifetime
    ? { lifetime: true }
    : period.month === null
      ? null
      : { month: period.month };
  return {
    pages,
    period,
    variables,
    choose: (next: StatementPeriodChoice) => {
      setPeriod(next);
      pages.reset();
    },
  };
}

export type StatementPeriodState = ReturnType<typeof useStatementPeriod>;
