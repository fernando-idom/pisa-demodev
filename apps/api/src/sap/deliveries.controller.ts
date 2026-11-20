import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BatchLookupRequestSchema } from '@pisa/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { CorrelatedRequest } from '../common/correlation.middleware';
import { SapService } from './sap.service';

@ApiTags('sap')
@ApiBearerAuth()
@Controller('api/v1/deliveries')
@UseGuards(JwtAuthGuard)
export class DeliveriesController {
  constructor(@Inject(SapService) private readonly sapService: SapService) {}

  @Get(':deliveryNumber')
  async getOne(@Param('deliveryNumber') deliveryNumber: string, @Req() req: CorrelatedRequest) {
    if (!deliveryNumber?.trim()) {
      throw new BadRequestException('Número de entrega requerido.');
    }
    return this.sapService.getDelivery(deliveryNumber, req.correlationId);
  }

  @Post('lookup')
  async lookupBatch(@Body() body: unknown, @Req() req: CorrelatedRequest) {
    const parsed = BatchLookupRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Lista de entregas inválida.');
    }
    return this.sapService.lookupBatch(parsed.data.deliveryNumbers, req.correlationId);
  }
}
