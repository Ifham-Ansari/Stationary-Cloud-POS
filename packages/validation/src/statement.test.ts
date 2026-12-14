import { describe, expect, it } from 'vitest';

import {
  customerStatementArgsSchema,
  customerStatementEntriesArgsSchema,
  customerStatementExportQuerySchema,
  vendorStatementExportQuerySchema,
} from './statement.schemas.js';

const ID = '0192f0c1-0000-7000-8000-000000000002';

const statement = (period: unknown) =>
  customerStatementArgsSchema.safeParse({ customerId: ID, period });

describe('khata statements (F-45, D-32)', () => {
  it('takes a month, the lifetime, or neither (the current month), but not both', () => {
    expect(
      customerStatementArgsSchema.parse({ customerId: ID, period: { month: '2026-12' } }),
    ).toEqual({ customerId: ID, period: { month: '2026-12' } });
    expect(statement({ lifetime: true }).success).toBe(true);
    expect(statement(undefined).success).toBe(true);
    expect(statement(null).success).toBe(true);
    expect(statement({}).success).toBe(true);
    expect(statement({ month: '2026-12', lifetime: true }).success).toBe(false);
    expect(statement({ month: '2026-12', lifetime: false }).success).toBe(true);
  });

  it('refuses a malformed month or id', () => {
    for (const month of ['2026-13', '2026-1', 'December']) {
      expect(statement({ month }).success).toBe(false);
    }
    expect(customerStatementArgsSchema.safeParse({ customerId: 'x' }).success).toBe(false);
  });

  it('pages the entries 50 at most, like every list', () => {
    const page = customerStatementEntriesArgsSchema.parse({ customerId: ID });
    expect(page.first).toBe(50);
    expect(
      customerStatementEntriesArgsSchema.safeParse({ customerId: ID, first: 51 }).success,
    ).toBe(false);
  });

  it('downloads as CSV or PDF only, with lifetime read from the query string', () => {
    const query = { vendorId: ID, format: 'pdf', lifetime: 'true' };
    expect(vendorStatementExportQuerySchema.parse(query)).toEqual({ ...query, lifetime: true });
    const month = customerStatementExportQuerySchema.parse({
      customerId: ID,
      format: 'csv',
      month: '2026-11',
    });
    expect(month).toEqual({ customerId: ID, format: 'csv', month: '2026-11', lifetime: false });
    const both = { customerId: ID, format: 'csv', month: '2026-11', lifetime: 'true' };
    expect(customerStatementExportQuerySchema.safeParse(both).success).toBe(false);
    expect(
      customerStatementExportQuerySchema.safeParse({ customerId: ID, format: 'xlsx' }).success,
    ).toBe(false);
  });
});
