import { Injectable } from '@nestjs/common';

import { keysetOrderBy } from '../../../../common/pagination/keyset';
import { TransactionalClient } from '../../../../infrastructure/prisma/transactional-client';
import { LEDGER_ORDER, ledgerWhere, PARTY_SORT, partyWhere } from '../../ledger/party-where';
import { statementTotals } from '../../ledger/persistence/statement-totals';
import { STATEMENT_ORDER, statementWhere } from '../../ledger/statement-where';

import { CUSTOMER_ENTRY_SELECT, withBillNumber, type CustomerEntryRow } from './customer-entries';

import type {
  LedgerWindow,
  NewLedgerEntry,
  PartyContact,
  PartyFilter,
  PartyStore,
  StatementRange,
  StatementTotals,
  StatementWindow,
} from '../../ledger/party-store';
import type { Prisma } from '@pos/database';

export const CUSTOMER_SELECT = {
  id: true,
  name: true,
  phone: true,
  email: true,
  address: true,
  balance: true,
  archivedAt: true,
  version: true,
  createdAt: true,
} as const satisfies Prisma.CustomerSelect;

export type CustomerRow = Prisma.CustomerGetPayload<{ select: typeof CUSTOMER_SELECT }>;

/** `customers` and `customer_ledger_entries` (DATABASE.md §4.7–4.8) behind the shared khata store. */
@Injectable()
export class CustomersRepository implements PartyStore<
  CustomerRow,
  PartyContact,
  CustomerEntryRow
> {
  readonly kind = 'customer';

  constructor(private readonly db: TransactionalClient) {}

  list(filter: PartyFilter, take: number, after: string | null | undefined) {
    return this.db.client.customer.findMany({
      where: partyWhere(filter, after),
      orderBy: keysetOrderBy(PARTY_SORT),
      take,
      select: { ...CUSTOMER_SELECT, nameKey: true },
    });
  }

  count(filter: PartyFilter): Promise<number> {
    return this.db.client.customer.count({
      where: partyWhere(filter, null),
    });
  }

  findById(id: string): Promise<CustomerRow | null> {
    return this.db.client.customer.findUnique({ where: { id }, select: CUSTOMER_SELECT });
  }

  insert(data: PartyContact): Promise<CustomerRow> {
    return this.db.client.customer.create({ data, select: CUSTOMER_SELECT });
  }

  update(id: string, version: number, data: PartyContact): Promise<CustomerRow> {
    return this.db.client.customer.update({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
      select: CUSTOMER_SELECT,
    });
  }

  setArchivedAt(id: string, version: number, archivedAt: Date | null): Promise<CustomerRow> {
    return this.db.client.customer.update({
      where: { id, version },
      data: { archivedAt, version: { increment: 1 } },
      select: CUSTOMER_SELECT,
    });
  }

  applyDelta(id: string, delta: string, requireActive: boolean): Promise<CustomerRow> {
    return this.db.client.customer.update({
      where: requireActive ? { id, archivedAt: null } : { id },
      data: { balance: { increment: delta }, version: { increment: 1 } },
      select: CUSTOMER_SELECT,
    });
  }

  async insertEntry(entry: NewLedgerEntry): Promise<void> {
    const { partyId, type, ...fields } = entry;
    await this.db.client.customerLedgerEntry.create({
      data: {
        ...fields,
        customerId: partyId,
        type: type as Prisma.CustomerLedgerEntryCreateInput['type'],
      },
      select: { id: true },
    });
  }

  async findEntryByKey(key: string) {
    const row = await this.db.client.customerLedgerEntry.findUnique({
      where: { idempotencyKey: key },
      select: { customerId: true, requestHash: true },
    });
    return row?.requestHash == null
      ? null
      : { requestHash: row.requestHash, partyId: row.customerId };
  }

  async listEntries(partyId: string, window: LedgerWindow): Promise<CustomerEntryRow[]> {
    const rows = await this.db.client.customerLedgerEntry.findMany({
      where: ledgerWhere('customerId', partyId, window),
      orderBy: [...LEDGER_ORDER],
      take: window.take,
      select: CUSTOMER_ENTRY_SELECT,
    });
    return rows.map(withBillNumber);
  }

  async hasHistory(id: string): Promise<boolean> {
    const entry = await this.db.client.customerLedgerEntry.findFirst({
      where: { customerId: id },
      select: { id: true },
    });
    if (entry !== null) {
      return true;
    }
    const order = await this.db.client.order.findFirst({
      where: { customerId: id },
      select: { id: true },
    });
    return order !== null;
  }

  async delete(id: string, version: number): Promise<void> {
    await this.db.client.customer.delete({ where: { id, version }, select: { id: true } });
  }

  countEntries(partyId: string, since: Date | null): Promise<number> {
    const window = { since, take: 0, cursor: null };
    return this.db.client.customerLedgerEntry.count({
      where: ledgerWhere('customerId', partyId, window),
    });
  }

  /** A statement page (F-45), oldest first, with each Udhaar bill's number. */
  async listStatementEntries(
    partyId: string,
    window: StatementWindow,
  ): Promise<CustomerEntryRow[]> {
    const rows = await this.db.client.customerLedgerEntry.findMany({
      where: statementWhere('customerId', partyId, window),
      orderBy: [...STATEMENT_ORDER],
      take: window.take,
      select: CUSTOMER_ENTRY_SELECT,
    });
    return rows.map(withBillNumber);
  }

  statementTotals(partyId: string, range: StatementRange): Promise<StatementTotals> {
    return statementTotals(this.db, this.kind, partyId, range);
  }
}
