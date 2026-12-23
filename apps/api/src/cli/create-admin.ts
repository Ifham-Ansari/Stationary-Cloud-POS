import 'reflect-metadata';

import { parseArgs } from 'node:util';

import { NestFactory } from '@nestjs/core';

import { AppModule } from '../app.module';
import { AppError } from '../common/errors/app-error';
import { ShopContext } from '../infrastructure/prisma/shop-context';
import { BootstrapAdminService } from '../modules/staff';

import { loadLocalEnv, selectShops } from './cli-shops';
import { readSecret } from './read-secret';

const USAGE = [
  'Usage: pnpm --filter @pos/api cli:create-admin <shop> <username> [temporary-password]',
  '         [--full-name "<Full Name>"]',
  "Creates the first admin of <shop> (shop1, shop2, …) in that shop's database only. Without a",
  'password argument it is prompted for (or read from piped stdin), which keeps it out of shell',
  'history. The admin must choose a new password at first sign-in.',
].join('\n');

/**
 * Bootstraps a shop's first admin (D-10, ADR-054): the username must be free in every shop, the
 * password is hashed with the app's argon2id settings, and the account starts with
 * `must_change_password`. Refuses when the shop already has an active admin.
 */
async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { 'full-name': { type: 'string' } },
  });
  const [shopArg, username, givenPassword] = positionals;
  if (shopArg === undefined || username === undefined || positionals.length > 3) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  loadLocalEnv();
  const [shop] = selectShops(shopArg, false);
  if (shop === undefined) {
    throw new Error('No shop selected.');
  }
  const password = givenPassword ?? (await readSecret('Temporary password for the new admin: '));
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(process.env), {
    logger: ['error', 'warn'],
    abortOnError: false,
  });
  try {
    const fullName = values['full-name'] ?? username;
    await app
      .get(ShopContext)
      .run(shop, () => app.get(BootstrapAdminService).execute({ username, fullName, password }));
    console.log(`Admin "${username}" created in ${shop}. They set their own password at sign-in.`);
  } catch (error) {
    if (!(error instanceof AppError)) {
      throw error;
    }
    const fields = error.details['fieldErrors'];
    console.error(`${error.message}${fields === undefined ? '' : ` ${JSON.stringify(fields)}`}`);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
