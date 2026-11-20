import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ShiftCodeSchema,
  UpdateShiftRepresentativeSchema,
  UpsertAlternateAddressSchema,
} from '@pisa/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DataStoreService } from '../db/datastore.service';

@Controller('api/v1/maintenance')
@UseGuards(JwtAuthGuard)
export class MaintenanceController {
  constructor(@Inject(DataStoreService) private readonly db: DataStoreService) {}

  @Get('addresses')
  listAddresses() {
    return this.db.listAddresses();
  }

  @Post('addresses')
  async createAddress(@Body() body: unknown) {
    const parsed = UpsertAlternateAddressSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos de dirección inválidos.');
    }
    try {
      return await this.db.createAddress(parsed.data);
    } catch (err: any) {
      if (String(err?.message).includes('UNIQUE') || err?.code === 'P2002') {
        throw new ConflictException(`Ya existe una dirección alterna para el cliente SAP ${parsed.data.sapClientId}.`);
      }
      throw err;
    }
  }

  @Put('addresses/:id')
  async updateAddress(@Param('id') id: string, @Body() body: unknown) {
    const parsed = UpsertAlternateAddressSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos de dirección inválidos.');
    }
    try {
      const updated = await this.db.updateAddress(id, parsed.data);
      if (!updated) throw new NotFoundException('Dirección alterna no encontrada.');
      return updated;
    } catch (err: any) {
      if (String(err?.message).includes('UNIQUE') || err?.code === 'P2002') {
        throw new ConflictException(`Ya existe otra dirección alterna para el cliente SAP ${parsed.data.sapClientId}.`);
      }
      throw err;
    }
  }

  @Delete('addresses/:id')
  async deleteAddress(@Param('id') id: string) {
    const deleted = await this.db.deleteAddress(id);
    if (!deleted) throw new NotFoundException('Dirección alterna no encontrada.');
    return { deleted: true };
  }

  @Get('shifts')
  listShifts() {
    return this.db.listShifts();
  }

  @Put('shifts/:shiftCode')
  async updateShift(@Param('shiftCode') shiftCodeRaw: string, @Body() body: unknown) {
    const codeParsed = ShiftCodeSchema.safeParse(shiftCodeRaw.toUpperCase());
    if (!codeParsed.success) throw new BadRequestException('Turno inválido.');
    const parsed = UpdateShiftRepresentativeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos de representante inválidos.');
    }
    const updated = await this.db.updateShift(codeParsed.data, parsed.data);
    if (!updated) throw new NotFoundException('Turno no encontrado.');
    return updated;
  }

  @Post('shifts/:shiftCode/activate')
  async activateShift(@Param('shiftCode') shiftCodeRaw: string) {
    const codeParsed = ShiftCodeSchema.safeParse(shiftCodeRaw.toUpperCase());
    if (!codeParsed.success) throw new BadRequestException('Turno inválido.');
    const updated = await this.db.activateShift(codeParsed.data);
    if (!updated) throw new NotFoundException('Turno no encontrado.');
    return updated;
  }
}
