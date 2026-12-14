import { getOperationAST } from 'graphql';
import { describe, expect, it } from 'vitest';

import { LIVE_QUERIES } from '@/lib/realtime/live-queries';

import {
  CustomerLedgerDocument,
  CustomerStatementDocument,
  CustomerStatementEntriesDocument,
} from './graphql/customers.documents';

describe('customer live query names (SYSTEM_DESIGN.md §5.4)', () => {
  it('are the real ledger and statement operations, so balance events refresh what is open', () => {
    const documents = [
      CustomerLedgerDocument,
      CustomerStatementDocument,
      CustomerStatementEntriesDocument,
    ];
    expect(documents.map((document) => getOperationAST(document)?.name?.value)).toEqual(
      LIVE_QUERIES.customerLedger,
    );
  });
});
