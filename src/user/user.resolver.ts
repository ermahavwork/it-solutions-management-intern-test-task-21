import { Args, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { PrismaService } from '../prisma/prisma.service.js';
import { Account, User } from './user.model.js';

@Resolver(() => User)
export class UserResolver {
  constructor(private readonly prisma: PrismaService) {}

  @Query(() => User, { nullable: true })
  user(@Args('name') name: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { name } });
  }

  // One statement, so every account is computed from the same snapshot.
  // A hold is settled once it has a COMPLETED (capture) or FAILED (release)
  // child; only the captured amount moves the balance.
  @ResolveField(() => [Account])
  accounts(@Parent() user: User): Promise<Account[]> {
    return this.prisma.$queryRaw<Account[]>`
      SELECT a.id,
             a.currency,
             t.balance::text            AS balance,
             (t.balance - t.held)::text AS available
      FROM accounts a
      CROSS JOIN LATERAL (
        SELECT (SELECT coalesce(sum(i.amount), 0.00)
                FROM transactions i
                WHERE i.account_to = a.id AND i.status = 'COMPLETED')
             - (SELECT coalesce(sum(o.amount), 0.00)
                FROM transactions o
                WHERE o.account_from = a.id AND o.status = 'COMPLETED')
               AS balance,
               (SELECT coalesce(sum(h.amount), 0.00)
                FROM transactions h
                WHERE h.account_from = a.id
                  AND h.status = 'HELD'
                  AND NOT EXISTS (SELECT 1
                                  FROM transactions c
                                  WHERE c.parent_id = h.id
                                    AND c.status <> 'HELD'))
               AS held
      ) t
      WHERE a.user_id = ${user.id}
      ORDER BY a.id`;
  }
}
