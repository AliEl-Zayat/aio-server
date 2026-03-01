-- CreateEnum
CREATE TYPE "KnowledgeTaskStatus" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');

-- AlterTable
ALTER TABLE "KnowledgeTask" ADD COLUMN     "order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "status" "KnowledgeTaskStatus" NOT NULL DEFAULT 'TODO';
