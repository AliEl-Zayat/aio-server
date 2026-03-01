-- CreateEnum
CREATE TYPE "InvoiceDirection" AS ENUM ('OUTGOING', 'INCOMING');

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "direction" "InvoiceDirection" NOT NULL DEFAULT 'OUTGOING';
