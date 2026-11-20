import type { Template } from '@pdfme/common';
import type {
  ClientType,
  DocumentDescriptor,
  DocumentTemplateId,
  NormalizedDelivery,
  ShiftRepresentative,
} from '@pisa/shared';
import imssActaTemplate from './definitions/imss-acta-entrega.template.json';
import imssRelacionLotesTemplate from './definitions/imss-relacion-lotes.template.json';
import bienestarActaTemplate from './definitions/bienestar-acta-entrega.template.json';
import bienestarRelacionLotesTemplate from './definitions/bienestar-relacion-lotes.template.json';

const TEMPLATE_DEFINITIONS: Record<DocumentTemplateId, unknown> = {
  imss_acta_entrega: imssActaTemplate,
  imss_relacion_lotes: imssRelacionLotesTemplate,
  bienestar_acta_entrega: bienestarActaTemplate,
  bienestar_relacion_lotes: bienestarRelacionLotesTemplate,
};

export const TEMPLATE_CATALOG: Record<DocumentTemplateId, DocumentDescriptor & { clientType: ClientType }> = {
  imss_acta_entrega: {
    id: 'imss_acta_entrega',
    clientType: 'IMSS',
    name: 'Acta de entrega-recepción IMSS',
    shortLabel: 'Acta IMSS',
    description: 'Formato institucional IMSS con partidas, domicilio vigente y firma del apoderado legal.',
    version: 'v1.0',
  },
  imss_relacion_lotes: {
    id: 'imss_relacion_lotes',
    clientType: 'IMSS',
    name: 'Relación de lotes y caducidades IMSS',
    shortLabel: 'Relación de lotes',
    description: 'Detalle consolidado de lotes y fechas de caducidad normalizadas para recepción IMSS.',
    version: 'v1.0',
  },
  bienestar_acta_entrega: {
    id: 'bienestar_acta_entrega',
    clientType: 'BIENESTAR',
    name: 'Acta de entrega-recepción IMSS-Bienestar',
    shortLabel: 'Acta Bienestar',
    description: 'Formato oficial para entregas desde PiSA Texcoco a unidades IMSS-Bienestar.',
    version: 'v1.0',
  },
  bienestar_relacion_lotes: {
    id: 'bienestar_relacion_lotes',
    clientType: 'BIENESTAR',
    name: 'Relación de lotes IMSS-Bienestar',
    shortLabel: 'Relación de lotes',
    description: 'Desglose de claves, lotes y caducidades para almacenes estatales IMSS-Bienestar.',
    version: 'v1.0',
  },
};

export function getTemplatesForClient(clientType: ClientType): DocumentDescriptor[] {
  return Object.values(TEMPLATE_CATALOG)
    .filter((t) => t.clientType === clientType)
    .map(({ clientType: _c, ...descriptor }) => descriptor);
}

/**
 * Plantilla base en formato pdfme (hoja carta 215.9 x 279.4 mm).
 * Cuando PiSA entregue los PDF base definitivos de IMSS y Bienestar,
 * las coordenadas y el basePdf se ajustan aqui o se cargan como JSON versionados.
 */
export function buildPdfmeTemplate(templateId: DocumentTemplateId): Template {
  return structuredClone(TEMPLATE_DEFINITIONS[templateId]) as unknown as Template;
}

export function buildPdfmeInput(
  templateId: DocumentTemplateId,
  delivery: NormalizedDelivery,
  shift: ShiftRepresentative,
): Record<string, string> {
  const descriptor = TEMPLATE_CATALOG[templateId];
  const isLots = templateId.endsWith('_relacion_lotes');
  const rows = delivery.items.map((item) => [
    item.materialCode,
    item.description,
    item.batch,
    item.expiryDate,
    item.quantity.toLocaleString('es-MX'),
    item.unit,
  ]);

  const totalUnits = delivery.items.reduce((sum, i) => sum + i.quantity, 0);
  const addressLabel = delivery.hasAlternateAddress
    ? `${delivery.effectiveAddress} (Domicilio alterno)`
    : delivery.effectiveAddress;

  return {
    societyHeader: `${delivery.societyName}\nPlanta origen: ${delivery.plantName}`,
    folioHeader: `Entrega SAP: ${delivery.deliveryNumber}\nFecha: ${delivery.deliveryDate}\nPlantilla: ${descriptor.version}`,
    docTitle: descriptor.name.toUpperCase(),
    metaLeft: `Cliente: ${delivery.clientName}\nUnidad / Destino: ${delivery.destinationName}\nDomicilio de entrega: ${addressLabel}`,
    metaRight: `Pedido SAP: ${delivery.orderNumber}\nContrato / Licitación: ${delivery.contractNumber}\nTurno: ${shift.label} (${shift.schedule})`,
    introParagraph: isLots
      ? `Se relaciona el detalle de partidas, lotes y fechas de caducidad normalizadas correspondientes a la entrega ${delivery.deliveryNumber}, emitida desde ${delivery.plantName} (${delivery.items.length} partidas, ${totalUnits.toLocaleString('es-MX')} unidades totales).`
      : `Por medio de la presente, ${delivery.societyName} (${delivery.plantName}), por conducto de su representante legal en turno, hace entrega formal a ${delivery.clientName} de los insumos amparados en el contrato ${delivery.contractNumber}, conforme al siguiente detalle:`,
    itemsTable: JSON.stringify(rows),
    closingNote: `Los bienes se entregan en condiciones óptimas de empaque y caducidad conforme a la normativa aplicable. Sello operativo: ${shift.sealCode || 'N/A'}.`,
    signatureLeft: `${shift.representativeName}\n${shift.roleTitle}\n${shift.notaryPower}`,
    signatureRight: `Nombre, cargo y firma\nRecibe por ${delivery.clientType === 'BIENESTAR' ? 'IMSS-Bienestar' : 'IMSS'}`,
  };
}
