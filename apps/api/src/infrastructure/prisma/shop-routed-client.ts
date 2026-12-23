import type { ShopContext } from './shop-context';
import type { AppPrismaClient, ShopDatabases } from './shop-databases';

type DelegateKey = Exclude<keyof AppPrismaClient, `$${string}` | symbol>;

/** The client's model delegates (checked against the client type below). */
const MODEL_DELEGATES = [
  'user',
  'session',
  'category',
  'product',
  'stockMovement',
  'importJob',
  'importJobRow',
  'customer',
  'vendor',
  'customerLedgerEntry',
  'vendorLedgerEntry',
  'billNumberCounter',
  'order',
  'orderLine',
  'refund',
  'refundLine',
  'shopSettings',
  'outboxEvent',
  'auditLog',
] as const satisfies readonly DelegateKey[];

/** Fails to compile when the client gains a model that is not listed above. */
type AllListed<Unlisted extends never> = Unlisted;
export type ModelDelegatesListed = AllListed<
  Exclude<DelegateKey, (typeof MODEL_DELEGATES)[number]>
>;

const DELEGATES = new Set<string>(MODEL_DELEGATES);

function isClientMember(property: string | symbol): property is string {
  return typeof property === 'string' && (property.startsWith('$') || DELEGATES.has(property));
}

/**
 * The value behind `PRISMA_CLIENT` (ADR-054): every member access is forwarded to the Prisma client
 * of the current shop (`ShopContext`), so repositories and the transaction adapter stay unchanged and
 * each query reaches exactly one shop's database. With no shop selected the access throws, and the
 * request fails instead of falling back to a default database.
 *
 * Only client members (`$transaction`, `$queryRaw`, model delegates) are forwarded. Anything else
 * (`constructor`, `then`, Nest lifecycle hooks) is read from an empty object, so Nest can scan and
 * hold the provider without a shop.
 */
export function createShopRoutedClient(
  databases: ShopDatabases,
  context: ShopContext,
): AppPrismaClient {
  // A plain object as the target: what Nest sees when it scans providers (its `constructor` is Object).
  const target: object = {};
  return new Proxy(target, {
    get(own, property, receiver): unknown {
      if (!isClientMember(property)) {
        const ownValue: unknown = Reflect.get(own, property, receiver);
        return ownValue;
      }
      const client = databases.client(context.require());
      const value: unknown = Reflect.get(client, property, client);
      return typeof value === 'function'
        ? (value as (...args: unknown[]) => unknown).bind(client)
        : value;
    },
  }) as AppPrismaClient;
}
