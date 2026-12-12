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
  AssignCenterRepresentativeSchema,
  UpdateSapCenterSchema,
  UpsertAlternateAddressSchema,
  UpsertLegalRepresentativeSchema,
  UpsertSapCenterSchema,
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

  @Get('centers')
  listCenters() {
    return this.db.listCenters();
  }

  @Post('centers')
  async createCenter(@Body() body: unknown) {
    const parsed = UpsertSapCenterSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos de centro inválidos.');
    }
    try {
      return await this.db.createCenter(parsed.data);
    } catch (err: any) {
      if (err?.message === 'REPRESENTATIVE_NOT_FOUND') {
        throw new BadRequestException('El representante legal seleccionado no existe.');
      }
      if (String(err?.message).includes('UNIQUE') || err?.code === 'P2002') {
        throw new ConflictException(`Ya existe un centro SAP con código ${parsed.data.code.toUpperCase()}.`);
      }
      throw err;
    }
  }

  @Put('centers/:code')
  async updateCenter(@Param('code') code: string, @Body() body: unknown) {
    const parsed = UpdateSapCenterSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Datos de centro inválidos.');
    }
    try {
      const updated = await this.db.updateCenter(code, parsed.data);
      if (!updated) throw new NotFoundException('Centro SAP no encontrado.');
      return updated;
    } catch (err: any) {
      if (err?.message === 'REPRESENTATIVE_NOT_FOUND') {
        throw new BadRequestException('El representante legal seleccionado no existe.');
      }
      throw err;
    }
  }

  @Put('centers/:code/representative')
  async assignCenterRepresentative(@Param('code') code: string, @Body() body: unknown) {
    const parsed = AssignCenterRepresentativeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Datos de asignación de representante inválidos.',
      );
    }
    try {
      const updated = await this.db.assignCenterRepresentative(code, parsed.data.representativeId);
      if (!updated) throw new NotFoundException('Centro SAP no encontrado.');
      return updated;
    } catch (err: any) {
      if (err?.message === 'REPRESENTATIVE_NOT_FOUND') {
        throw new BadRequestException('El representante legal seleccionado no existe.');
      }
      throw err;
    }
  }

  @Delete('centers/:code')
  async deleteCenter(@Param('code') code: string) {
    const deleted = await this.db.deleteCenter(code);
    if (!deleted) throw new NotFoundException('Centro SAP no encontrado.');
    return { deleted: true };
  }

  @Get('representatives')
  listRepresentatives() {
    return this.db.listRepresentatives();
  }

  @Post('representatives')
  createRepresentative(@Body() body: unknown) {
    const parsed = UpsertLegalRepresentativeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Datos de representante inválidos.',
      );
    }
    return this.db.createRepresentative(parsed.data);
  }

  @Put('representatives/:id')
  async updateRepresentative(@Param('id') id: string, @Body() body: unknown) {
    const parsed = UpsertLegalRepresentativeSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Datos de representante inválidos.',
      );
    }
    const updated = await this.db.updateRepresentative(id, parsed.data);
    if (!updated) throw new NotFoundException('Representante legal no encontrado.');
    return updated;
  }

  @Delete('representatives/:id')
  async deleteRepresentative(@Param('id') id: string) {
    const deleted = await this.db.deleteRepresentative(id);
    if (!deleted) throw new NotFoundException('Representante legal no encontrado.');
    return { deleted: true };
  }
}
