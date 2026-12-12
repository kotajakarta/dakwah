-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SUPER_ADMIN', 'ADMIN_WILAYAH', 'ADMIN_CABANG', 'PETUGAS_ABSENSI');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('IKHWAN', 'AKHWAT');

-- CreateEnum
CREATE TYPE "KategoriKegiatan" AS ENUM ('PEMBACAAN_ZIKIR', 'KAJIAN_RUTIN', 'DAUROH', 'BAKTI_SOSIAL', 'LAINNYA');

-- CreateEnum
CREATE TYPE "StatusAbsensi" AS ENUM ('HADIR', 'IZIN', 'SAKIT', 'ALPHA');

-- CreateTable
CREATE TABLE "WilayahRef" (
    "id" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WilayahRef_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CabangRef" (
    "id" TEXT NOT NULL,
    "wilayahId" TEXT,
    "nama" TEXT NOT NULL,
    "namaResmi" TEXT,
    "namaGlodemy" TEXT,
    "alamatProvName" TEXT,
    "alamatKabName" TEXT,
    "alamatKecName" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CabangRef_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'PETUGAS_ABSENSI',
    "wilayahId" TEXT,
    "cabangId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Anggota" (
    "id" TEXT NOT NULL,
    "cabangId" TEXT NOT NULL,
    "nomorInduk" TEXT,
    "namaLengkap" TEXT NOT NULL,
    "gender" "Gender" NOT NULL,
    "noHp" TEXT,
    "alamat" TEXT,
    "tanggalLahir" TIMESTAMP(3),
    "fotoKey" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Anggota_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Kegiatan" (
    "id" TEXT NOT NULL,
    "cabangId" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "kategori" "KategoriKegiatan" NOT NULL,
    "deskripsi" TEXT,
    "targetGender" "Gender",
    "isRutin" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Kegiatan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SesiKegiatan" (
    "id" TEXT NOT NULL,
    "kegiatanId" TEXT NOT NULL,
    "tanggal" TIMESTAMP(3) NOT NULL,
    "lokasi" TEXT,
    "pemimpinMateri" TEXT,
    "catatan" TEXT,
    "dokumentasiKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SesiKegiatan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Absensi" (
    "id" TEXT NOT NULL,
    "sesiKegiatanId" TEXT NOT NULL,
    "anggotaId" TEXT NOT NULL,
    "status" "StatusAbsensi" NOT NULL,
    "waktuCheckIn" TIMESTAMP(3),
    "keterangan" TEXT,
    "dicatatOlehId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Absensi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WilayahRef_nama_idx" ON "WilayahRef"("nama");

-- CreateIndex
CREATE INDEX "CabangRef_wilayahId_idx" ON "CabangRef"("wilayahId");

-- CreateIndex
CREATE INDEX "CabangRef_nama_idx" ON "CabangRef"("nama");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE INDEX "User_wilayahId_idx" ON "User"("wilayahId");

-- CreateIndex
CREATE INDEX "User_cabangId_idx" ON "User"("cabangId");

-- CreateIndex
CREATE UNIQUE INDEX "Anggota_nomorInduk_key" ON "Anggota"("nomorInduk");

-- CreateIndex
CREATE INDEX "Anggota_cabangId_idx" ON "Anggota"("cabangId");

-- CreateIndex
CREATE INDEX "Anggota_gender_idx" ON "Anggota"("gender");

-- CreateIndex
CREATE INDEX "Anggota_namaLengkap_idx" ON "Anggota"("namaLengkap");

-- CreateIndex
CREATE INDEX "Kegiatan_cabangId_idx" ON "Kegiatan"("cabangId");

-- CreateIndex
CREATE INDEX "Kegiatan_kategori_idx" ON "Kegiatan"("kategori");

-- CreateIndex
CREATE INDEX "SesiKegiatan_kegiatanId_idx" ON "SesiKegiatan"("kegiatanId");

-- CreateIndex
CREATE INDEX "SesiKegiatan_tanggal_idx" ON "SesiKegiatan"("tanggal");

-- CreateIndex
CREATE INDEX "Absensi_anggotaId_idx" ON "Absensi"("anggotaId");

-- CreateIndex
CREATE INDEX "Absensi_status_idx" ON "Absensi"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Absensi_sesiKegiatanId_anggotaId_key" ON "Absensi"("sesiKegiatanId", "anggotaId");

-- AddForeignKey
ALTER TABLE "CabangRef" ADD CONSTRAINT "CabangRef_wilayahId_fkey" FOREIGN KEY ("wilayahId") REFERENCES "WilayahRef"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_wilayahId_fkey" FOREIGN KEY ("wilayahId") REFERENCES "WilayahRef"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_cabangId_fkey" FOREIGN KEY ("cabangId") REFERENCES "CabangRef"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Anggota" ADD CONSTRAINT "Anggota_cabangId_fkey" FOREIGN KEY ("cabangId") REFERENCES "CabangRef"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Kegiatan" ADD CONSTRAINT "Kegiatan_cabangId_fkey" FOREIGN KEY ("cabangId") REFERENCES "CabangRef"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SesiKegiatan" ADD CONSTRAINT "SesiKegiatan_kegiatanId_fkey" FOREIGN KEY ("kegiatanId") REFERENCES "Kegiatan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Absensi" ADD CONSTRAINT "Absensi_sesiKegiatanId_fkey" FOREIGN KEY ("sesiKegiatanId") REFERENCES "SesiKegiatan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Absensi" ADD CONSTRAINT "Absensi_anggotaId_fkey" FOREIGN KEY ("anggotaId") REFERENCES "Anggota"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Absensi" ADD CONSTRAINT "Absensi_dicatatOlehId_fkey" FOREIGN KEY ("dicatatOlehId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
