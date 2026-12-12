import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  BatchLookupRequestSchema,
  DeliveryNumberSchema,
  UpdateDeliveryRemissionSchema,
} from '@pisa/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { CorrelatedRequest } from '../common/correlation.middleware';
import { SapService } from './sap.service';

@ApiTags('sap')
@ApiBearerAuth()
@Controller('api/v1/deliveries')
@UseGuards(JwtAuthGuard)
export class DeliveriesController {
  constructor(@Inject(SapService) private readonly sapService: SapService) {}

  private parseDeliveryNumber(raw: string): string {
    const parsed = DeliveryNumberSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Número de entrega inválido.');
    }
    return parsed.data;
  }

  @Get(':deliveryNumber/marbete')
  async getForMarbete(
    @Param('deliveryNumber') deliveryNumber: string,
    @Req() req: CorrelatedRequest,
  ) {
    return this.sapService.getDeliveryForMarbete(
      this.parseDeliveryNumber(deliveryNumber),
      req.correlationId,
    );
  }

  @Get(':deliveryNumber')
  async getOne(@Param('deliveryNumber') deliveryNumber: string, @Req() req: CorrelatedRequest) {
    return this.sapService.getDelivery(
      this.parseDeliveryNumber(deliveryNumber),
      req.correlationId,
    );
  }

  @Put(':deliveryNumber/remission')
  async updateRemission(
    @Param('deliveryNumber') deliveryNumber: string,
    @Body() body: unknown,
    @Req() req: CorrelatedRequest,
  ) {
    const cleanDelivery = this.parseDeliveryNumber(deliveryNumber);
    const parsed = UpdateDeliveryRemissionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Orden de remisión inválida.',
      );
    }
    return this.sapService.setRemission(
      cleanDelivery,
      parsed.data.remissionNumber,
      req.correlationId,
    );
  }

  @Delete(':deliveryNumber/remission')
  async deleteRemission(
    @Param('deliveryNumber') deliveryNumber: string,
    @Req() req: CorrelatedRequest,
  ) {
    return this.sapService.deleteRemission(
      this.parseDeliveryNumber(deliveryNumber),
      req.correlationId,
    );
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
