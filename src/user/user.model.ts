import { Field, Int, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class Account {
  @Field(() => Int)
  id!: number;

  @Field()
  currency!: string;

  /** Sum of completed incoming minus completed outgoing transactions. */
  @Field({ description: 'Decimal string, e.g. "12.30"' })
  balance!: string;

  /** Balance minus outgoing holds that are not settled yet. */
  @Field({ description: 'Decimal string, e.g. "12.30"' })
  available!: string;
}

@ObjectType()
export class User {
  @Field(() => Int)
  id!: number;

  @Field()
  name!: string;

  @Field(() => [Account])
  accounts?: Account[];
}
