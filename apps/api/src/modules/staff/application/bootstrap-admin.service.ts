import { Injectable } from '@nestjs/common';

import { createStaffUserInputSchema } from '@pos/validation';

import { AppError } from '../../../common/errors/app-error';
import { toFieldErrors } from '../../../common/validation/zod-validation.pipe';
import { UnitOfWork } from '../../../infrastructure/unit-of-work/unit-of-work';
import { AuditService } from '../../audit';
import { PasswordHasher } from '../../auth';
import { StaffRepository } from '../persistence/staff.repository';

import { UsernameAvailability } from './username-availability.service';

export interface BootstrapAdminInput {
  username: string;
  fullName: string;
  /** Temporary: the admin must choose a new password at first sign-in (ADR-054). */
  password: string;
}

/**
 * Creates a shop's first admin from `cli/create-admin.ts`, in the shop the CLI selected (ADR-054).
 * Refuses when that shop already has an active admin, or when any shop uses the username.
 */
@Injectable()
export class BootstrapAdminService {
  constructor(
    private readonly staff: StaffRepository,
    private readonly hasher: PasswordHasher,
    private readonly audit: AuditService,
    private readonly uow: UnitOfWork,
    private readonly usernames: UsernameAvailability,
  ) {}

  async execute(input: BootstrapAdminInput): Promise<string> {
    const parsed = createStaffUserInputSchema.safeParse({ ...input, role: 'ADMIN' });
    if (!parsed.success) {
      throw new AppError('BAD_USER_INPUT', 'Some fields are invalid.', {
        fieldErrors: toFieldErrors(parsed.error),
      });
    }
    const { username, fullName, password } = parsed.data;
    await this.usernames.assertAvailable(username);
    const passwordHash = await this.hasher.hash(password);
    return this.uow.run(async () => {
      if ((await this.staff.countActiveAdmins()) > 0) {
        throw new AppError('CONFLICT', 'An active admin already exists. Add accounts from Staff.');
      }
      const { id } = await this.staff.insert({
        username,
        fullName,
        role: 'ADMIN',
        passwordHash,
        createdById: null,
        mustChangePassword: true,
      });
      await this.audit.record('staff.created', null, {
        entityType: 'user',
        entityId: id,
        metadata: { role: 'ADMIN', via: 'cli' },
      });
      return id;
    });
  }
}
