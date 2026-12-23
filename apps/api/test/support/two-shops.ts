import {
  createStatementCounter,
  createTcpProxy,
  type StatementCounter,
  type TestDatabase,
} from '@pos/testkit';

import {
  ShopDatabases,
  type AppPrismaClient,
} from '../../src/infrastructure/prisma/shop-databases';

import { startHarness, type Harness } from './harness';
import { createFileDatabase } from './services';

/**
 * One API instance serving two shops, each on its own throwaway database (ADR-054). `h` is shop1
 * (its proxy, statement counter and client); `shop2` has its own proxy and statement counter, so
 * a test can prove which database a request touched.
 */
export interface TwoShops {
  h: Harness;
  shop2: { db: TestDatabase; statements: StatementCounter; prisma: () => AppPrismaClient };
  stop: () => Promise<void>;
}

export async function startTwoShops(env: Readonly<Record<string, string>> = {}): Promise<TwoShops> {
  const db = await createFileDatabase();
  const statements = createStatementCounter();
  const proxy = await createTcpProxy(db.url, {
    onClientData: (connection, chunk) => {
      statements.feed(connection, chunk);
    },
  });
  const h = await startHarness({ env: { ...env, SHOP2_DATABASE_URL: proxy.wrap(db.url) } });
  return {
    h,
    shop2: { db, statements, prisma: () => h.app.get(ShopDatabases).client('shop2') },
    stop: async () => {
      await h.stop();
      await proxy.close();
      await db.drop();
    },
  };
}

/** Signs in over HTTP, optionally sending a `shop_hint` cookie; returns the cookies it set. */
export async function signIn(
  baseUrl: string,
  user: { username: string; password: string },
  hint?: string,
): Promise<{
  status: number;
  session: string | undefined;
  hint: string | undefined;
  code: unknown;
}> {
  const response = await fetch(`${baseUrl}/graphql`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(hint === undefined ? {} : { cookie: `shop_hint=${hint}` }),
    },
    body: JSON.stringify({
      query: 'mutation Login($input: LoginInput!) { login(input: $input) { username } }',
      variables: { input: { username: user.username, password: user.password } },
    }),
  });
  const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(';')[0] ?? '');
  const body = (await response.json()) as { errors?: { extensions?: { code?: unknown } }[] };
  return {
    status: response.status,
    session: cookies.find((cookie) => cookie.startsWith('__Host-pos_sid=')),
    hint: cookies.find((cookie) => cookie.startsWith('shop_hint='))?.split('=')[1],
    code: body.errors?.[0]?.extensions?.code,
  };
}
