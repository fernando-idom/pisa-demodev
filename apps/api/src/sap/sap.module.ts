import { Module } from '@nestjs/common';
import { RulesModule } from '../rules/rules.module';
import { DeliveriesController } from './deliveries.controller';
import { SapService } from './sap.service';

@Module({
  imports: [RulesModule],
  controllers: [DeliveriesController],
  providers: [SapService],
  exports: [SapService],
})
export class SapModule {}
