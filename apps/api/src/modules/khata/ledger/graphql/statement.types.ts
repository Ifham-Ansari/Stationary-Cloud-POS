import { ArgsType, Field, InputType, Int, ObjectType } from '@nestjs/graphql';

import { BusinessDateScalar, MoneyScalar } from '../../../../common/graphql/scalars';
import { PageArgs } from '../../../../common/pagination/page.args';

/** Which statement (F-45, D-32). Shapes only; validation is in `@pos/validation`. */
@InputType('StatementPeriodInput')
export class StatementPeriodInput {
  @Field(() => String, {
    nullable: true,
    description: 'A calendar month of business dates, YYYY-MM.',
  })
  month?: string | null;

  @Field(() => Boolean, { nullable: true, description: 'Every entry instead of one month.' })
  lifetime?: boolean | null;
}

/** A khata statement's totals (F-45): SQL sums over every entry of the party, never a page. */
@ObjectType('KhataStatement')
export class KhataStatement {
  @Field(() => String, { nullable: true, description: 'YYYY-MM; null for the lifetime statement.' })
  month!: string | null;

  @Field(() => BusinessDateScalar, { nullable: true, description: 'Null for the lifetime.' })
  from!: string | null;

  @Field(() => BusinessDateScalar, { description: 'The last day, or today for the lifetime.' })
  to!: string;

  @Field(() => MoneyScalar, { description: 'The balance before `from` (0 for the lifetime).' })
  openingBalance!: string;

  @Field(() => MoneyScalar, { description: 'Σ entries that raised the balance.' })
  raised!: string;

  @Field(() => MoneyScalar, { description: 'Σ entries that lowered it, as a positive amount.' })
  lowered!: string;

  @Field(() => MoneyScalar, { description: 'opening + raised − lowered.' })
  closingBalance!: string;

  @Field(() => Int)
  entryCount!: number;
}

/** Fields of `customerStatement` / `vendorStatement` besides the party id. */
@ArgsType()
export abstract class StatementArgs {
  @Field(() => StatementPeriodInput, {
    nullable: true,
    description: 'Default: the current business month.',
  })
  period?: StatementPeriodInput | null;
}

/** Fields of `customerStatementEntries` / `vendorStatementEntries` besides the party id. */
@ArgsType()
export abstract class StatementEntriesArgs extends PageArgs {
  @Field(() => StatementPeriodInput, {
    nullable: true,
    description: 'Default: the current business month.',
  })
  period?: StatementPeriodInput | null;
}
