/**
 * Integration tests need real services (TESTING.md §2). A missing variable fails loudly with
 * instructions; tests are never silently skipped.
 */
export function requireTestEnv(name: 'TEST_DATABASE_URL' | 'TEST_REDIS_URL'): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    throw new Error(
      `${name} is not set. Start local services with "pnpm services:up" and set ${name} ` +
        '(see TESTING.md §2 and the package .env.example).',
    );
  }
  return value;
}

/**
 * The environment for an API process under test: this process's variables, with `databaseUrl` as its
 * only database. A developer's `apps/api/.env` can hold real `SHOP1_DATABASE_URL`-style URLs, which
 * win over `DATABASE_URL` (ADR-054). They are blanked, not removed: the API loads that file itself and
 * would put a missing one back.
 */
export function singleDatabaseEnv(databaseUrl: string): Record<string, string | undefined> {
  assertLocalUrl(databaseUrl);
  const shopUrls = Object.keys(process.env).filter((name) => /^SHOP\d+_/i.test(name));
  return {
    ...process.env,
    ...Object.fromEntries(shopUrls.map((name) => [name, ''])),
    DIRECT_DATABASE_URL: '',
    DATABASE_URL: databaseUrl,
  };
}

/** Throws unless the URL points at a local host: tests must never touch a remote database. */
export function assertLocalUrl(url: string): void {
  const host = new URL(url).hostname;
  const local = ['localhost', '127.0.0.1', '::1', '[::1]'];
  if (!local.includes(host)) {
    throw new Error(`Refusing to run tests against non-local host "${host}".`);
  }
}
