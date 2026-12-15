-- Os depósitos já viraram cofrinhos na migration anterior (20261214200000_savings).

-- DropForeignKey
ALTER TABLE "FloatDeposit" DROP CONSTRAINT "FloatDeposit_invoiceId_fkey";

-- DropTable
DROP TABLE "FloatDeposit";
