import { Injectable } from '@nestjs/common';

import { isUniqueViolation } from '../../../common/errors/prisma-error.mapper';
import { UnitOfWork } from '../../../infrastructure/unit-of-work/unit-of-work';
import { AuditService } from '../../audit';
import { PasswordHasher } from '../../auth';
import { StaffRepository, type StaffRow } from '../persistence/staff.repository';

import { UsernameAvailability, usernameTaken } from './username-availability.service';

import type { Principal } from '../../../common/auth/principal';
import type { CreateStaffUserInput } from '@pos/validation';

/**
 * Creates staff accounts in the current shop, the admin's own (ADR-054), and records the actor or the
 * self-service origin. A username used in any shop is refused.
 */
@Injectable()
export class CreateStaffUserService {
  constructor(
    private readonly staff: StaffRepository,
    private readonly hasher: PasswordHasher,
    private readonly audit: AuditService,
    private readonly uow: UnitOfWork,
    private readonly usernames: UsernameAvailability,
  ) {}

  async execute(input: CreateStaffUserInput, viewer: Principal | null): Promise<StaffRow> {
    await this.usernames.assertAvailable(input.username);
    const passwordHash = await this.hasher.hash(input.password);
    try {
      return await this.uow.run(async () => {
        const user = await this.staff.insert({
          username: input.username,
          fullName: input.fullName,
          role: input.role,
          passwordHash,
          createdById: viewer?.userId ?? null,
        });
        await this.audit.record('staff.created', viewer?.userId ?? null, {
          entityType: 'user',
          entityId: user.id,
          metadata: { role: user.role, ...(viewer === null ? { via: 'signup' } : {}) },
        });
        return user;
      });
    } catch (error) {
      if (isUniqueViolation(error, 'username')) {
        throw usernameTaken();
      }
      throw error;
    }
  }
}
