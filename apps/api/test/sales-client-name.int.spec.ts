import { describe, expect, it } from 'vitest';

import { createSaleInputSchema } from '@pos/validation';

import { requestHash } from '../src/common/idempotency/request-hash';

import { dataOf, errorCode } from './support/graphql-client';
import { useRoles } from './support/roles';
import * as sales from './support/sales';
import { asUser } from './support/staff';

const t = useRoles();

const CLIENT = 'Client A';

const REPRINT = `query Reprint($orderId: ID!) { orderReceipt(orderId: $orderId) { billNumber clientName } }`;

const sell = (input: Record<string, unknown>) =>
  asUser<{
    createSale: {
      replayed: boolean;
      order: { id: string };
      receipt: { clientName: string | null };
    };
  }>(
    t.h.url,
    t.cashier,
    `mutation Sale($input: CreateSaleInput!) {
      createSale(input: $input) { replayed order { id } receipt { clientName } }
    }`,
    { input },
  );

const reprint = async (orderId: string) =>
  dataOf(
    await asUser<{ orderReceipt: { clientName: string | null } }>(t.h.url, t.admin, REPRINT, {
      orderId,
    }),
  ).orderReceipt.clientName;

const storedOrder = (id: string) =>
  t.prisma.order.findUniqueOrThrow({
    where: { id },
    select: { clientName: true, requestHash: true },
  });

describe("the client's name on the bill (F-44, D-31)", () => {
  it('prints a typed name on the receipt and its reprint, and keeps it out of events', async () => {
    const id = await sales.seedProduct(t.prisma, { price: '20' });
    const input = sales.saleInput([{ productId: id }], {
      expectedTotal: '20.00',
      paymentMethod: 'CARD',
      clientName: `  ${CLIENT} `,
    });
    const sale = dataOf(await sell(input)).createSale;
    expect(sale.receipt.clientName).toBe(CLIENT);
    expect((await storedOrder(sale.order.id)).clientName).toBe(CLIENT);
    expect(await reprint(sale.order.id)).toBe(CLIENT);

    const replay = dataOf(await sell(input)).createSale;
    expect(replay).toMatchObject({ replayed: true, receipt: { clientName: CLIENT } });
    const renamed = await sell({ ...input, clientName: 'Client B' });
    expect(errorCode(renamed)).toBe('IDEMPOTENCY_KEY_REUSED');

    const events = await t.prisma.outboxEvent.findMany({ select: { payload: true } });
    expect(JSON.stringify(events)).not.toContain(CLIENT);
  });

  it('leaves the name out when none is typed, so the bill hashes as before (ADR-015)', async () => {
    const id = await sales.seedProduct(t.prisma, { price: '20' });
    for (const clientName of [undefined, null, '   ']) {
      const input = sales.saleInput([{ productId: id }], { expectedTotal: '20.00', clientName });
      const sale = dataOf(await sell(input)).createSale;
      expect(sale.receipt.clientName).toBeNull();
      expect(await reprint(sale.order.id)).toBeNull();
      const stored = await storedOrder(sale.order.id);
      expect(stored.clientName).toBeNull();
      const parsed = Object.entries(createSaleInputSchema.parse(input));
      const before = Object.fromEntries(parsed.filter(([key]) => key !== 'clientName'));
      expect(Buffer.from(stored.requestHash ?? [])).toEqual(requestHash(before));
    }
  });

  it('refuses a name longer than 120 characters', async () => {
    const id = await sales.seedProduct(t.prisma, { price: '20' });
    const input = sales.saleInput([{ productId: id }], {
      expectedTotal: '20.00',
      clientName: 'x'.repeat(121),
    });
    expect(errorCode(await sell(input))).toBe('BAD_USER_INPUT');
  });
});
