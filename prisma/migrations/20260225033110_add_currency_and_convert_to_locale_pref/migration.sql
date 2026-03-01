-- AlterTable
ALTER TABLE "FinanceSnapshot" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'USD';

-- AlterTable
ALTER TABLE "SideBudgetEntry" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'USD';

-- AlterTable
ALTER TABLE "UserPreferences" ADD COLUMN     "convertToLocaleCurrency" BOOLEAN DEFAULT false;
