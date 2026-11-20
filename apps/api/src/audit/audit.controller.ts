import { BadRequestException, Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { PrintLogEntry } from '@pisa/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DataStoreService } from '../db/datastore.service';

@ApiTags('audit')
@ApiBearerAuth()
@Controller('api/v1/audit')
@UseGuards(JwtAuthGuard)
export class AuditController {
  constructor(@Inject(DataStoreService) private readonly db: DataStoreService) {}

  @Get()
  @ApiOperation({ summary: 'Consultar bitácora de impresiones generadas' })
  @ApiQuery({ name: 'delivery', required: false, type: String, description: 'Filtrar por número de entrega SAP' })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Límite de registros (1-200)' })
  async listPrintLogs(
    @Query('delivery') delivery?: string,
    @Query('limit') limit?: string,
  ): Promise<PrintLogEntry[]> {
    let parsedLimit: number | undefined;
    if (limit !== undefined && limit.trim() !== '') {
      parsedLimit = Number(limit);
      if (!Number.isFinite(parsedLimit) || parsedLimit <= 0) {
        throw new BadRequestException('El parámetro limit debe ser un número mayor a 0.');
      }
    }

    return this.db.listPrintLogs({
      delivery,
      limit: parsedLimit,
    });
  }
}
