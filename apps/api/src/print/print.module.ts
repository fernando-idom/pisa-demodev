import { Module } from '@nestjs/common';
import { SapModule } from '../sap/sap.module';
import { PrintController } from './print.controller';
import { PrintService } from './print.service';

@Module({
  imports: [SapModule],
  controllers: [PrintController],
  providers: [PrintService],
  exports: [PrintService],
})
export class PrintModule {}
