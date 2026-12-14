'use client';

import { useQuery } from '@apollo/client/react';

import { StatementView } from '@/components/ledger/StatementView';
import { useStatementPeriod } from '@/components/ledger/useStatementPeriod';

import {
  VendorStatementDocument,
  VendorStatementEntriesDocument,
} from '../graphql/vendors.documents';
import {
  VENDOR_BALANCE_LABELS,
  VENDOR_ENTRY_LABELS,
  VENDOR_STATEMENT_LABELS,
} from '../vendor-labels';

const LABELS = {
  balance: VENDOR_BALANCE_LABELS,
  totals: VENDOR_STATEMENT_LABELS,
  entries: VENDOR_ENTRY_LABELS,
};

/** Re-read each time the statement opens; balance events refetch it while open (no polling). */
const FRESH = { fetchPolicy: 'cache-and-network', nextFetchPolicy: 'cache-first' } as const;

/** A vendor's monthly or lifetime statement, purchases against payments, with downloads (F-45). */
export function VendorStatement({ vendor }: { vendor: { id: string; name: string } }) {
  const statement = useStatementPeriod();
  const variables = { vendorId: vendor.id, period: statement.variables };
  const summary = useQuery(VendorStatementDocument, { ...FRESH, variables });
  const entries = useQuery(VendorStatementEntriesDocument, {
    ...FRESH,
    variables: { ...variables, after: statement.pages.after },
  });
  return (
    <StatementView
      state={statement}
      partyName={vendor.name}
      exportPath={`/v1/exports/vendor-statement?vendorId=${vendor.id}`}
      labels={LABELS}
      summary={(summary.data ?? summary.previousData)?.vendorStatement}
      entries={(entries.data ?? entries.previousData)?.vendorStatementEntries}
      error={summary.error ?? entries.error}
    />
  );
}
