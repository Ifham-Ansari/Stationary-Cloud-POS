import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { errorCode } from './support/graphql-client';
import * as khata from './support/khata';
import { useRoles } from './support/roles';
import { asUser } from './support/staff';

const t = useRoles();

/** Oct +1000, Nov +500 then −700, Dec −800: the November statement opens at 1000, closes at 800. */
const HISTORY: khata.SeedEntry[] = [
  { date: '2026-10-05', type: 'MANUAL_CREDIT', amount: '1000', balanceAfter: '1000' },
  { date: '2026-11-03', type: 'MANUAL_CREDIT', amount: '500', balanceAfter: '1500', note: 'Maal' },
  {
    date: '2026-11-20',
    type: 'PAYMENT',
    amount: '-700',
    balanceAfter: '800',
    paymentMethod: 'CASH',
  },
  {
    date: '2026-12-02',
    type: 'PAYMENT',
    amount: '-800',
    balanceAfter: '0',
    paymentMethod: 'EASYPAISA',
  },
];

async function customerWith(entries: khata.SeedEntry[], name = 'Statement Customer') {
  const customer = await khata.createCustomer(t.h.url, t.cashier, { name });
  await t.prisma.customerLedgerEntry.createMany({
    data: entries.map((entry, index) => khata.seededEntry(customer.id, entry, index)),
  });
  return customer;
}

const statement = (variables: Record<string, unknown>) =>
  asUser<{ customerStatement: khata.StatementNode }>(
    t.h.url,
    t.cashier,
    khata.CUSTOMER_STATEMENT,
    variables,
  );

interface EntriesPage {
  customerStatementEntries: {
    nodes: (khata.EntryNode & { businessDate: string })[];
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    totalCount: number;
  };
}

const entries = (variables: Record<string, unknown>) =>
  asUser<EntriesPage>(t.h.url, t.cashier, khata.CUSTOMER_STATEMENT_ENTRIES, variables);

describe('khata statements (F-45, D-32)', () => {
  it('sums a month from SQL: the balance brought forward, what raised and lowered it, the close', async () => {
    const customer = await customerWith(HISTORY);
    const november = await statement({ customerId: customer.id, period: { month: '2026-11' } });
    expect(khata.dataOf(november).customerStatement).toEqual({
      month: '2026-11',
      from: '2026-11-01',
      to: '2026-11-30',
      openingBalance: '1000.00',
      raised: '500.00',
      lowered: '700.00',
      closingBalance: '800.00',
      entryCount: 2,
    });
    const lifetime = await statement({ customerId: customer.id, period: { lifetime: true } });
    const all = khata.dataOf(lifetime).customerStatement;
    expect(all.to).toMatch(/^\d{4}-\d{2}-\d{2}$/); // today's business date
    expect(all).toMatchObject({
      month: null,
      from: null,
      openingBalance: '0.00',
      raised: '1500.00',
      lowered: '1500.00',
      closingBalance: '0.00',
      entryCount: 4,
    });
    const empty = await statement({ customerId: customer.id, period: { month: '2026-09' } });
    expect(khata.dataOf(empty).customerStatement).toMatchObject({
      openingBalance: '0.00',
      closingBalance: '0.00',
      entryCount: 0,
    });

    const page = khata.dataOf(
      await entries({ customerId: customer.id, period: { month: '2026-11' } }),
    ).customerStatementEntries;
    expect(page.nodes).toMatchObject([
      { type: 'MANUAL_CREDIT', amount: '500.00', balanceAfter: '1500.00', note: 'Maal' },
      { type: 'PAYMENT', amount: '-700.00', balanceAfter: '800.00', paymentMethod: 'CASH' },
    ]);
    expect(page.totalCount).toBe(2);
  });

  it('defaults to the current business month and keeps archived parties readable (D-12)', async () => {
    const customer = await khata.createCustomer(t.h.url, t.cashier, { name: 'Today Only' });
    await asUser(t.h.url, t.cashier, khata.ADD_CREDIT, {
      input: khata.entryInput({ customerId: customer.id, amount: '250' }),
    });
    await asUser(t.h.url, t.admin, khata.ARCHIVE_CUSTOMER, { id: customer.id });
    const current = khata.dataOf(await statement({ customerId: customer.id })).customerStatement;
    expect(current.month).toMatch(/^\d{4}-\d{2}$/);
    expect(current.from).toBe(`${String(current.month)}-01`);
    expect(current).toMatchObject({ raised: '250.00', closingBalance: '250.00', entryCount: 1 });
  });

  it('pages entries oldest first, 50 at most, with their own cursors (PAG-08)', async () => {
    const many = Array.from({ length: 60 }, (_, index): khata.SeedEntry => ({
      date: '2026-09-10',
      type: 'MANUAL_CREDIT',
      amount: '1',
      balanceAfter: String(index + 1),
    }));
    const customer = await customerWith(many, 'Busy Month');
    const period = { month: '2026-09' };
    const first = khata.dataOf(
      await entries({ customerId: customer.id, period }),
    ).customerStatementEntries;
    expect(first.nodes).toHaveLength(50);
    expect(first.nodes.slice(0, 2).map((node) => node.balanceAfter)).toEqual(['1.00', '2.00']);
    expect(first.totalCount).toBe(60);
    const second = khata.dataOf(
      await entries({ customerId: customer.id, period, after: first.pageInfo.endCursor }),
    ).customerStatementEntries;
    expect(second.nodes.map((node) => node.balanceAfter).at(-1)).toBe('60.00');
    expect(second.pageInfo.hasNextPage).toBe(false);
    expect(new Set([...first.nodes, ...second.nodes].map((node) => node.id)).size).toBe(60);

    const ledger = await asUser<{ customerLedger: { pageInfo: { endCursor: string } } }>(
      t.h.url,
      t.cashier,
      khata.CUSTOMER_LEDGER,
      { customerId: customer.id, includeArchived: true, first: 1 },
    );
    const newestFirst = khata.dataOf(ledger).customerLedger.pageInfo.endCursor;
    const wrongCursor = await entries({ customerId: customer.id, period, after: newestFirst });
    expect(errorCode(wrongCursor)).toBe('BAD_CURSOR');
  });

  it('refuses a bad period and a missing party, and sums vendor statements too', async () => {
    const customerId = randomUUID();
    expect(errorCode(await statement({ customerId }))).toBe('NOT_FOUND');
    const real = await khata.createCustomer(t.h.url, t.cashier, { name: 'Checks' });
    const bad = await statement({ customerId: real.id, period: { month: '2026-13' } });
    expect(errorCode(bad)).toBe('BAD_USER_INPUT');
    const both = { month: '2026-11', lifetime: true };
    expect(errorCode(await statement({ customerId: real.id, period: both }))).toBe(
      'BAD_USER_INPUT',
    );

    const created = await asUser<{ createVendor: khata.PartyNode }>(
      t.h.url,
      t.cashier,
      khata.CREATE_VENDOR,
      { input: { name: 'Ink Supplier' } },
    );
    const vendorId = khata.dataOf(created).createVendor.id;
    await asUser(t.h.url, t.cashier, khata.ADD_PURCHASE, {
      input: khata.entryInput({ vendorId, amount: '9000' }),
    });
    await asUser(t.h.url, t.cashier, khata.PAY_VENDOR, {
      input: khata.entryInput({ vendorId, amount: '4000', method: 'CASH' }),
    });
    const vendor = await asUser<{ vendorStatement: khata.StatementNode }>(
      t.h.url,
      t.cashier,
      khata.VENDOR_STATEMENT,
      { vendorId, period: { lifetime: true } },
    );
    expect(khata.dataOf(vendor).vendorStatement).toMatchObject({
      raised: '9000.00',
      lowered: '4000.00',
      closingBalance: '5000.00',
      entryCount: 2,
    });
  });
});
