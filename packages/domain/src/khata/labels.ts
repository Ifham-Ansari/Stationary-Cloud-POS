import { formatRs } from '../money/format.js';

import { balanceState } from './ledger.js';

import type { CustomerEntryType, PaymentMethod, VendorEntryType } from '@pos/contracts';

/** Display names of payment methods (FEATURES.md §3.8): screens, receipts and statements. */
export const PAYMENT_METHOD_LABEL: Readonly<Record<PaymentMethod, string>> = {
  CASH: 'Cash',
  CARD: 'Card',
  EASYPAISA: 'Easypaisa',
  JAZZCASH: 'JazzCash',
  BANK_TRANSFER: 'Bank transfer',
  UDHAAR: 'Udhaar (credit)',
};

/** How a party's balance reads in each state (Q25): what "owed" means differs per party kind. */
export interface BalanceLabels {
  owed: string;
  advance: string;
  settled: string;
}

/** A customer balance: + they owe the shop, − the shop holds an advance (Q25). */
export const CUSTOMER_BALANCE_LABELS: BalanceLabels = {
  owed: 'owed',
  advance: 'advance',
  settled: 'Settled',
};

/** A vendor balance: + the shop owes the vendor ("we owe"), − the shop paid in advance. */
export const VENDOR_BALANCE_LABELS: BalanceLabels = {
  owed: 'we owe',
  advance: 'paid in advance',
  settled: 'Settled',
};

export const CUSTOMER_ENTRY_LABELS: Readonly<Record<CustomerEntryType, string>> = {
  OPENING_BALANCE: 'Opening balance',
  CREDIT_SALE: 'Udhaar bill',
  MANUAL_CREDIT: 'Udhaar',
  PAYMENT: 'Payment',
  REFUND_CREDIT: 'Refund credit',
};

export const VENDOR_ENTRY_LABELS: Readonly<Record<VendorEntryType, string>> = {
  OPENING_BALANCE: 'Opening balance',
  PURCHASE: 'Purchase',
  PAYMENT: 'Payment',
};

/** The two totals of a khata statement (F-45): what raised the balance and what lowered it. */
export interface StatementLabels {
  raised: string;
  lowered: string;
}

export const CUSTOMER_STATEMENT_LABELS: StatementLabels = {
  raised: 'Udhaar added',
  lowered: 'Payments and refunds',
};

export const VENDOR_STATEMENT_LABELS: StatementLabels = {
  raised: 'Purchases',
  lowered: 'Payments made',
};

/** "Rs 2,450.00 owed" / "Rs 75.00 advance" / "Settled" (Q25). */
export function balanceText(balance: string, labels: BalanceLabels): string {
  const { state, magnitude } = balanceState(balance);
  return state === 'settled' ? labels.settled : `${formatRs(magnitude)} ${labels[state]}`;
}
