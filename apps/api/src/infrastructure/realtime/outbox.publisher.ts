import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';

import { ClockService } from '../../common/time/clock.service';
import { MetricsService } from '../metrics/metrics.service';
import { ShopContext } from '../prisma/shop-context';
import { ShopDatabases } from '../prisma/shop-databases';
import { RedisStatus } from '../redis/redis-status';

import { channelFor, isAudience } from './channels';
import { encodeEnvelope } from './event-envelope';
import { OutboxRepository, type OutboxRow } from './outbox.repository';
import { RedisPubSub } from './redis-pubsub';

import type { ShopKey } from '../prisma/shops';
import type { EventType } from '@pos/contracts';

const DRAIN_BATCH = 100;

/**
 * Publishes committed outbox rows to Redis (SYSTEM_DESIGN.md §5.2), each shop's rows on that shop's
 * channels (ADR-054). Fast path right after commit; unpublished rows are drained after startup, after
 * the publisher's Redis `ready` event and after the next successful publish following a failure.
 * A drain never wakes an idle database: it runs when the shop was used in the last few minutes,
 * otherwise with the shop's next request (`ShopContext.runWhenAwake`). There is no polling loop.
 */
@Injectable()
export class OutboxPublisher implements OnApplicationBootstrap {
  private readonly logger = new Logger(OutboxPublisher.name);
  private readonly drainNeeded = new Set<ShopKey>();
  private readonly draining = new Map<ShopKey, Promise<void>>();

  constructor(
    private readonly repository: OutboxRepository,
    private readonly pubsub: RedisPubSub,
    private readonly status: RedisStatus,
    private readonly metrics: MetricsService,
    private readonly clock: ClockService,
    private readonly shops: ShopContext,
    private readonly databases: ShopDatabases,
  ) {
    status.onReady('publisher', () => {
      this.drainEachShop();
    });
  }

  onApplicationBootstrap(): void {
    if (this.status.isReady('publisher')) {
      this.drainEachShop();
    }
  }

  /** After commit, inside the writing request: publishes these rows of the current shop. */
  async publish(seqs: readonly bigint[]): Promise<void> {
    const shop = this.shops.require();
    try {
      const rows = await this.repository.findUnpublished(seqs);
      await this.send(shop, rows);
      await this.repository.markPublished(
        rows.map((r) => r.seq),
        this.clock.now(),
      );
      if (this.drainNeeded.has(shop)) {
        void this.drain(shop);
      }
    } catch (error) {
      this.drainNeeded.add(shop);
      this.metrics.outboxPublishFailures.inc();
      this.logger.warn(
        { shop, reason: String(error) },
        'Outbox publish deferred until Redis is ready',
      );
    }
  }

  /** Publishes every unpublished row of `shop` in locked batches; concurrent calls share one run. */
  drain(shop: ShopKey): Promise<void> {
    const running = this.draining.get(shop);
    if (running !== undefined) {
      return running;
    }
    const run = this.shops
      .run(shop, () => this.drainAll(shop))
      .finally(() => {
        this.draining.delete(shop);
      });
    this.draining.set(shop, run);
    return run;
  }

  private drainEachShop(): void {
    for (const shop of this.databases.shops) {
      this.shops.runWhenAwake(shop, 'outbox-drain', () => this.drain(shop));
    }
  }

  private async drainAll(shop: ShopKey): Promise<void> {
    this.drainNeeded.delete(shop);
    try {
      let published = DRAIN_BATCH;
      while (published === DRAIN_BATCH) {
        published = await this.repository.runInTransaction(async (client) => {
          const rows = await this.repository.claimBatch(client, DRAIN_BATCH);
          await this.send(shop, rows);
          await this.repository.markPublished(
            rows.map((r) => r.seq),
            this.clock.now(),
            client,
          );
          return rows.length;
        });
      }
      this.metrics.outboxUnpublished.set({ shop }, await this.repository.countUnpublished());
    } catch (error) {
      this.drainNeeded.add(shop);
      this.metrics.outboxPublishFailures.inc();
      this.logger.warn({ shop, reason: String(error) }, 'Outbox drain interrupted');
    }
  }

  private async send(shop: ShopKey, rows: readonly OutboxRow[]): Promise<void> {
    for (const row of rows) {
      if (!isAudience(row.audience)) {
        this.logger.error(
          { shop, seq: String(row.seq) },
          'Outbox row with invalid audience skipped',
        );
        continue;
      }
      await this.pubsub.publish(
        channelFor(shop, row.audience),
        encodeEnvelope({
          seq: String(row.seq),
          type: row.type as EventType,
          schemaVersion: row.schemaVersion,
          occurredAt: row.createdAt.toISOString(),
          payload: row.payload as Record<string, unknown>,
        }),
      );
    }
  }
}
