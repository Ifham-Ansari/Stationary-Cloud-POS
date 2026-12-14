import { PAYMENT_METHOD_LABEL } from '@pos/domain';

import type { PaymentMethod } from '@pos/contracts';

/** The labels live in `@pos/domain`, shared with the API's statement files (F-45). */
export { PAYMENT_METHOD_LABEL, type BalanceLabels } from '@pos/domain';

/** Methods a khata payment may use: every one except Udhaar (DATABASE.md §4.8). */
export const KHATA_PAYMENT_OPTIONS = (Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[])
  .filter((method) => method !== 'UDHAAR')
  .map((method) => ({ value: method, label: PAYMENT_METHOD_LABEL[method] }));

/** A party as khata lists and headers show it. `detail` is an extra line (e.g. products supplied). */
export interface PartySummary {
  id: string;
  name: string;
  phone: string | null;
  balance: string;
  archivedAt: string | null;
  detail?: string | null;
}

/** A ledger row; `reference` names a linked document such as a bill. */
export interface LedgerEntry {
  id: string;
  type: string;
  amount: string;
  balanceAfter: string;
  paymentMethod: PaymentMethod | null;
  note: string | null;
  businessDate: string;
  reference?: string | null;
  /** The bill this entry came from, which can be regenerated (F-40). */
  orderId?: string | null;
}
