-- AlterTable
ALTER TABLE "KnowledgeTask" ADD COLUMN     "organizationId" INTEGER,
ADD COLUMN     "projectId" INTEGER;

-- AddForeignKey
ALTER TABLE "KnowledgeTask" ADD CONSTRAINT "KnowledgeTask_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KnowledgeTask" ADD CONSTRAINT "KnowledgeTask_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
