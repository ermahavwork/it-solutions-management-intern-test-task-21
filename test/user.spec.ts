import 'dotenv/config';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module.js';

// Runs against the database from DATABASE_URL with all migrations applied;
// expected values are calculated by hand from the seed migration.

let app: INestApplication;

async function queryUser(name: string): Promise<unknown> {
  const response = await fetch(`${await app.getUrl()}/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: `query ($name: String!) {
        user(name: $name) {
          name
          accounts { id currency balance available }
        }
      }`,
      variables: { name },
    }),
  });
  const body = (await response.json()) as {
    data?: { user: unknown };
    errors?: unknown;
  };
  assert.equal(body.errors, undefined);
  return body.data?.user;
}

await test('Query.user', async (t) => {
  app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());

  await t.test(
    'Alice: holds, partial capture, released hold, cent-exact sums',
    async () => {
      assert.deepEqual(await queryUser('Alice'), {
        name: 'Alice',
        accounts: [
          // 300.00 is still held (22); holds 4, 23 and 25 are settled.
          {
            id: 101,
            currency: 'USD',
            balance: '5723.68',
            available: '5423.68',
          },
          // 200.00 is held for a transfer to account 101 (32).
          { id: 102, currency: 'USD', balance: '501.23', available: '301.23' },
          { id: 103, currency: 'EUR', balance: '972.62', available: '972.62' },
          { id: 104, currency: 'GBP', balance: '0.00', available: '0.00' },
        ],
      });
    },
  );

  await t.test('Bob', async () => {
    assert.deepEqual(await queryUser('Bob'), {
      name: 'Bob',
      accounts: [
        { id: 201, currency: 'USD', balance: '620.57', available: '560.57' },
        { id: 202, currency: 'EUR', balance: '309.40', available: '309.40' },
        { id: 203, currency: 'EUR', balance: '150.00', available: '116.67' },
      ],
    });
  });

  await t.test(
    'Charlie: incoming hold and failed transactions change nothing',
    async () => {
      assert.deepEqual(await queryUser('Charlie'), {
        name: 'Charlie',
        accounts: [
          {
            id: 301,
            currency: 'USD',
            balance: '1047.23',
            available: '1047.23',
          },
          { id: 302, currency: 'GBP', balance: '0.00', available: '0.00' },
        ],
      });
    },
  );

  await t.test('name is matched exactly', async () => {
    assert.deepEqual(await queryUser('alice'), {
      name: 'alice',
      accounts: [
        { id: 401, currency: 'USD', balance: '139.99', available: '139.99' },
      ],
    });
    assert.equal(await queryUser('Ali'), null);
  });

  await t.test('unknown user is null', async () => {
    assert.equal(await queryUser('Nobody'), null);
  });
});
