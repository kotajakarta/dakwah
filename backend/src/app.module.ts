import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { resolve } from 'path';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { AuthModule } from './auth/auth.module';
import { ScopesModule } from './scopes/scopes.module';
import { UsersModule } from './users/users.module';
import { CabangWilayahModule } from './cabang-wilayah/cabang-wilayah.module';
import { AnggotaModule } from './anggota/anggota.module';
import { KegiatanModule } from './kegiatan/kegiatan.module';
import { AbsensiModule } from './absensi/absensi.module';
import { LaporanModule } from './laporan/laporan.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        resolve(process.cwd(), '.env'),
        resolve(process.cwd(), '..', '.env'),
      ],
    }),
    PrismaModule,
    StorageModule,
    AuthModule,
    ScopesModule,
    UsersModule,
    CabangWilayahModule,
    AnggotaModule,
    KegiatanModule,
    AbsensiModule,
    LaporanModule,
  ],
})
export class AppModule {}
