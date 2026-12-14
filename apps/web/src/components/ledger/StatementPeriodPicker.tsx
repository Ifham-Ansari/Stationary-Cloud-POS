'use client';

import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';

import { isBusinessMonth, shiftMonth } from '@pos/domain';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import type { StatementPeriodChoice } from './useStatementPeriod';

/**
 * Month controls of a statement (F-45): previous/next month, a month field, and "Lifetime" for
 * every entry. `month` is the month shown (the server's current month until one is chosen).
 */
export function StatementPeriodPicker({
  month,
  lifetime,
  onChange,
}: {
  month: string | null;
  lifetime: boolean;
  onChange: (next: StatementPeriodChoice) => void;
}) {
  const shift = (delta: number) => {
    if (month !== null) onChange({ month: shiftMonth(month, delta), lifetime: false });
  };
  const monthDisabled = month === null || lifetime;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="icon"
        aria-label="Previous month"
        disabled={monthDisabled}
        onClick={() => {
          shift(-1);
        }}
      >
        <ChevronLeftIcon />
      </Button>
      <Input
        type="month"
        aria-label="Statement month"
        className="w-44"
        value={month ?? ''}
        disabled={lifetime}
        onChange={(event) => {
          const value = event.target.value;
          if (isBusinessMonth(value)) onChange({ month: value, lifetime: false });
        }}
      />
      <Button
        variant="outline"
        size="icon"
        aria-label="Next month"
        disabled={monthDisabled}
        onClick={() => {
          shift(1);
        }}
      >
        <ChevronRightIcon />
      </Button>
      <Button
        variant={lifetime ? 'default' : 'outline'}
        aria-pressed={lifetime}
        onClick={() => {
          onChange({ month, lifetime: !lifetime });
        }}
      >
        Lifetime
      </Button>
    </div>
  );
}
