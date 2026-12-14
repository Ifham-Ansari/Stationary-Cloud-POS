import type { VendorFieldsFragment } from '@/graphql/__generated__/graphql';

/** Vendor balance and entry labels live in `@pos/domain`, shared with statement files (F-45). */
export { VENDOR_BALANCE_LABELS, VENDOR_ENTRY_LABELS, VENDOR_STATEMENT_LABELS } from '@pos/domain';

/** A vendor as khata lists show it: "products supplied" is the extra line. */
export function vendorSummary(vendor: VendorFieldsFragment) {
  return { ...vendor, detail: vendor.productsSupplied };
}
