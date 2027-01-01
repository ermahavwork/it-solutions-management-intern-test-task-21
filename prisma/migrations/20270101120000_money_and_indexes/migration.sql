-- Money must not be stored as a binary float.
ALTER TABLE "transactions" ALTER COLUMN "amount" SET DATA TYPE DECIMAL(20,2);

-- Users are looked up by name, so the name has to identify exactly one user.
CREATE UNIQUE INDEX "users_name_key" ON "users"("name");

-- CreateIndex
CREATE INDEX "accounts_user_id_idx" ON "accounts"("user_id");

-- CreateIndex
CREATE INDEX "transactions_account_from_status_idx" ON "transactions"("account_from", "status");

-- CreateIndex
CREATE INDEX "transactions_account_to_status_idx" ON "transactions"("account_to", "status");

-- CreateIndex
CREATE INDEX "transactions_parent_id_idx" ON "transactions"("parent_id");

-- The seed inserted explicit ids, so the sequences still start at 1.
SELECT setval(pg_get_serial_sequence('users', 'id'), max("id")) FROM "users";
SELECT setval(pg_get_serial_sequence('accounts', 'id'), max("id")) FROM "accounts";
SELECT setval(pg_get_serial_sequence('transactions', 'id'), max("id")) FROM "transactions";
