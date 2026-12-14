import { DomainRuleError } from '../errors.js';

import type { BusinessDate } from './business-date.js';

/** A calendar month of business dates, `YYYY-MM` (khata statements, F-45). */
export type BusinessMonth = string;

/** Years 1900–9999 only: two-digit years would wrap to the 1900s in `Date.UTC`. */
const ISO_MONTH = /^((?:19|[2-9]\d)\d{2})-(0[1-9]|1[0-2])$/;

function parse(month: BusinessMonth): { year: number; index: number } {
  const match = ISO_MONTH.exec(month);
  if (match === null) {
    throw new DomainRuleError('BAD_USER_INPUT', `Invalid month "${month}"`, 'month');
  }
  // The pattern guarantees both groups.
  const [year, monthNumber] = match.slice(1, 3).map((part) => Number.parseInt(part, 10)) as [
    number,
    number,
  ];
  return { year, index: monthNumber - 1 };
}

export function isBusinessMonth(value: string): boolean {
  return ISO_MONTH.test(value);
}

/** The month a business date falls in. */
export function monthOf(date: BusinessDate): BusinessMonth {
  return date.slice(0, 7);
}

/** The first and last business date of a month, both inclusive. */
export function monthRange(month: BusinessMonth): { from: BusinessDate; to: BusinessDate } {
  const { year, index } = parse(month);
  const lastDay = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}` };
}

/** The month `delta` months after `month` (before it when negative). */
export function shiftMonth(month: BusinessMonth, delta: number): BusinessMonth {
  const { year, index } = parse(month);
  return new Date(Date.UTC(year, index + delta, 1)).toISOString().slice(0, 7);
}

/** "December 2026". */
export function formatMonth(month: BusinessMonth): string {
  const { year, index } = parse(month);
  return new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, index, 1)));
}
