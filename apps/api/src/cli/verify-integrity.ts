import { parseArgs } from 'node:util';

import { createDatabaseClient, runIntegrityChecks } from '@pos/database';

import { shopDatabaseUrl, type ShopKey } from '../infrastructure/prisma/shops';

import { loadLocalEnv, selectShops } from './cli-shops';

/** Prints one shop's results; true when every check passed. */
async function verifyShop(shop: ShopKey, url: string): Promise<boolean> {
  const client = createDatabaseClient({ connectionString: url, maxConnections: 1 });
  try {
    const results = await runIntegrityChecks((sql) => client.$queryRaw(sql));
    for (const result of results) {
      const ids = result.ids.length === 0 ? '' : ` e.g. ${result.ids.join(', ')}`;
      console.log(
        `${shop} ${result.count === 0 ? 'PASS' : 'FAIL'} ${result.name}: ${String(result.count)}${ids}`,
      );
    }
    return results.every((result) => result.count === 0);
  } finally {
    await client.$disconnect();
  }
}

/**
 * `pnpm --filter @pos/api cli:verify-integrity [--shop <shop|all>]` (DATABASE.md §12): read-only
 * checks of stock, khata, bill and refund arithmetic, e.g. on a restored branch before switching to
 * it, for one shop or (default) every configured shop (ADR-054). Exit code 1 when any check finds
 * offending rows; output is counts plus the first 50 ids per check.
 */
async function main(): Promise<void> {
  const { values } = parseArgs({ options: { shop: { type: 'string', default: 'all' } } });
  loadLocalEnv();
  let passed = true;
  for (const shop of selectShops(values.shop, true)) {
    const url = shopDatabaseUrl(shop, process.env);
    if (url !== undefined) {
      passed = (await verifyShop(shop, url)) && passed;
    }
  }
  process.exitCode = passed ? 0 : 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
