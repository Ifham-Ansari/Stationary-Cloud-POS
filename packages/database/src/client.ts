import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from './generated/prisma/client.js';

export interface DatabaseClientOptions {
  /** Pooled URL in production (DECISIONS.md ADR-006); local URL in development and tests. */
  connectionString: string;
  /** Maximum pooled connections held by this process. */
  maxConnections?: number;
  /**
   * How long an unused pooled connection stays open. Kept short so an idle process holds no
   * connection and Neon can suspend the compute after its 5 idle minutes (ADR-054).
   */
  idleTimeoutMs?: number;
}

/**
 * The single place a Prisma client is constructed (Prisma 7 requires a driver adapter).
 * Applications must not instantiate `PrismaClient` directly.
 */
export function createDatabaseClient(options: DatabaseClientOptions): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: options.connectionString,
    max: options.maxConnections ?? 10,
    idleTimeoutMillis: options.idleTimeoutMs ?? 10_000,
  });
  return new PrismaClient({ adapter });
}
