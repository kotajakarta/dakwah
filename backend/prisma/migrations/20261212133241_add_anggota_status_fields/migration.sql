-- CreateEnum
CREATE TYPE "StatusTekamul" AS ENUM ('LULUS_TEKAMUL', 'TIDAK_TEKAMUL');

-- CreateEnum
CREATE TYPE "StatusZikir" AS ENUM ('RABITALI', 'TESBIHLI', 'BELUM_KEDUANYA');

-- CreateEnum
CREATE TYPE "StatusNikah" AS ENUM ('BELUM_MENIKAH', 'SUDAH_MENIKAH');

-- CreateEnum
CREATE TYPE "StatusPasangan" AS ENUM ('HOCA_EFENDI', 'LAINNYA');

-- AlterTable
ALTER TABLE "Anggota" ADD COLUMN     "namaPasangan" TEXT,
ADD COLUMN     "statusNikah" "StatusNikah" NOT NULL DEFAULT 'BELUM_MENIKAH',
ADD COLUMN     "statusPasangan" "StatusPasangan",
ADD COLUMN     "statusTekamul" "StatusTekamul" NOT NULL DEFAULT 'TIDAK_TEKAMUL',
ADD COLUMN     "statusZikir" "StatusZikir" NOT NULL DEFAULT 'BELUM_KEDUANYA';
