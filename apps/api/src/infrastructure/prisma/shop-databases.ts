import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';

import { createDatabaseClient } from '@pos/database';

import { APP_CONFIG, type AppConfig } from '../../config/app-config';

import { configuredShops, shopDatabaseUrl, type ShopKey } from './shops';

export type AppPrismaClient = ReturnType<typeof createDatabaseClient>;

/**
 * One Prisma client (connection pool) per shop database (ADR-054), created on first use and reused
 * for the life of the process. Nothing connects at startup, so a shop nobody uses never wakes its
 * Neon compute. Idle connections close after a few seconds (`createDatabaseClient`), so an idle pool
 * holds none either.
 */
@Injectable()
export class ShopDatabases implements OnApplicationShutdown {
  private readonly logger = new Logger(ShopDatabases.name);
  private readonly clients = new Map<ShopKey, AppPrismaClient>();
  /** Shops with a database URL, in registry order. Shop1 is always present (env validation). */
  readonly shops: readonly ShopKey[];

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    this.shops = configuredShops(config);
  }

  isConfigured(shop: ShopKey): boolean {
    return this.shops.includes(shop);
  }

  /** `first` (when configured), then the other shops: login checks the hinted shop first. */
  ordered(first: ShopKey | undefined): ShopKey[] {
    return first !== undefined && this.isConfigured(first)
      ? [first, ...this.shops.filter((shop) => shop !== first)]
      : [...this.shops];
  }

  client(shop: ShopKey): AppPrismaClient {
    const existing = this.clients.get(shop);
    if (existing !== undefined) {
      return existing;
    }
    const url = this.isConfigured(shop) ? shopDatabaseUrl(shop, this.config) : undefined;
    if (url === undefined) {
      throw new Error(`Shop "${shop}" has no database configured.`);
    }
    const client = createDatabaseClient({
      connectionString: url,
      maxConnections: this.config.DB_POOL_MAX,
    });
    this.clients.set(shop, client);
    this.logger.log({ shop }, 'Shop database pool created');
    return client;
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([...this.clients.values()].map((client) => client.$disconnect()));
  }
}
