'use client';

import { useQuery } from '@apollo/client/react';

import { StatementView } from '@/components/ledger/StatementView';
import { useStatementPeriod } from '@/components/ledger/useStatementPeriod';

import {
  CUSTOMER_BALANCE_LABELS,
  CUSTOMER_ENTRY_LABELS,
  CUSTOMER_STATEMENT_LABELS,
} from '../customer-labels';
import {
  CustomerStatementDocument,
  CustomerStatementEntriesDocument,
} from '../graphql/customers.documents';

const LABELS = {
  balance: CUSTOMER_BALANCE_LABELS,
  totals: CUSTOMER_STATEMENT_LABELS,
  entries: CUSTOMER_ENTRY_LABELS,
};

/** Re-read each time the statement opens; balance events refetch it while open (no polling). */
const FRESH = { fetchPolicy: 'cache-and-network', nextFetchPolicy: 'cache-first' } as const;

/** A customer's monthly or lifetime statement with its downloads (F-45), Udhaar bills by number. */
export function CustomerStatement({ customer }: { customer: { id: string; name: string } }) {
  const statement = useStatementPeriod();
  const variables = { customerId: customer.id, period: statement.variables };
  const summary = useQuery(CustomerStatementDocument, { ...FRESH, variables });
  const entries = useQuery(CustomerStatementEntriesDocument, {
    ...FRESH,
    variables: { ...variables, after: statement.pages.after },
  });
  const page = (entries.data ?? entries.previousData)?.customerStatementEntries;
  return (
    <StatementView
      state={statement}
      partyName={customer.name}
      exportPath={`/v1/exports/customer-statement?customerId=${customer.id}`}
      labels={LABELS}
      summary={(summary.data ?? summary.previousData)?.customerStatement}
      entries={
        page && {
          ...page,
          nodes: page.nodes.map((entry) => ({ ...entry, reference: entry.billNumber })),
        }
      }
      error={summary.error ?? entries.error}
    />
  );
}
