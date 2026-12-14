import { describe, expect, it } from 'vitest';

import { DomainRuleError } from '../errors.js';
import {
  formatMonth,
  isBusinessMonth,
  monthOf,
  monthRange,
  shiftMonth,
} from '../time/business-month.js';

import {
  CUSTOMER_BALANCE_LABELS,
  CUSTOMER_ENTRY_LABELS,
  PAYMENT_METHOD_LABEL,
  VENDOR_BALANCE_LABELS,
  VENDOR_ENTRY_LABELS,
  balanceText,
} from './labels.js';

describe('business months (khata statements, F-45)', () => {
  it('accepts YYYY-MM from 1900 on, and nothing else', () => {
    expect(isBusinessMonth('2026-12')).toBe(true);
    expect(isBusinessMonth('1900-01')).toBe(true);
    for (const bad of ['2026-13', '2026-00', '2026-1', '26-12', '0099-12', '2026-12-01', '']) {
      expect(isBusinessMonth(bad)).toBe(false);
    }
  });

  it('spans whole calendar months, leap Februaries included', () => {
    expect(monthRange('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(monthRange('2026-04').to).toBe('2026-04-30');
    expect(monthOf('2026-12-12')).toBe('2026-12');
  });

  it('steps across year ends both ways', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-06', -18)).toBe('2024-12');
    expect(shiftMonth('2026-06', 0)).toBe('2026-06');
  });

  it('names a month for people, and refuses a malformed one', () => {
    expect(formatMonth('2026-12')).toBe('December 2026');
    expect(formatMonth('2027-01')).toBe('January 2027');
    expect(() => monthRange('2026-13')).toThrow(DomainRuleError);
    expect(() => shiftMonth('bad', 1)).toThrow(DomainRuleError);
  });
});

describe('khata labels (Q25), shared by the screens and the statement files', () => {
  it('reads a balance the way each party kind means it', () => {
    expect(balanceText('2450.00', CUSTOMER_BALANCE_LABELS)).toBe('Rs 2,450.00 owed');
    expect(balanceText('-75.5', CUSTOMER_BALANCE_LABELS)).toBe('Rs 75.50 advance');
    expect(balanceText('0.00', CUSTOMER_BALANCE_LABELS)).toBe('Settled');
    expect(balanceText('900', VENDOR_BALANCE_LABELS)).toBe('Rs 900.00 we owe');
    expect(balanceText('-10', VENDOR_BALANCE_LABELS)).toBe('Rs 10.00 paid in advance');
  });

  it('names every entry type and payment method', () => {
    expect(CUSTOMER_ENTRY_LABELS.CREDIT_SALE).toBe('Udhaar bill');
    expect(VENDOR_ENTRY_LABELS.PURCHASE).toBe('Purchase');
    expect(PAYMENT_METHOD_LABEL.EASYPAISA).toBe('Easypaisa');
  });
});
