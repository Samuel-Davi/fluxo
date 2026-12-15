-- CreateTable
CREATE TABLE "SavingsBox" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "accountId" TEXT,
    "amountCents" INTEGER NOT NULL,
    "updatedOn" DATE NOT NULL,
    "note" TEXT,
    "invoiceId" TEXT,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavingsBox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SavingsBox_invoiceId_key" ON "SavingsBox"("invoiceId");

-- CreateIndex
CREATE INDEX "SavingsBox_userId_archivedAt_idx" ON "SavingsBox"("userId", "archivedAt");

-- AddForeignKey
ALTER TABLE "SavingsBox" ADD CONSTRAINT "SavingsBox_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavingsBox" ADD CONSTRAINT "SavingsBox_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavingsBox" ADD CONSTRAINT "SavingsBox_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Copia os depósitos das faturas em aberto: um cofrinho por fatura, ligado a ela e sem conta.
-- Faturas pagas já tinham o cofrinho zerado, então os depósitos delas não vêm.
-- (A tabela FloatDeposit sai numa migration seguinte; o teste em savings/migration.test.ts roda este trecho.)
-- copy:start
INSERT INTO "SavingsBox" ("id", "userId", "name", "accountId", "amountCents", "updatedOn", "invoiceId")
SELECT
    gen_random_uuid()::text,
    i."userId",
    'Float ' || rtrim(left(c."name", 20)) || ' · vence ' || to_char(i."dueDate", 'DD/MM'),
    NULL,
    SUM(d."amountCents"),
    MAX(d."date"),
    i."id"
FROM "FloatDeposit" d
JOIN "Invoice" i ON i."id" = d."invoiceId"
JOIN "Card" c ON c."id" = i."cardId"
WHERE i."paidAt" IS NULL
GROUP BY i."id", i."userId", c."name", i."dueDate";
-- copy:end
