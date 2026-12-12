-- CreateEnum
CREATE TYPE "DataScope" AS ENUM ('ALL', 'WILAYAH', 'CABANG');

-- CreateEnum
CREATE TYPE "AppModuleKey" AS ENUM ('DASHBOARD', 'WILAYAH_CABANG', 'ANGGOTA', 'KEGIATAN', 'ABSENSI', 'LAPORAN', 'USERS');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "scopeId" TEXT;

-- CreateTable
CREATE TABLE "AccessScope" (
    "id" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "deskripsi" TEXT,
    "dataScope" "DataScope" NOT NULL DEFAULT 'CABANG',
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccessScope_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScopePermission" (
    "id" TEXT NOT NULL,
    "scopeId" TEXT NOT NULL,
    "module" "AppModuleKey" NOT NULL,
    "canView" BOOLEAN NOT NULL DEFAULT false,
    "canCreate" BOOLEAN NOT NULL DEFAULT false,
    "canUpdate" BOOLEAN NOT NULL DEFAULT false,
    "canDelete" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ScopePermission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccessScope_kode_key" ON "AccessScope"("kode");

-- CreateIndex
CREATE INDEX "AccessScope_dataScope_idx" ON "AccessScope"("dataScope");

-- CreateIndex
CREATE INDEX "ScopePermission_scopeId_idx" ON "ScopePermission"("scopeId");

-- CreateIndex
CREATE UNIQUE INDEX "ScopePermission_scopeId_module_key" ON "ScopePermission"("scopeId", "module");

-- CreateIndex
CREATE INDEX "User_scopeId_idx" ON "User"("scopeId");

-- AddForeignKey
ALTER TABLE "ScopePermission" ADD CONSTRAINT "ScopePermission_scopeId_fkey" FOREIGN KEY ("scopeId") REFERENCES "AccessScope"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_scopeId_fkey" FOREIGN KEY ("scopeId") REFERENCES "AccessScope"("id") ON DELETE SET NULL ON UPDATE CASCADE;
