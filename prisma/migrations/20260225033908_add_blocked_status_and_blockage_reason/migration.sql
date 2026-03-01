-- AlterEnum
ALTER TYPE "KnowledgeTaskStatus" ADD VALUE 'BLOCKED';

-- AlterTable
ALTER TABLE "KnowledgeTask" ADD COLUMN     "blockageReason" TEXT;
