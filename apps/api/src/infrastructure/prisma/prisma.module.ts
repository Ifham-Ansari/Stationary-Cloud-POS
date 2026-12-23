import { Global, Module } from '@nestjs/common';

import { ShopContext } from './shop-context';
import { ShopDatabases } from './shop-databases';
import { createShopRoutedClient } from './shop-routed-client';

export type { AppPrismaClient } from './shop-databases';

/**
 * The client repositories use (through `TransactionalClient`): it routes every call to the current
 * shop's database (ADR-054). Code that needs one shop's database regardless of the request (tests,
 * the health probe) asks `ShopDatabases.client(shop)` directly.
 */
export const PRISMA_CLIENT = 'PRISMA_CLIENT';

@Global()
@Module({
  providers: [
    ShopDatabases,
    ShopContext,
    {
      provide: PRISMA_CLIENT,
      inject: [ShopDatabases, ShopContext],
      useFactory: createShopRoutedClient,
    },
  ],
  exports: [PRISMA_CLIENT, ShopDatabases, ShopContext],
})
export class PrismaModule {}
