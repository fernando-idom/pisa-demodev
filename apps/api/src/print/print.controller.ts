import {
  BadRequestException,
  Body,
  Controller,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  PrintBatchRequestSchema,
  PrintMarbetesRequestSchema,
  PrintSingleRequestSchema,
} from '@pisa/shared';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrintService } from './print.service';

@Controller('api/v1/print')
@UseGuards(JwtAuthGuard)
export class PrintController {
  constructor(@Inject(PrintService) private readonly printService: PrintService) {}

  @Post('single')
  async printSingle(
    @Body() body: unknown,
    @Req() req: { user: { id: string } },
    @Res() res: Response,
  ) {
    const parsed = PrintSingleRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Solicitud de impresión inválida.');
    }

    const result = await this.printService.generateSingle(
      parsed.data.deliveryNumber,
      parsed.data.templateId,
      req.user.id,
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${result.filename}"`);
    res.setHeader('X-Pdf-Sha256', result.sha256);
    res.setHeader('X-Total-Documents', String(result.totalDocuments));
    res.send(result.buffer);
  }

  @Post('batch')
  async printBatch(
    @Body() body: unknown,
    @Req() req: { user: { id: string } },
    @Res() res: Response,
  ) {
    const parsed = PrintBatchRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.issues[0]?.message ?? 'Lista de entregas inválida.');
    }

    const result = await this.printService.generateBatch(parsed.data.deliveryNumbers, req.user.id);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${result.filename}"`);
    res.setHeader('X-Pdf-Sha256', result.sha256);
    res.setHeader('X-Total-Documents', String(result.totalDocuments));
    res.send(result.buffer);
  }

  @Post('marbetes')
  async printMarbetes(
    @Body() body: unknown,
    @Req() req: { user: { id: string } },
    @Res() res: Response,
  ) {
    const parsed = PrintMarbetesRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Solicitud de marbetes inválida.',
      );
    }

    const result = await this.printService.generateMarbetes(parsed.data, req.user.id);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${result.filename}"`);
    res.setHeader('X-Pdf-Sha256', result.sha256);
    res.setHeader('X-Total-Documents', String(result.totalDocuments));
    res.send(result.buffer);
  }
}
