import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { download } from './support/catalog-io';
import * as khata from './support/khata';
import { useRoles } from './support/roles';
import { asUser } from './support/staff';

const t = useRoles();

const lines = (bytes: Buffer): string[] =>
  bytes
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/);

describe('khata statement downloads (F-45, API.md §9)', () => {
  it('streams a month as CSV between the balance brought forward and the close, for cashiers too', async () => {
    const customer = await khata.createCustomer(t.h.url, t.cashier, { name: 'Download Me' });
    const history: khata.SeedEntry[] = [
      { date: '2026-10-05', type: 'MANUAL_CREDIT', amount: '1000', balanceAfter: '1000' },
      {
        date: '2026-11-03',
        type: 'MANUAL_CREDIT',
        amount: '500',
        balanceAfter: '1500',
        note: '=SUM(A1)',
      },
      {
        date: '2026-11-20',
        type: 'PAYMENT',
        amount: '-700',
        balanceAfter: '800',
        paymentMethod: 'CASH',
      },
    ];
    await t.prisma.customerLedgerEntry.createMany({
      data: history.map((entry, index) => khata.seededEntry(customer.id, entry, index)),
    });

    const path = `/v1/exports/customer-statement?customerId=${customer.id}&format=csv&month=2026-11`;
    const file = await download(t.h.url, t.cashier, path);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-disposition')).toBe(
      'attachment; filename="customer-statement-2026-11.csv"', // no names in headers (rule 10)
    );
    expect(lines(file.bytes)).toEqual([
      'Date,Type,Bill,Method,Note,Udhaar added,Payments and refunds,Balance',
      '2026-11-01,Balance brought forward,,,,,,1000.00',
      "2026-11-03,Udhaar,,,'=SUM(A1),500.00,,1500.00", // formula-like text escaped (SEC-14)
      '2026-11-20,Payment,,Cash,,,700.00,800.00',
      '2026-11-30,Closing balance,,,,,,800.00',
    ]);
    const pdf = await download(t.h.url, t.cashier, path.replace('csv', 'pdf'));
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');

    const audit = await t.prisma.auditLog.findFirst({
      where: { action: 'customer.statementExported' },
      orderBy: { id: 'desc' },
      select: { entityType: true, entityId: true, metadata: true },
    });
    expect(audit).toEqual({
      entityType: 'customer',
      entityId: customer.id,
      metadata: { period: '2026-11', format: 'pdf' },
    });
  });

  it('downloads a vendor lifetime statement and refuses bad requests', async () => {
    const created = await asUser<{ createVendor: khata.PartyNode }>(
      t.h.url,
      t.cashier,
      khata.CREATE_VENDOR,
      { input: { name: 'Lifetime Vendor' } },
    );
    const vendorId = khata.dataOf(created).createVendor.id;
    await asUser(t.h.url, t.cashier, khata.ADD_PURCHASE, {
      input: khata.entryInput({ vendorId, amount: '3000', description: 'Copies' }),
    });
    const base = `/v1/exports/vendor-statement?vendorId=${vendorId}`;
    const file = await download(t.h.url, t.cashier, `${base}&format=csv&lifetime=true`);
    expect(file.headers.get('content-disposition')).toBe(
      'attachment; filename="vendor-statement-lifetime.csv"',
    );
    const rows = lines(file.bytes);
    expect(rows[0]).toBe('Date,Type,Method,Note,Purchases,Payments made,Balance');
    expect(rows[1]).toBe(',Balance brought forward,,,,,0.00');
    expect(rows[2]).toMatch(/^\d{4}-\d{2}-\d{2},Purchase,,Copies,3000\.00,,3000\.00$/);
    expect(rows[3]).toMatch(/^\d{4}-\d{2}-\d{2},Closing balance,,,,,3000\.00$/);
    expect((await download(t.h.url, t.admin, `${base}&format=pdf&lifetime=true`)).status).toBe(200);

    const refused = async (query: string) =>
      (await download(t.h.url, t.cashier, `${base}&${query}`)).status;
    expect(await refused('format=csv&month=2026-13')).toBe(400);
    expect(await refused('format=csv&month=2026-11&lifetime=true')).toBe(400);
    expect(await refused('format=xlsx')).toBe(400);
    const missing = `/v1/exports/vendor-statement?vendorId=${randomUUID()}&format=csv`;
    expect((await download(t.h.url, t.cashier, missing)).status).toBe(404);
    expect((await download(t.h.url, '', `${base}&format=csv`)).status).toBe(401);
  });
});
