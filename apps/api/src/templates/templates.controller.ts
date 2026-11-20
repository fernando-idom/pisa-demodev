import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ClientTypeSchema } from '@pisa/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TEMPLATE_CATALOG, getTemplatesForClient } from './template-registry';

@ApiTags('templates')
@ApiBearerAuth()
@Controller('api/v1/templates')
@UseGuards(JwtAuthGuard)
export class TemplatesController {
  @Get()
  @ApiOperation({ summary: 'Listar catálogo de plantillas documentales' })
  @ApiQuery({ name: 'clientType', required: false, enum: ['IMSS', 'BIENESTAR'] })
  list(@Query('clientType') clientType?: string) {
    if (clientType !== undefined) {
      const parsed = ClientTypeSchema.safeParse(clientType);
      if (!parsed.success) {
        throw new BadRequestException('Parámetro clientType inválido. Usa IMSS o BIENESTAR.');
      }
      return getTemplatesForClient(parsed.data);
    }
    return Object.values(TEMPLATE_CATALOG);
  }
}
