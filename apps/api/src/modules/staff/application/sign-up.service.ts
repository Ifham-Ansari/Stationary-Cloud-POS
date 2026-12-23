import { createHash, timingSafeEqual } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import { signUpInputSchema, type SignUpInput } from '@pos/validation';

import { AppError } from '../../../common/errors/app-error';
import { RequestContext } from '../../../common/http/request-context';
import { ZodValidationPipe } from '../../../common/validation/zod-validation.pipe';
import { APP_CONFIG, type AppConfig } from '../../../config/app-config';
import { ShopContext } from '../../../infrastructure/prisma/shop-context';
import { ShopDatabases } from '../../../infrastructure/prisma/shop-databases';
import { DEFAULT_SHOP } from '../../../infrastructure/prisma/shops';
import { RateLimiterService } from '../../../infrastructure/rate-limit/rate-limiter.service';

import { CreateStaffUserService } from './create-staff-user.service';

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/**
 * Self-service sign-up with the shared secret (D-10). It has no session, so it cannot know a shop:
 * with more than one shop it is turned off, and accounts are added by each shop's admin instead. With
 * one shop it creates the account there, as before multi-shop (ADR-054).
 */
@Injectable()
export class SignUpService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly limiter: RateLimiterService,
    private readonly request: RequestContext,
    private readonly creator: CreateStaffUserService,
    private readonly shops: ShopContext,
    private readonly databases: ShopDatabases,
  ) {}

  async execute(input: SignUpInput): Promise<void> {
    await this.limiter.consume('signup-global', 'all');
    await this.limiter.consume('signup-ip', this.request.client().ip ?? 'unknown');
    if (this.databases.shops.length > 1) {
      throw new AppError('FORBIDDEN', 'Sign-up is turned off. Ask your shop admin for an account.');
    }

    const configured = this.config.SIGNUP_SECRET ?? '';
    const matches = timingSafeEqual(digest(input.signupSecret), digest(configured));
    if (!matches || configured.length === 0) {
      throw new AppError('UNAUTHENTICATED', 'Invalid signup secret.');
    }

    const { username, fullName, password, role } = new ZodValidationPipe(
      signUpInputSchema,
    ).transform(input);
    await this.shops.run(DEFAULT_SHOP, () =>
      this.creator.execute({ username, fullName, password, role }, null),
    );
  }
}
