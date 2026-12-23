import { Injectable, Logger } from '@nestjs/common';
import { CLS_REQ, ClsService } from 'nestjs-cls';

import { ClockService } from '../../common/time/clock.service';

import type { ShopKey } from './shops';

const SHOP_KEY = 'pos:shop';
/** Neon suspends a compute after 5 idle minutes; a shop used more recently is surely still awake. */
const AWAKE_MS = 4 * 60_000;

type DeferredTask = () => Promise<void>;

/**
 * Which shop's database the current work runs against (ADR-054), kept in the request's CLS context.
 * An HTTP request gets its shop only from its verified session (`AccessGuard` → `enter`), never from
 * a header, query or body. Background work and CLIs run inside `run(shop, …)`. With no shop, every
 * database call fails (`require`), so a request can never fall through to a default database.
 */
@Injectable()
export class ShopContext {
  private readonly logger = new Logger(ShopContext.name);
  private readonly deferred = new Map<ShopKey, Map<string, DeferredTask>>();
  private readonly lastActive = new Map<ShopKey, number>();

  constructor(
    private readonly cls: ClsService,
    private readonly clock: ClockService,
  ) {}

  current(): ShopKey | undefined {
    return this.cls.isActive() ? this.cls.get<ShopKey | undefined>(SHOP_KEY) : undefined;
  }

  require(): ShopKey {
    const shop = this.current();
    if (shop === undefined) {
      throw new Error('No shop is selected for this database call.');
    }
    return shop;
  }

  /**
   * Binds the current request to `shop` once it is known (a second, different shop is refused), then
   * starts any work that was waiting for this shop's next request. Outside a CLS context (a WebSocket
   * subscription) there is nothing to bind: such code never reaches a database.
   */
  enter(shop: ShopKey): void {
    if (!this.cls.isActive()) {
      return;
    }
    const current = this.current();
    if (current !== undefined && current !== shop) {
      throw new Error('This request is already bound to another shop.');
    }
    this.cls.set(SHOP_KEY, shop);
    this.touch(shop);
  }

  /**
   * Runs `work` in a fresh context bound to `shop`. Only the HTTP request (client IP and user agent
   * for audit rows) is carried over; an outer transaction never is, so work for another shop cannot
   * join the caller's transaction. It does not start deferred work: only a request (`enter`) does,
   * so a CLI or background job never triggers housekeeping.
   */
  run<T>(shop: ShopKey, work: () => Promise<T>): Promise<T> {
    const request: unknown = this.cls.isActive() ? this.cls.get(CLS_REQ) : undefined;
    this.lastActive.set(shop, this.clock.now().getTime());
    return this.cls.run({ ifNested: 'override' }, () => {
      if (request !== undefined) {
        this.cls.set(CLS_REQ, request);
      }
      this.cls.set(SHOP_KEY, shop);
      return work();
    });
  }

  /**
   * Housekeeping (outbox and import drains) that must never wake an idle database: runs now when the
   * shop's database was used in the last few minutes, otherwise with its next request. At startup
   * no shop has been used, so nothing queries a database until a request arrives (ADR-054).
   */
  runWhenAwake(shop: ShopKey, name: string, task: DeferredTask): void {
    const last = this.lastActive.get(shop);
    if (last !== undefined && this.clock.now().getTime() - last < AWAKE_MS) {
      this.start(shop, name, task);
    } else {
      this.whenNextActive(shop, name, task);
    }
  }

  /** Runs `task` with the shop's next request instead of now. One task per name and shop. */
  whenNextActive(shop: ShopKey, name: string, task: DeferredTask): void {
    const tasks = this.deferred.get(shop) ?? new Map<string, DeferredTask>();
    tasks.set(name, task);
    this.deferred.set(shop, tasks);
  }

  /** A request for the shop: remember when, and start what was waiting for it. */
  private touch(shop: ShopKey): void {
    this.lastActive.set(shop, this.clock.now().getTime());
    const tasks = this.deferred.get(shop);
    if (tasks === undefined) {
      return;
    }
    this.deferred.delete(shop);
    for (const [name, task] of tasks) {
      this.start(shop, name, task);
    }
  }

  private start(shop: ShopKey, name: string, task: DeferredTask): void {
    this.run(shop, task).catch((error: unknown) => {
      this.logger.warn({ shop, task: name, reason: String(error) }, 'Deferred shop task failed');
    });
  }
}
