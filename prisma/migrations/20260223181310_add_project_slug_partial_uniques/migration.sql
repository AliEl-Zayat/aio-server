-- Partial unique indexes: personal projects (userId + slug when organizationId IS NULL),
-- org projects (organizationId + slug when organizationId IS NOT NULL).
-- Prisma does not support partial indexes in schema, so we add them via raw SQL.
CREATE UNIQUE INDEX "Project_personal_slug_key" ON "Project"("userId", "slug") WHERE "organizationId" IS NULL;
CREATE UNIQUE INDEX "Project_org_slug_key" ON "Project"("organizationId", "slug") WHERE "organizationId" IS NOT NULL;