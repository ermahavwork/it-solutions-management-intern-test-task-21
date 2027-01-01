Wallet
======

GraphQL API (NestJS, Prisma, PostgreSQL) that returns a user with the
balances of their accounts. Two application replicas run behind nginx.

## Getting started

```sh
make up     # docker compose up (database, migrations, 2 app replicas, nginx)
make test   # run the tests in a one-off app container
make down   # stop and remove the containers, the database volume is kept
```

Or:

```sh
docker compose up --build
```

The API is served at <http://127.0.0.1:3000/graphql> (set `WALLET_PORT` to
change the port); opening it in a browser shows Apollo Sandbox.

- Use `make up background=yes` to run in the background. Add `log=yes` to
  follow all logs.
- Both replicas reload changes in `src/`. Run `make logs` to follow them.
- See `prisma/schema.prisma` for the models and `prisma/migrations/` for the
  schema and the data.

Without Docker (Node.js 24 and a PostgreSQL database are required):

```sh
cp .env.example .env        # point DATABASE_URL to the database
npm ci
npx prisma migrate deploy
npm test
npm run start
```

## Query

```sh
curl -s http://127.0.0.1:3000/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"{ user(name: \"Alice\") { name accounts { id currency balance available } } }"}'
```

```graphql
type Query {
  user(name: String!): User
}

type User {
  id: Int!
  name: String!
  accounts: [Account!]!
}

type Account {
  id: Int!
  currency: String!
  balance: String!
  available: String!
}
```

- `user` is `null` when there is no user with exactly this name. The match is
  case-sensitive: `Alice`, `alice` and `Alice Jr` are three different users.
- `balance` and `available` are decimal strings with two fraction digits.
  They are not `Float`, because a JSON number gives no guarantee about how the
  client parses money.

## How the balance is calculated

The data model has no description, so these are the rules I derived from the
schema and the seed data:

| Transaction                                   | Effect                                           |
|-----------------------------------------------|--------------------------------------------------|
| `COMPLETED`                                   | moves `amount` from `account_from` to `account_to`; a missing side is a deposit or a withdrawal |
| `HELD`                                        | reserves `amount` on `account_from`; nothing is moved yet |
| `COMPLETED` with a `HELD` parent              | captures the hold, possibly for a smaller amount; the rest is released |
| `FAILED` with a `HELD` parent                 | releases the hold                                |
| `COMPLETED` with a `COMPLETED` parent         | a refund or a repeated charge; an ordinary transfer |
| `FAILED`                                      | no effect                                        |

- `balance` = completed incoming − completed outgoing.
- `available` = `balance` − outgoing holds that have no `COMPLETED` or
  `FAILED` child yet.
- A hold is not credited to the receiving account until it is captured, so an
  incoming hold changes neither number.

Examples from the seed: hold 23 (80.00) was captured by 24 for 64.50, so only
64.50 left account 101 and nothing stays reserved; hold 25 was released by the
failed 26; hold 22 (300.00) is still open and is the difference between
`balance` and `available` of account 101.

## Implementation notes

- `src/user/user.resolver.ts` is the whole feature: `Query.user` finds the
  user by the unique name, `User.accounts` calculates all accounts of the user
  in a single SQL statement. One statement sees one snapshot of the data, so
  `balance` and `available` are always consistent with each other even while
  other replicas write transactions, and there is no query per account.
- The sums are calculated by PostgreSQL in `numeric`, never in JavaScript
  numbers.
- The application keeps no state (no in-memory cache or locks), so any number
  of replicas can serve the query, and nginx may send each request to any of
  them.

Changes to the template (`prisma/migrations/20270101120000_money_and_indexes`):

- `transactions.amount` was `DOUBLE PRECISION`; it is `DECIMAL(20,2)` now.
  With floats the sum of the seed deposits 0.10 + 0.20 + 0.30 is already not
  0.60.
- `users.name` is unique: the API looks a user up by name, so a name has to
  identify one user.
- Indexes on `accounts(user_id)`, `transactions(account_from, status)`,
  `transactions(account_to, status)` and `transactions(parent_id)`; without
  them every balance request scans the whole `transactions` table.
- The seed inserts explicit ids and left the sequences at 1, so the first
  regular insert would fail with a duplicate key. The sequences are moved
  past the seeded ids.
- README said that `make down` removes the volumes; it does not.

## Tests

`test/user.spec.ts` starts the application and sends GraphQL requests over
HTTP to the database from `DATABASE_URL`. The expected values are calculated
by hand from the seed migration, so the database must have the migrations
applied and no other data.

## Results

### Alice

```json
{
  "data": {
    "user": {
      "name": "Alice",
      "accounts": [
        {
          "id": 101,
          "currency": "USD",
          "balance": "5723.68",
          "available": "5423.68"
        },
        {
          "id": 102,
          "currency": "USD",
          "balance": "501.23",
          "available": "301.23"
        },
        {
          "id": 103,
          "currency": "EUR",
          "balance": "972.62",
          "available": "972.62"
        },
        {
          "id": 104,
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00"
        }
      ]
    }
  }
}
```

### Bob

```json
{
  "data": {
    "user": {
      "name": "Bob",
      "accounts": [
        {
          "id": 201,
          "currency": "USD",
          "balance": "620.57",
          "available": "560.57"
        },
        {
          "id": 202,
          "currency": "EUR",
          "balance": "309.40",
          "available": "309.40"
        },
        {
          "id": 203,
          "currency": "EUR",
          "balance": "150.00",
          "available": "116.67"
        }
      ]
    }
  }
}
```

### Charlie

```json
{
  "data": {
    "user": {
      "name": "Charlie",
      "accounts": [
        {
          "id": 301,
          "currency": "USD",
          "balance": "1047.23",
          "available": "1047.23"
        },
        {
          "id": 302,
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00"
        }
      ]
    }
  }
}
```
