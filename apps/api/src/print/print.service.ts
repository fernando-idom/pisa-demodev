import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { generate } from '@pdfme/generator';
import { merge } from '@pdfme/manipulator';
import { line, rectangle, table, text } from '@pdfme/schemas';
import {
  isBienestarOplDestination,
  isFormatAllowedForClient,
  isOpdCuliacan,
  supportsRestoBadge,
  type DocumentTemplateId,
  type NormalizedDelivery,
  type PrintMarbetesRequest,
} from '@pisa/shared';
import { DataStoreService } from '../db/datastore.service';
import { SapService } from '../sap/sap.service';
import {
  TEMPLATE_CATALOG,
  buildPdfmeInput,
  buildPdfmeTemplate,
} from '../templates/template-registry';
import { generateMarbetesPdf } from './marbete-pdf';

const PDFME_PLUGINS = { text, table, line, rectangle };

function safeFilenamePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '') || 'entrega';
}

export interface GeneratedPdfResult {
  buffer: Buffer;
  filename: string;
  sha256: string;
  totalDocuments: number;
}

@Injectable()
export class PrintService {
  constructor(
    @Inject(SapService) private readonly sapService: SapService,
    @Inject(DataStoreService) private readonly db: DataStoreService,
  ) {}

  private assertPrintable(delivery: NormalizedDelivery): void {
    if (delivery.clientType === 'BIENESTAR' && !delivery.remissionNumber?.trim()) {
      throw new BadRequestException(
        `Captura la orden de remisión de la entrega ${delivery.deliveryNumber} antes de imprimir.`,
      );
    }
  }

  private async renderTemplate(
    delivery: NormalizedDelivery,
    templateId: DocumentTemplateId,
  ): Promise<Uint8Array> {
    const representative = await this.db.getRepresentativeForCenter(delivery.plantCode);
    if (!representative) {
      throw new BadRequestException(
        `El centro ${delivery.plantCode} no tiene representante legal asignado. Configúralo en Tablas de mantenimiento.`,
      );
    }
    const template = buildPdfmeTemplate(templateId);
    const input = buildPdfmeInput(templateId, delivery, representative);
    return generate({
      template,
      inputs: [input],
      plugins: PDFME_PLUGINS,
    });
  }

  async generateSingle(
    deliveryNumber: string,
    templateId: DocumentTemplateId,
    userId: string,
  ): Promise<GeneratedPdfResult> {
    const delivery = await this.sapService.getDelivery(deliveryNumber);
    this.assertPrintable(delivery);
    const allowed = delivery.availableDocuments.some((d) => d.id === templateId);
    if (!allowed) {
      throw new BadRequestException(
        `La plantilla "${TEMPLATE_CATALOG[templateId]?.name ?? templateId}" no aplica para el cliente ${delivery.clientType}.`,
      );
    }

    const pdfBytes = await this.renderTemplate(delivery, templateId);
    const buffer = Buffer.from(pdfBytes);
    const sha256 = createHash('sha256').update(buffer).digest('hex');

    await this.db.appendPrintLog({
      userId,
      deliveryNumbers: [delivery.deliveryNumber],
      clientTypes: [delivery.clientType],
      templatesUsed: [templateId],
      pdfSha256: sha256,
      status: 'GENERATED',
    });

    return {
      buffer,
      filename: `${safeFilenamePart(delivery.deliveryNumber)}_${templateId}.pdf`,
      sha256,
      totalDocuments: 1,
    };
  }

  /**
   * Genera un unico PDF consolidado respetando el orden requerido por PiSA:
   * todos los documentos de la entrega 1 -> todos los documentos de la entrega 2 -> ...
   * shortcut: generacion sincrona en la peticion HTTP; migrar a pg-boss si los lotes superan ~30 entregas.
   */
  async generateBatch(deliveryNumbers: string[], userId: string): Promise<GeneratedPdfResult> {
    const orderedUnique = Array.from(new Set(deliveryNumbers.map((n) => n.trim()).filter(Boolean)));
    if (orderedUnique.length === 0) {
      throw new BadRequestException('Selecciona al menos una entrega para imprimir.');
    }

    const pdfParts: Uint8Array[] = [];
    const clientTypes: string[] = [];
    const templatesUsed: string[] = [];

    for (const deliveryNum of orderedUnique) {
      const delivery = await this.sapService.getDelivery(deliveryNum);
      this.assertPrintable(delivery);
      clientTypes.push(delivery.clientType);

      for (const doc of delivery.availableDocuments) {
        const part = await this.renderTemplate(delivery, doc.id);
        pdfParts.push(part);
        templatesUsed.push(`${delivery.deliveryNumber}:${doc.id}`);
      }
    }

    const mergedBytes = pdfParts.length === 1 ? pdfParts[0] : await merge(pdfParts);
    const buffer = Buffer.from(mergedBytes);
    const sha256 = createHash('sha256').update(buffer).digest('hex');

    await this.db.appendPrintLog({
      userId,
      deliveryNumbers: orderedUnique,
      clientTypes: Array.from(new Set(clientTypes)),
      templatesUsed,
      pdfSha256: sha256,
      status: 'GENERATED',
    });

    const filename =
      orderedUnique.length === 1
        ? `entrega_${safeFilenamePart(orderedUnique[0])}.pdf`
        : `lote_${orderedUnique.length}_entregas_pisa_texcoco.pdf`;

    return {
      buffer,
      filename,
      sha256,
      totalDocuments: pdfParts.length,
    };
  }

  /**
   * Genera PDF de 4×6 pulgadas (1 marbete por página) con la cantidad manual de copias por partida/lote.
   * shortcut: límite de 200 copias por partida en memoria síncrona; migrar a cola si supera ~500 etiquetas por solicitud.
   */
  async generateMarbetes(
    request: PrintMarbetesRequest,
    userId: string,
  ): Promise<GeneratedPdfResult> {
    const delivery = await this.sapService.getDeliveryForMarbete(request.deliveryNumber);
    if (!isFormatAllowedForClient(delivery.clientType, request.format)) {
      throw new BadRequestException(
        `El formato "${request.format}" no aplica para el cliente ${delivery.clientType}.`,
      );
    }
    if (
      request.format === 'opd_colectiva' &&
      isOpdCuliacan(delivery.destinationName, delivery.effectiveAddress)
    ) {
      throw new BadRequestException('OPD Culiacán no lleva etiqueta colectiva.');
    }

    const effectiveVariant =
      request.format === 'imss_bienestar' && !request.variant
        ? isBienestarOplDestination(
            delivery.destinationName,
            delivery.effectiveAddress,
            delivery.sapClientId,
          )
          ? 'OPL'
          : 'DIRECTO'
        : request.variant;

    if (
      request.items.some((it) => it.isResto) &&
      !supportsRestoBadge(request.format, effectiveVariant)
    ) {
      throw new BadRequestException(
        'La leyenda RESTO solo aplica en marbetes IMSS-Bienestar Directo.',
      );
    }

    const validLines = new Set(delivery.items.map((it) => it.lineNumber));
    const missingLine = request.items.find((it) => !validLines.has(it.lineNumber));
    if (missingLine) {
      throw new BadRequestException(
        `La partida ${missingLine.lineNumber} no pertenece a la entrega ${delivery.deliveryNumber}.`,
      );
    }

    const totalRequested = request.items.reduce((acc, it) => acc + it.copies, 0);
    if (totalRequested > 500) {
      throw new BadRequestException('Máximo 500 marbetes por generación de PDF.');
    }

    const { pdfBytes, totalLabels } = await generateMarbetesPdf(delivery, {
      ...request,
      variant: effectiveVariant,
    });
    const buffer = Buffer.from(pdfBytes);
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    const templateTag = effectiveVariant
      ? `marbete:${request.format}:${effectiveVariant}`
      : `marbete:${request.format}`;

    await this.db.appendPrintLog({
      userId,
      deliveryNumbers: [delivery.deliveryNumber],
      clientTypes: [delivery.clientType],
      templatesUsed: [templateTag],
      pdfSha256: sha256,
      status: 'GENERATED',
    });

    const safeDelivery = safeFilenamePart(delivery.deliveryNumber);
    return {
      buffer,
      filename: `marbetes_${safeDelivery}_${request.format}.pdf`,
      sha256,
      totalDocuments: totalLabels,
    };
  }
}
