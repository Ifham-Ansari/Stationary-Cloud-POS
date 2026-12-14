import type { Prisma } from '@pos/database';

/** Columns of a customer khata entry, with the number of the bill a credit sale came from (F-40). */
export const CUSTOMER_ENTRY_SELECT = {
  id: true,
  type: true,
  amount: true,
  balanceAfter: true,
  paymentMethod: true,
  note: true,
  orderId: true,
  refundId: true,
  businessDate: true,
  createdAt: true,
  order: { select: { billNumber: true } },
} as const satisfies Prisma.CustomerLedgerEntrySelect;

type SelectedEntry = Prisma.CustomerLedgerEntryGetPayload<{ select: typeof CUSTOMER_ENTRY_SELECT }>;

/** A khata entry with the number of the bill it came from (null when it has none). */
export type CustomerEntryRow = Omit<SelectedEntry, 'order'> & { billNumber: string | null };

/** Flattens the selected bill into `billNumber`, for ledgers and statements alike. */
export const withBillNumber = ({ order, ...row }: SelectedEntry): CustomerEntryRow => ({
  ...row,
  billNumber: order?.billNumber ?? null,
});
