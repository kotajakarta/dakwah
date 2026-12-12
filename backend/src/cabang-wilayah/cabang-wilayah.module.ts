import { Module } from '@nestjs/common';
import { CabangWilayahController } from './cabang-wilayah.controller';
import { CabangWilayahService } from './cabang-wilayah.service';

@Module({
  controllers: [CabangWilayahController],
  providers: [CabangWilayahService],
  exports: [CabangWilayahService],
})
export class CabangWilayahModule {}
