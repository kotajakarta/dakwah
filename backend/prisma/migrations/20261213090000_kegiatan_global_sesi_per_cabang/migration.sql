-- AlterEnum
ALTER TYPE "KategoriKegiatan" ADD VALUE 'SEMINAR';

-- DropForeignKey
ALTER TABLE "Kegiatan" DROP CONSTRAINT "Kegiatan_cabangId_fkey";

-- DropForeignKey
ALTER TABLE "SesiKegiatan" DROP CONSTRAINT "SesiKegiatan_kegiatanId_fkey";

-- DropIndex
DROP INDEX "Kegiatan_cabangId_idx";

-- AlterTable
ALTER TABLE "Kegiatan" DROP COLUMN "cabangId";

-- AlterTable
ALTER TABLE "SesiKegiatan" ADD COLUMN     "cabangId" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Kegiatan_nama_key" ON "Kegiatan"("nama");

-- CreateIndex
CREATE INDEX "SesiKegiatan_cabangId_idx" ON "SesiKegiatan"("cabangId");

-- AddForeignKey
ALTER TABLE "SesiKegiatan" ADD CONSTRAINT "SesiKegiatan_kegiatanId_fkey" FOREIGN KEY ("kegiatanId") REFERENCES "Kegiatan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SesiKegiatan" ADD CONSTRAINT "SesiKegiatan_cabangId_fkey" FOREIGN KEY ("cabangId") REFERENCES "CabangRef"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

