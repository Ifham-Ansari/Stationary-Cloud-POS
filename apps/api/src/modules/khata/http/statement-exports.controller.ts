import { Controller, Get, Query, Res } from '@nestjs/common';

import {
  customerStatementExportQuerySchema,
  vendorStatementExportQuerySchema,
  type CustomerStatementExportQuery,
  type VendorStatementExportQuery,
} from '@pos/validation';

import { RequirePermission } from '../../../common/auth/access-policy';
import { CurrentViewer } from '../../../common/auth/current-viewer.decorator';
import { ZodValidationPipe } from '../../../common/validation/zod-validation.pipe';
import { sendSheet } from '../../../infrastructure/files/send-sheet';
import { RateLimiterService } from '../../../infrastructure/rate-limit/rate-limiter.service';
import { AuditService } from '../../audit';
import { CustomersService } from '../customers/application/customers.service';
import { VendorsService } from '../vendors/application/vendors.service';

import type { Principal } from '../../../common/auth/principal';
import type { PartyKind } from '../ledger/party-store';
import type { StatementFile } from '../ledger/statement-sheet';
import type { StatementPeriod } from '@pos/validation';
import type { Response } from 'express';

/** What a statement download asks for, whichever party kind. */
interface StatementRequest {
  partyId: string;
  format: 'csv' | 'pdf';
  month?: string | undefined;
  lifetime: boolean;
}

/**
 * Khata statement downloads (F-45, D-32; API.md §9): a month or the lifetime as CSV or PDF, for
 * whoever may read the party (cashiers too, D-11). Rate-limited (`export`, 20/hour) and audited
 * like every export, and streamed in batches of 500.
 */
@Controller('v1/exports')
export class StatementExportsController {
  constructor(
    private readonly customers: CustomersService,
    private readonly vendors: VendorsService,
    private readonly limiter: RateLimiterService,
    private readonly audit: AuditService,
  ) {}

  @Get('customer-statement')
  @RequirePermission('customers:read')
  async customerStatement(
    @Query(new ZodValidationPipe(customerStatementExportQuerySchema))
    query: CustomerStatementExportQuery,
    @CurrentViewer() viewer: Principal,
    @Res() res: Response,
  ): Promise<void> {
    const request = { ...query, partyId: query.customerId };
    await this.send('customer', request, viewer, res, (period) =>
      this.customers.statementFile(query.customerId, period),
    );
  }

  @Get('vendor-statement')
  @RequirePermission('vendors:read')
  async vendorStatement(
    @Query(new ZodValidationPipe(vendorStatementExportQuerySchema))
    query: VendorStatementExportQuery,
    @CurrentViewer() viewer: Principal,
    @Res() res: Response,
  ): Promise<void> {
    const request = { ...query, partyId: query.vendorId };
    await this.send('vendor', request, viewer, res, (period) =>
      this.vendors.statementFile(query.vendorId, period),
    );
  }

  /** Limit, build (NOT_FOUND before any byte is sent), audit, then stream. */
  private async send(
    kind: PartyKind,
    request: StatementRequest,
    viewer: Principal,
    res: Response,
    build: (period: StatementPeriod) => Promise<StatementFile>,
  ): Promise<void> {
    await this.limiter.consume('export', viewer.userId);
    const file = await build({ month: request.month ?? null, lifetime: request.lifetime });
    await this.audit.record(`${kind}.statementExported`, viewer.userId, {
      entityType: kind,
      entityId: request.partyId,
      metadata: { period: file.period, format: request.format },
    });
    await sendSheet(res, request.format, file.name, file.sheet);
  }
}
