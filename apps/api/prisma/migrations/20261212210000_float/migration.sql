-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "yieldCents" INTEGER;

-- CreateTable
CREATE TABLE "FloatDeposit" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FloatDeposit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FloatDeposit_invoiceId_idx" ON "FloatDeposit"("invoiceId");

-- AddForeignKey
ALTER TABLE "FloatDeposit" ADD CONSTRAINT "FloatDeposit_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

