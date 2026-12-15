-- CreateEnum
CREATE TYPE "SettlementDestination" AS ENUM ('FLOAT', 'ADVANCE', 'NONE');

-- AlterTable
ALTER TABLE "Settlement" ADD COLUMN     "destination" "SettlementDestination" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "floatPartId" TEXT;

-- CreateTable
CREATE TABLE "SavingsPart" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "boxId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "note" TEXT,
    "invoiceId" TEXT,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavingsPart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceAdvance" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "paidOn" DATE NOT NULL,
    "settlementId" TEXT,
    "fromPartId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceAdvance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SavingsPart_invoiceId_key" ON "SavingsPart"("invoiceId");

-- CreateIndex
CREATE INDEX "SavingsPart_boxId_idx" ON "SavingsPart"("boxId");

-- CreateIndex
CREATE INDEX "SavingsPart_userId_archivedAt_idx" ON "SavingsPart"("userId", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceAdvance_settlementId_key" ON "InvoiceAdvance"("settlementId");

-- CreateIndex
CREATE INDEX "InvoiceAdvance_invoiceId_idx" ON "InvoiceAdvance"("invoiceId");

-- AddForeignKey
ALTER TABLE "SavingsPart" ADD CONSTRAINT "SavingsPart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavingsPart" ADD CONSTRAINT "SavingsPart_boxId_fkey" FOREIGN KEY ("boxId") REFERENCES "SavingsBox"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavingsPart" ADD CONSTRAINT "SavingsPart_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_floatPartId_fkey" FOREIGN KEY ("floatPartId") REFERENCES "SavingsPart"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceAdvance" ADD CONSTRAINT "InvoiceAdvance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceAdvance" ADD CONSTRAINT "InvoiceAdvance_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceAdvance" ADD CONSTRAINT "InvoiceAdvance_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceAdvance" ADD CONSTRAINT "InvoiceAdvance_fromPartId_fkey" FOREIGN KEY ("fromPartId") REFERENCES "SavingsPart"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Converte os cofrinhos em caixinhas com partes, sem mudar o "no cofrinho" das faturas não pagas.
-- O teste em savings/migration.test.ts recria a coluna SavingsBox.invoiceId e roda este trecho.
-- copy:start

-- 1. Uma caixinha por (usuário, conta, ativo/arquivado): saldo = soma, data = a mais recente.
CREATE TEMP TABLE "_caixinha" AS
SELECT
    gen_random_uuid()::text AS "id",
    "userId",
    "accountId",
    ("archivedAt" IS NOT NULL) AS "archived",
    SUM("amountCents")::int AS "amountCents",
    MAX("updatedOn") AS "updatedOn",
    MAX("archivedAt") AS "archivedAt"
FROM "SavingsBox"
GROUP BY "userId", "accountId", ("archivedAt" IS NOT NULL);

INSERT INTO "SavingsBox" ("id", "userId", "name", "accountId", "amountCents", "updatedOn", "archivedAt")
SELECT
    "id",
    "userId",
    CASE WHEN "accountId" IS NULL THEN 'Sem conta' ELSE 'Caixinha' END,
    "accountId",
    "amountCents",
    "updatedOn",
    "archivedAt"
FROM "_caixinha";

-- 2. Cada cofrinho antigo vira uma parte da sua caixinha, com o mesmo nome, valor, observação e fatura.
INSERT INTO "SavingsPart" ("id", "userId", "boxId", "name", "amountCents", "note", "invoiceId", "archivedAt", "createdAt")
SELECT
    gen_random_uuid()::text,
    b."userId",
    c."id",
    b."name",
    b."amountCents",
    b."note",
    b."invoiceId",
    b."archivedAt",
    b."createdAt"
FROM "SavingsBox" b
JOIN "_caixinha" c
    ON c."userId" = b."userId"
    AND c."accountId" IS NOT DISTINCT FROM b."accountId"
    AND c."archived" = (b."archivedAt" IS NOT NULL)
WHERE b."id" NOT IN (SELECT "id" FROM "_caixinha");

DELETE FROM "SavingsBox" WHERE "id" NOT IN (SELECT "id" FROM "_caixinha");

DROP TABLE "_caixinha";

-- 3. Quitações (de todos, "Eu" também) em faturas não pagas, de gastos não removidos: antes,
-- todas contavam no "no cofrinho".
-- Aberta = o fechamento ainda não chegou no fuso do usuário.
CREATE TEMP TABLE "_quitacao" AS
SELECT
    s."id",
    s."amountCents",
    s."paidOn",
    i."id" AS "invoiceId",
    i."userId",
    i."closingDate" > (now() AT TIME ZONE u."timezone")::date AS "open"
FROM "Settlement" s
JOIN "Share" sh ON sh."id" = s."shareId"
JOIN "Installment" ins ON ins."id" = sh."installmentId"
JOIN "Transaction" t ON t."id" = ins."transactionId"
JOIN "Invoice" i ON i."id" = ins."invoiceId"
JOIN "User" u ON u."id" = i."userId"
WHERE i."paidAt" IS NULL AND t."deletedAt" IS NULL;

UPDATE "Settlement" s
SET "destination" = (CASE WHEN q."open" THEN 'FLOAT' ELSE 'ADVANCE' END)::"SettlementDestination"
FROM "_quitacao" q
WHERE q."id" = s."id";

-- Fatura fechada: o dinheiro já foi pago ao banco. Um adiantamento por quitação.
INSERT INTO "InvoiceAdvance" ("id", "userId", "invoiceId", "amountCents", "paidOn", "settlementId")
SELECT gen_random_uuid()::text, "userId", "invoiceId", "amountCents", "paidOn", "id"
FROM "_quitacao"
WHERE NOT "open";

-- Fatura aberta: o dinheiro está na caixinha e soma na parte de float (o saldo não muda).
-- Uma parte arquivada não contava no cofrinho: ela solta a fatura e uma parte nova é criada.
UPDATE "SavingsPart"
SET "invoiceId" = NULL
WHERE "archivedAt" IS NOT NULL
    AND "invoiceId" IN (SELECT "invoiceId" FROM "_quitacao" WHERE "open");

UPDATE "SavingsPart" sp
SET "amountCents" = sp."amountCents" + q."totalCents"
FROM (
    SELECT "invoiceId", SUM("amountCents")::int AS "totalCents"
    FROM "_quitacao"
    WHERE "open"
    GROUP BY "invoiceId"
) q
WHERE sp."invoiceId" = q."invoiceId";

-- Sem parte de float e sem caixinha ativa: uma caixinha "Sem conta" com saldo 0.
INSERT INTO "SavingsBox" ("id", "userId", "name", "amountCents", "updatedOn")
SELECT gen_random_uuid()::text, u."id", 'Sem conta', 0, (now() AT TIME ZONE u."timezone")::date
FROM "User" u
WHERE EXISTS (
        SELECT 1 FROM "_quitacao" q
        WHERE q."userId" = u."id" AND q."open"
            AND NOT EXISTS (SELECT 1 FROM "SavingsPart" sp WHERE sp."invoiceId" = q."invoiceId")
    )
    AND NOT EXISTS (
        SELECT 1 FROM "SavingsBox" b WHERE b."userId" = u."id" AND b."archivedAt" IS NULL
    );

-- A parte nova vai para a única caixinha ativa; com várias, a de atualização mais recente.
INSERT INTO "SavingsPart" ("id", "userId", "boxId", "name", "amountCents", "invoiceId")
SELECT
    gen_random_uuid()::text,
    q."userId",
    (
        SELECT b."id" FROM "SavingsBox" b
        WHERE b."userId" = q."userId" AND b."archivedAt" IS NULL
        ORDER BY b."updatedOn" DESC, b."createdAt" DESC, b."id"
        LIMIT 1
    ),
    'Float ' || rtrim(left(c."name", 20)) || ' · vence ' || to_char(i."dueDate", 'DD/MM'),
    SUM(q."amountCents")::int,
    q."invoiceId"
FROM "_quitacao" q
JOIN "Invoice" i ON i."id" = q."invoiceId"
JOIN "Card" c ON c."id" = i."cardId"
WHERE q."open"
    AND NOT EXISTS (SELECT 1 FROM "SavingsPart" sp WHERE sp."invoiceId" = q."invoiceId")
GROUP BY q."userId", q."invoiceId", c."name", i."dueDate";

-- Cada quitação guardada no float sabe a parte onde o dinheiro entrou.
UPDATE "Settlement" s
SET "floatPartId" = sp."id"
FROM "_quitacao" q
JOIN "SavingsPart" sp ON sp."invoiceId" = q."invoiceId"
WHERE q."open" AND s."id" = q."id";

DROP TABLE "_quitacao";

-- 4. O histórico: as ações dos cofrinhos antigos apontam para registros que já não existem e
-- deixam de poder ser desfeitas. O pagamento de fatura esquece o cofrinho do float, mas continua
-- podendo ser desfeito (volta a fatura e as quitações).
UPDATE "AuditLog"
SET "undoneAt" = now()
WHERE "entityType" = 'SavingsBox' AND "undoneAt" IS NULL
    AND "action" IN ('create', 'update', 'delete');

UPDATE "AuditLog"
SET "payload" = "payload" - 'savingsBox'
WHERE "entityType" = 'Invoice' AND jsonb_typeof("payload") = 'object' AND "payload" ? 'savingsBox';
-- copy:end

-- DropForeignKey
ALTER TABLE "SavingsBox" DROP CONSTRAINT "SavingsBox_invoiceId_fkey";

-- DropIndex
DROP INDEX "SavingsBox_invoiceId_key";

-- AlterTable
ALTER TABLE "SavingsBox" DROP COLUMN "invoiceId";
