import { BadRequestException, Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ClientTypeSchema } from '@pisa/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RulesService } from './rules.service';

@ApiTags('rules')
@ApiBearerAuth()
@Controller('api/v1/rules')
@UseGuards(JwtAuthGuard)
export class RulesController {
  constructor(@Inject(RulesService) private readonly rulesService: RulesService) {}

  @Get('resolve')
  @ApiOperation({ summary: 'Resolver planta autorizada y documentos aplicables por cliente' })
  @ApiQuery({ name: 'clientType', required: true, enum: ['IMSS', 'BIENESTAR'] })
  resolve(@Query('clientType') clientType?: string) {
    const parsed = ClientTypeSchema.safeParse(clientType);
    if (!parsed.success) {
      throw new BadRequestException('Parámetro clientType inválido. Usa IMSS o BIENESTAR.');
    }
    return this.rulesService.resolveForClient(parsed.data);
  }
}
