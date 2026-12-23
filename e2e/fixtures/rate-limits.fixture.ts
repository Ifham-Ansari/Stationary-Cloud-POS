import { existsSync } from 'node:fs';
import path from 'node:path';

import { Redis } from 'ioredis';

import { assertLocalUrl, requireTestEnv } from '@pos/testkit';

const API_ENV_FILE = path.join(import.meta.dirname, '..', '..', 'apps', 'api', '.env');

/**
 * Empties the two per-IP counters the whole suite shares because every test comes from 127.0.0.1:
 * `login-ip` (30 per 15 minutes) and `ws-connect` (30 per minute). Without this, whichever test
 * passes the limit fails, depending on how many tests there are and how fast they run. The limits
 * themselves are unchanged and covered by the API's integration tests; the per-username `login`
 * limit still applies here.
 */
export async function resetSharedIpLimits(): Promise<void> {
  if (process.env['TEST_REDIS_URL'] === undefined && existsSync(API_ENV_FILE)) {
    process.loadEnvFile(API_ENV_FILE);
  }
  const url = requireTestEnv('TEST_REDIS_URL');
  assertLocalUrl(url);
  const redis = new Redis(url);
  try {
    const keys = await Promise.all(
      ['login-ip', 'ws-connect'].map((bucket) => redis.keys(`pos:v1:rl:${bucket}:*`)),
    );
    const found = keys.flat();
    if (found.length > 0) {
      await redis.del(...found);
    }
  } finally {
    redis.disconnect();
  }
}
