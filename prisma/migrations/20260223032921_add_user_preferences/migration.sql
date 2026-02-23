-- CreateEnum
CREATE TYPE "ThemeMode" AS ENUM ('LIGHT', 'DARK', 'SYSTEM');

-- CreateEnum
CREATE TYPE "PageLayout" AS ENUM ('CENTERED', 'FULL_WIDTH');

-- CreateEnum
CREATE TYPE "NavbarBehavior" AS ENUM ('STICKY', 'SCROLL');

-- CreateEnum
CREATE TYPE "SidebarStyle" AS ENUM ('INSET', 'SIDEBAR', 'FLOATING');

-- CreateEnum
CREATE TYPE "SidebarCollapseMode" AS ENUM ('ICON', 'OFF_CANVAS');

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateTable
CREATE TABLE "UserPreferences" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "themePreset" TEXT,
    "fontFamily" TEXT,
    "themeMode" "ThemeMode" DEFAULT 'SYSTEM',
    "pageLayout" "PageLayout" DEFAULT 'CENTERED',
    "navbarBehavior" "NavbarBehavior" DEFAULT 'STICKY',
    "sidebarStyle" "SidebarStyle" DEFAULT 'INSET',
    "sidebarCollapseMode" "SidebarCollapseMode" DEFAULT 'ICON',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPreferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserPreferences_userId_key" ON "UserPreferences"("userId");

-- AddForeignKey
ALTER TABLE "UserPreferences" ADD CONSTRAINT "UserPreferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
