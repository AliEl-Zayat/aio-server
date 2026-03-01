-- CreateTable
CREATE TABLE "SecretAccount" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "service" TEXT,
    "loginUrl" TEXT,
    "username" TEXT NOT NULL,
    "encryptedPassword" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "organizationId" INTEGER,
    "projectId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SecretAccount_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "SecretAccount" ADD CONSTRAINT "SecretAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecretAccount" ADD CONSTRAINT "SecretAccount_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecretAccount" ADD CONSTRAINT "SecretAccount_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
