import { z } from 'zod';

import { isBusinessMonth } from '@pos/domain';

import { idSchema } from './common.js';
import { pageArgsSchema } from './pagination.schemas.js';

/** A calendar month of business dates, `YYYY-MM` (F-45, D-32). */
export const businessMonthSchema = z
  .string()
  .refine(isBusinessMonth, { error: 'Choose a month (YYYY-MM)' });

const onePeriod = (value: {
  month?: string | null | undefined;
  lifetime?: boolean | null | undefined;
}) => !(value.lifetime === true && value.month != null);
const ONE_PERIOD = {
  error: 'Choose a month or the lifetime statement, not both',
  path: ['month'],
};

/**
 * Which khata statement (F-45, D-32): one `month`, or `lifetime` for every entry. Without either
 * (or without a period at all) it is the current business month.
 */
export const statementPeriodSchema = z
  .object({ month: businessMonthSchema.nullish(), lifetime: z.boolean().nullish() })
  .refine(onePeriod, ONE_PERIOD)
  .nullish();
export type StatementPeriod = z.output<typeof statementPeriodSchema>;

/** `customerStatement(customerId, period)`: the totals. */
export const customerStatementArgsSchema = z.object({
  customerId: idSchema,
  period: statementPeriodSchema,
});
export type CustomerStatementArgs = z.output<typeof customerStatementArgsSchema>;

/** `customerStatementEntries(customerId, period, first, after)`: oldest first. */
export const customerStatementEntriesArgsSchema = pageArgsSchema.extend({
  customerId: idSchema,
  period: statementPeriodSchema,
});
export type CustomerStatementEntriesArgs = z.output<typeof customerStatementEntriesArgsSchema>;

/** `vendorStatement(vendorId, period)`. */
export const vendorStatementArgsSchema = z.object({
  vendorId: idSchema,
  period: statementPeriodSchema,
});
export type VendorStatementArgs = z.output<typeof vendorStatementArgsSchema>;

/** `vendorStatementEntries(vendorId, period, first, after)`. */
export const vendorStatementEntriesArgsSchema = pageArgsSchema.extend({
  vendorId: idSchema,
  period: statementPeriodSchema,
});
export type VendorStatementEntriesArgs = z.output<typeof vendorStatementEntriesArgsSchema>;

/** The query string of a statement download: CSV or PDF, a month or `lifetime=true`. */
const exportPeriod = {
  format: z.enum(['csv', 'pdf']),
  month: businessMonthSchema.optional(),
  lifetime: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
};

/** `GET /v1/exports/customer-statement?customerId=&format=&month=|lifetime=true` (API.md §9). */
export const customerStatementExportQuerySchema = z
  .object({ customerId: idSchema, ...exportPeriod })
  .refine(onePeriod, ONE_PERIOD);
export type CustomerStatementExportQuery = z.output<typeof customerStatementExportQuerySchema>;

/** `GET /v1/exports/vendor-statement?vendorId=&format=&month=|lifetime=true` (API.md §9). */
export const vendorStatementExportQuerySchema = z
  .object({ vendorId: idSchema, ...exportPeriod })
  .refine(onePeriod, ONE_PERIOD);
export type VendorStatementExportQuery = z.output<typeof vendorStatementExportQuerySchema>;
