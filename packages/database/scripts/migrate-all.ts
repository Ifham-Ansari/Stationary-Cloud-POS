import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { SHOPS, shopDirectUrl, shopEnvNames, type ShopKey } from '../src/shops.js';

/**
 * `prisma migrate deploy` against every shop's database, one after another (DEPLOYMENT.md §6,
 * ADR-054). Runs as its own deploy step (GitHub Actions), never on API boot. A shop without a direct
 * URL is skipped and listed; the first failure stops the run and names the shop, and the shops after
 * it are not touched. Exits non-zero when nothing was migrated, so a missing secret cannot pass.
 */
const packageRoot = path.join(import.meta.dirname, '..');
const envFile = path.join(packageRoot, '.env');
if (existsSync(envFile)) {
  process.loadEnvFile(envFile); // local runs only; real variables always win
}

const cli = path.join(packageRoot, 'node_modules', 'prisma', 'build', 'index.js');

function migrate(shop: ShopKey, directUrl: string): boolean {
  console.log(`\n[${shop}] prisma migrate deploy`);
  const result = spawnSync(process.execPath, [cli, 'migrate', 'deploy'], {
    cwd: packageRoot,
    // Only this shop's URL reaches Prisma; the URL itself is never printed.
    env: { ...process.env, DIRECT_DATABASE_URL: directUrl, DATABASE_URL: directUrl },
    stdio: 'inherit',
  });
  return result.status === 0;
}

const migrated: ShopKey[] = [];
const skipped: ShopKey[] = [];
for (const [index, shop] of SHOPS.entries()) {
  const url = shopDirectUrl(shop, process.env);
  if (url === undefined) {
    skipped.push(shop);
    continue;
  }
  if (!migrate(shop, url)) {
    const notRun = SHOPS.slice(index + 1).filter((later) => !skipped.includes(later));
    console.error(`\nMigration FAILED for ${shop}. Its database may be partly migrated.`);
    console.error(`Migrated before it: ${migrated.join(', ') || 'none'}.`);
    console.error(`Not attempted: ${notRun.join(', ') || 'none'}.`);
    process.exit(1);
  }
  migrated.push(shop);
}

// In GitHub Actions a skipped shop is also a warning on the run's summary page.
const warn = process.env['GITHUB_ACTIONS'] === 'true' ? '::warning::' : '';
for (const shop of skipped) {
  console.log(`${warn}[${shop}] skipped: ${shopEnvNames(shop).direct} is not set`);
}
if (migrated.length === 0) {
  console.error('No shop was migrated: set SHOP1_DIRECT_DATABASE_URL (or DIRECT_DATABASE_URL).');
  process.exit(1);
}
console.log(`Migrated: ${migrated.join(', ')}.`);
