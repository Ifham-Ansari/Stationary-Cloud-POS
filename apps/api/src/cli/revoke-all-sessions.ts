import 'reflect-metadata';

import { parseArgs } from 'node:util';

import { NestFactory } from '@nestjs/core';

import { AppModule } from '../app.module';
import { ShopContext } from '../infrastructure/prisma/shop-context';
import { UnitOfWork } from '../infrastructure/unit-of-work/unit-of-work';
import { AuditService } from '../modules/audit';
import { SessionRevocationService } from '../modules/auth';

import { loadLocalEnv, selectShops } from './cli-shops';

/**
 * `pnpm --filter @pos/api cli:revoke-all-sessions --shop <shop|all> --confirm` (DEPLOYMENT.md §10,
 * leaked secret): signs everyone out of one shop, or of every shop with `all` (ADR-054). Sessions are
 * revoked in PostgreSQL, cached sessions get tombstones, and `session.revoked` events close every
 * open socket on every API instance; staff sign in again.
 */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { shop: { type: 'string' }, confirm: { type: 'boolean' } },
  });
  if (values.confirm !== true) {
    console.error('This signs out every user. Run again with --shop <shop|all> --confirm.');
    process.exitCode = 2;
    return;
  }
  loadLocalEnv();
  const shops = selectShops(values.shop, true);
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(process.env), {
    logger: ['error', 'warn'],
    abortOnError: false,
  });
  try {
    for (const shop of shops) {
      const count = await app.get(ShopContext).run(shop, () =>
        app.get(UnitOfWork).run(async () => {
          const revoked = await app
            .get(SessionRevocationService)
            .revoke({ everyone: true }, 'SECURITY_RESET');
          await app.get(AuditService).record('auth.allSessionsRevoked', null, {
            metadata: { sessions: revoked },
          });
          return revoked;
        }),
      );
      console.log(`${shop}: ${String(count)} session(s) revoked. Everyone must sign in again.`);
    }
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
