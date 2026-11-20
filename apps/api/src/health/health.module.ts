import { Module } from '@nestjs/common';
import { SapModule } from '../sap/sap.module';
import { HealthController } from './health.controller';

@Module({
  imports: [SapModule],
  controllers: [HealthController],
})
export class HealthModule {}
