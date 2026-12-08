import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { generate } from '@pdfme/generator';
import { merge } from '@pdfme/manipulator';
import { line, rectangle, table, text } from '@pdfme/schemas';
import type { DocumentTemplateId, NormalizedDelivery } from '@pisa/shared';
import { DataStoreService } from '../db/datastore.service';
import { SapService } from '../sap/sap.service';
import {
  TEMPLATE_CATALOG,
  buildPdfmeInput,
  buildPdfmeTemplate,
} from '../templates/template-registry';

const PDFME_PLUGINS = { text, table, line, rectangle };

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
    const shift = await this.db.getActiveShift();
    const template = buildPdfmeTemplate(templateId);
    const input = buildPdfmeInput(templateId, delivery, shift);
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
      filename: `${delivery.deliveryNumber}_${templateId}.pdf`,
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
        ? `entrega_${orderedUnique[0]}.pdf`
        : `lote_${orderedUnique.length}_entregas_pisa_texcoco.pdf`;

    return {
      buffer,
      filename,
      sha256,
      totalDocuments: pdfParts.length,
    };
  }
}
