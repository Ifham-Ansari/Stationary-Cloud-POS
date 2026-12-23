import { Injectable } from '@nestjs/common';

import { AppError } from '../../../common/errors/app-error';
import { ShopContext } from '../../../infrastructure/prisma/shop-context';
import { ShopDatabases } from '../../../infrastructure/prisma/shop-databases';
import { StaffRepository } from '../persistence/staff.repository';

/** The same response as a unique-index violation, so it says nothing about other shops. */
export function usernameTaken(): AppError {
  return new AppError('CONFLICT', 'Some fields are invalid.', {
    fieldErrors: { username: 'This username is already taken' },
  });
}

/**
 * Usernames are unique across every shop (ADR-054): login finds the shop by username, so two shops
 * must never share one. Each shop's unique index covers its own table; this check covers the
 * others before an account is created. It reads each shop in a fresh context, outside the caller's
 * transaction, and wakes the other shops' databases only when an account is created (rare).
 *
 * Two shops creating the same username in the same instant can both pass; the cost is that only one
 * of them can sign in, and the admin sees it at once (accepted risk, ADR-054).
 */
@Injectable()
export class UsernameAvailability {
  constructor(
    private readonly staff: StaffRepository,
    private readonly shops: ShopContext,
    private readonly databases: ShopDatabases,
  ) {}

  async assertAvailable(username: string): Promise<void> {
    for (const shop of this.databases.shops) {
      if (await this.shops.run(shop, () => this.staff.usernameExists(username))) {
        throw usernameTaken();
      }
    }
  }
}
