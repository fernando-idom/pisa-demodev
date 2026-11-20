import { Controller, Get, Inject } from '@nestjs/common';
import { ALLOWED_PLANT_LABEL, type HealthResponse } from '@pisa/shared';
import { DataStoreService } from '../db/datastore.service';
import { SapService } from '../sap/sap.service';

@Controller('health')
export class HealthController {
  constructor(
    @Inject(DataStoreService) private readonly db: DataStoreService,
    @Inject(SapService) private readonly sapService: SapService,
  ) {}

  @Get()
  getHealth(): HealthResponse {
    return {
      status: 'ok',
      database: this.db.engine,
      sapProvider: this.sapService.providerMode,
      plant: ALLOWED_PLANT_LABEL,
    };
  }
}
