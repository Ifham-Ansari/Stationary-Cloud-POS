import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';

import { sleep } from '../../../common/time/sleep';
import { ShopContext } from '../../../infrastructure/prisma/shop-context';
import { ShopDatabases } from '../../../infrastructure/prisma/shop-databases';
import { DEFAULT_SHOP, isShopKey, type ShopKey } from '../../../infrastructure/prisma/shops';
import { PRODUCT_IMPORT_QUEUE } from '../../../infrastructure/queue/queue-names';
import { QueueRuntime } from '../../../infrastructure/queue/queue-runtime';
import { RedisStatus } from '../../../infrastructure/redis/redis-status';
import { ImportJobsRepository } from '../persistence/import-jobs.repository';

import { ImportRunner } from './import-runner.service';

/** How long an upload waits for Redis to accept the job before leaving it to the drain. */
const ENQUEUE_TIMEOUT_MS = 2_000;

/** Jobs queued before multi-shop carry no shop: they all belong to shop1 (ADR-054). */
function shopOf(data: Readonly<Record<string, unknown>>): ShopKey {
  const shop = data['shop'];
  return isShopKey(shop) ? shop : DEFAULT_SHOP;
}

/**
 * Puts staged jobs on the `product-import` queue (SYSTEM_DESIGN.md §6.8) and runs them there. The
 * BullMQ job id is the shop and import job id, so enqueueing twice is harmless. An upload never waits
 * on a Redis outage: the job stays `QUEUED` in PostgreSQL and the drain enqueues it once Redis is
 * ready (RED-08). BullMQ retries a failed run; the runner resumes at the first `PENDING` row.
 *
 * One queue serves every shop (ADR-054): each job names its shop and runs inside it. The drain, like
 * the outbox's, waits until the shop's database is awake instead of querying it at startup.
 */
@Injectable()
export class ImportQueue implements OnApplicationBootstrap {
  private readonly logger = new Logger(ImportQueue.name);

  constructor(
    private readonly runtime: QueueRuntime,
    private readonly jobs: ImportJobsRepository,
    private readonly shops: ShopContext,
    private readonly databases: ShopDatabases,
    runner: ImportRunner,
    status: RedisStatus,
  ) {
    runtime.register(PRODUCT_IMPORT_QUEUE, (data) =>
      this.shops.run(shopOf(data), () => runner.run(String(data['importJobId']))),
    );
    status.onReady('publisher', () => {
      this.drainEachShop();
    });
  }

  onApplicationBootstrap(): void {
    this.drainEachShop();
  }

  /** In the job's shop. True when Redis accepted the job; false leaves it for the drain. */
  async enqueue(importJobId: string): Promise<boolean> {
    if (!this.runtime.canAccept(PRODUCT_IMPORT_QUEUE)) {
      return false;
    }
    const shop = this.shops.require();
    const added = this.runtime
      .add(PRODUCT_IMPORT_QUEUE, { importJobId, shop }, `${shop}-${importJobId}`)
      .then(() => true)
      .catch((error: unknown) => {
        this.logger.warn(
          { shop, importJobId, reason: String(error) },
          'Import left queued for the drain',
        );
        return false;
      });
    return Promise.race([added, sleep(ENQUEUE_TIMEOUT_MS).then(() => false)]);
  }

  /** Enqueues every job of `shop` not yet finished (the queue de-duplicates by job id). */
  drain(shop: ShopKey): Promise<void> {
    return this.shops.run(shop, async () => {
      if (!this.runtime.canAccept(PRODUCT_IMPORT_QUEUE)) {
        return;
      }
      try {
        for (const job of await this.jobs.queuedIds()) {
          await this.enqueue(job.id);
        }
      } catch (error) {
        this.logger.warn({ shop, reason: String(error) }, 'Import drain deferred');
      }
    });
  }

  private drainEachShop(): void {
    for (const shop of this.databases.shops) {
      this.shops.runWhenAwake(shop, 'import-drain', () => this.drain(shop));
    }
  }
}
