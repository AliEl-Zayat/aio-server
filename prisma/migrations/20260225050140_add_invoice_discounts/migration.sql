-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "discountAmount" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "InvoiceLineItem" ADD COLUMN     "discountAmount" DECIMAL(18,2) NOT NULL DEFAULT 0;
