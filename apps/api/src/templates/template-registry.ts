import type { Template } from '@pdfme/common';
import type {
  ClientType,
  DocumentDescriptor,
  DocumentTemplateId,
  LegalRepresentative,
  NormalizedDelivery,
} from '@pisa/shared';
import imssCartasEntregaTemplate from './definitions/imss-cartas-entrega.template.json';
import bienestarCartasEntregaTemplate from './definitions/bienestar-cartas-entrega.template.json';

const TEMPLATE_DEFINITIONS: Record<DocumentTemplateId, unknown> = {
  imss_cartas_entrega: imssCartasEntregaTemplate,
  bienestar_cartas_entrega: bienestarCartasEntregaTemplate,
};

export const TEMPLATE_CATALOG: Record<DocumentTemplateId, DocumentDescriptor & { clientType: ClientType }> = {
  // shortcut: hoja 2 (ZCC1) se incluye siempre para IMSS; activar filtro < 12 meses cuando PiSA confirme la fecha de referencia (F21).
  imss_cartas_entrega: {
    id: 'imss_cartas_entrega',
    clientType: 'IMSS',
    name: 'Cartas IMSS (ZCV1 · ZCC1 · ZCV6)',
    shortLabel: 'Cartas IMSS (3 hojas)',
    description: 'Formato único de 3 hojas: Vicios Ocultos (ZCV1), Compromiso de Canje (ZCC1) y Garantía (ZCV6).',
    version: 'v1.0',
  },
  // shortcut: hoja 3 (Canje OPL) se incluye siempre para Bienestar; activar filtro < 12 meses cuando PiSA confirme la fecha de referencia (F21).
  bienestar_cartas_entrega: {
    id: 'bienestar_cartas_entrega',
    clientType: 'BIENESTAR',
    name: 'Cartas Bienestar (ZCV7 · Vicios ODL · Canje OPL)',
    shortLabel: 'Cartas Bienestar (3 hojas)',
    description: 'Formato único de 3 hojas: Garantía ZCV7, Vicios ODL y Carta Compromiso Canje OPL.',
    version: 'v1.0',
  },
};

const SPANISH_MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const SPANISH_WEEKDAYS = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
];

function parseDateParts(dateStr: string): { day: string; month: string; year: string } | null {
  const value = dateStr.trim();
  if (!value) return null;

  const dmy = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(value);
  if (dmy) return { day: dmy[1], month: dmy[2], year: dmy[3] };

  const ymd = /^(\d{4})[/-](\d{2})[/-](\d{2})/.exec(value);
  if (ymd) return { day: ymd[3], month: ymd[2], year: ymd[1] };

  return null;
}

export function formatImssClave(code: string): string {
  return code.trim().replace(/\./g, ' ');
}

export function formatImssMonthYear(dateStr?: string): string {
  if (!dateStr) return '';
  const value = dateStr.trim();
  if (!value) return '';

  const parts = parseDateParts(value);
  if (parts) return `${parts.month}-${parts.year}`;

  const mmYyyy = /^(\d{2})[/-](\d{4})$/.exec(value);
  if (mmYyyy) return `${mmYyyy[1]}-${mmYyyy[2]}`;

  const yyyyMm = /^(\d{4})[/-](\d{2})$/.exec(value);
  if (yyyyMm) return `${yyyyMm[2]}-${yyyyMm[1]}`;

  return value;
}

export function formatImssShortDate(dateStr: string): string {
  const parts = parseDateParts(dateStr);
  return parts ? `${parts.day}-${parts.month}-${parts.year}` : dateStr.trim();
}

export function formatImssLongDate(dateStr: string): string {
  const parts = parseDateParts(dateStr);
  if (!parts) return dateStr.trim();
  const monthIdx = Number(parts.month) - 1;
  const monthName = SPANISH_MONTHS[monthIdx];
  if (!monthName) return formatImssShortDate(dateStr);
  return `${parts.day} de ${monthName} del ${parts.year}`;
}

export function formatBienestarClave(code: string): string {
  return code.trim().replace(/\s+/g, '.');
}

export function formatBienestarWeekdayDate(dateStr: string): string {
  const parts = parseDateParts(dateStr);
  if (!parts) return dateStr.trim();
  const dayNum = Number(parts.day);
  const monthIdx = Number(parts.month) - 1;
  const yearNum = Number(parts.year);
  const monthName = SPANISH_MONTHS[monthIdx]?.toLowerCase();
  if (!monthName) return formatImssShortDate(dateStr);
  const weekday = SPANISH_WEEKDAYS[new Date(Date.UTC(yearNum, monthIdx, dayNum)).getUTCDay()];
  return `${weekday}, ${dayNum} de ${monthName} de ${parts.year}`;
}

export function formatBienestarMonthDate(dateStr: string): string {
  const parts = parseDateParts(dateStr);
  if (!parts) return dateStr.trim();
  const monthName = SPANISH_MONTHS[Number(parts.month) - 1]?.toLowerCase();
  if (!monthName) return formatImssShortDate(dateStr);
  return `${Number(parts.day)} ${monthName} ${parts.year}`;
}

export function calculateShelfLifeMonths(fromDateStr: string, expiryDateStr: string): number {
  const from = parseDateParts(fromDateStr);
  const expiry = parseDateParts(expiryDateStr);
  if (!from || !expiry) return 12;

  let months =
    (Number(expiry.year) - Number(from.year)) * 12 + (Number(expiry.month) - Number(from.month));
  if (Number(expiry.day) < Number(from.day)) {
    months -= 1;
  }
  return Math.max(0, months);
}

export function getTemplatesForClient(clientType: ClientType): DocumentDescriptor[] {
  return Object.values(TEMPLATE_CATALOG)
    .filter((t) => t.clientType === clientType)
    .map(({ clientType: _c, ...descriptor }) => descriptor);
}

/**
 * Plantilla base en formato pdfme (hoja carta 215.9 x 279.4 mm).
 */
export function buildPdfmeTemplate(templateId: DocumentTemplateId): Template {
  return structuredClone(TEMPLATE_DEFINITIONS[templateId]) as unknown as Template;
}

function buildImssPdfmeInput(
  delivery: NormalizedDelivery,
  representative: Pick<LegalRepresentative, 'representativeName'>,
): Record<string, string> {
  const rows = delivery.items.map((item) => [
    formatImssClave(item.materialCode),
    item.description.toUpperCase(),
    item.batch,
    item.quantity.toFixed(2),
    formatImssMonthYear(item.manufactureDate),
    formatImssMonthYear(item.expiryDate),
  ]);

  const emissionPlace = process.env.EMISSION_PLACE?.trim() || 'Guadalajara, Jal.';
  const societyUpper = delivery.societyName.toUpperCase();
  const recipientLine = [delivery.sapClientId, delivery.destinationName].filter(Boolean).join(' ');
  const repNameUpper = representative.representativeName.toUpperCase();
  const orderBlock = `PEDIDO\n${delivery.orderNumber}`;
  const orderRefBlock =
    delivery.orderReference ||
    (delivery.remissionNumber ? `REMISIÓN ${delivery.remissionNumber}` : '');
  const placeAndDate = `${emissionPlace}, a ${formatImssShortDate(delivery.deliveryDate)}`;
  const itemsTable = JSON.stringify(rows);

  return {
    // Hoja 1: ZCV1 (Carta de Vicios Ocultos)
    zcv1_deliveryNumber: delivery.deliveryNumber,
    zcv1_placeAndDate: placeAndDate,
    zcv1_clientName: delivery.clientName,
    zcv1_recipientLine: recipientLine,
    zcv1_presenteLabel: 'PRESENTE',
    zcv1_subjectLine: 'ASUNTO: CARTA DE VICIOS OCULTOS',
    zcv1_bodyParagraph: `Por medio de este conducto, hacemos constar que el producto que a continuación se describe, se encuentra libre de vicios ocultos y que en caso de que se presentara cualquier problema de calidad a ${societyUpper} se compromete a realizar el canje del mismo.`,
    zcv1_orderBlock: orderBlock,
    zcv1_orderRefBlock: orderRefBlock,
    zcv1_itemsTable: itemsTable,
    zcv1_closingText: 'Extendemos la presente, para los fines y efectos a que haya lugar.',
    zcv1_signatureCompany: delivery.societyName,
    zcv1_signatureAtte: 'Atentamente',
    zcv1_signatureName: repNameUpper,
    zcv1_signatureRole: 'REPRESENTANTE LEGAL',

    // Hoja 2: ZCC1 (Carta Compromiso de Canje)
    zcc1_deliveryNumber: delivery.deliveryNumber,
    zcc1_placeAndDate: placeAndDate,
    zcc1_clientName: delivery.clientName,
    zcc1_recipientLine: recipientLine,
    zcc1_presenteLabel: 'PRESENTE',
    zcc1_subjectLine: 'ASUNTO: CARTA COMPROMISO DE CANJE',
    zcc1_bodyParagraph: `Por medio de la presente y bajo protesta de decir verdad, ${societyUpper} extiende la presente CARTA COMPROMISO CANJE para el producto que a continuación se detalla:`,
    zcc1_orderBlock: orderBlock,
    zcc1_orderRefBlock: orderRefBlock,
    zcc1_itemsTable: itemsTable,
    zcc1_expiryNoteTitle: '*Producto con Caducidad Menor a 12 Meses',
    zcc1_expiryNoteBody:
      'En caso de que el producto antes señalado no se haya consumido durante su vida útil, será canjeado por un Lote con Caducidad Vigente y directamente en el Almacén correspondiente sin costo alguno.',
    zcc1_closingText: 'Extendemos la presente, para los fines y efectos a que haya lugar.',
    zcc1_signatureCompany: delivery.societyName,
    zcc1_signatureAtte: 'Atentamente',
    zcc1_signatureName: repNameUpper,
    zcc1_signatureRole: 'REPRESENTANTE LEGAL',

    // Hoja 3: ZCV6 (Carta Garantía)
    zcv6_deliveryNumber: delivery.deliveryNumber,
    zcv6_docTitle: 'CARTA GARANTÍA',
    zcv6_longDate: formatImssLongDate(delivery.deliveryDate),
    zcv6_clientName: delivery.clientName,
    zcv6_recipientLine: recipientLine,
    zcv6_bodyParagraph: `A TRAVÉS DE ESTE MEDIO, MI REPRESENTADA, LA EMPRESA ${societyUpper}, GARANTIZA QUE EL PERIODO DE CADUCIDAD DE LOS BIENES ENTREGADOS NO PODRÁ SER MENOR A 12 (DOCE) MESES, CONTADOS A PARTIR DE LA FECHA DE ENTREGA DE LOS MISMOS.\n\nSIN EMBARGO, PODREMOS ENTREGAR PRODUCTO CON UNA CADUCIDAD MENOR A 12 MESES SIEMPRE Y CUANDO ANEXEMOS CARTA COMPROMISO, EN LA CUAL NOS OBLIGUEMOS A CANJEAR, SIN COSTO ALGUNO PARA EL IMSS, AQUELLOS BIENES QUE NO SEAN CONSUMIDOS DENTRO DE SU VIDA ÚTIL.`,
    zcv6_orderBlock: orderBlock,
    zcv6_itemsTable: itemsTable,
    zcv6_signatureAtte: 'ATENTAMENTE',
    zcv6_signatureDetails: `${repNameUpper}\nREPRESENTANTE LEGAL\n${societyUpper}`,
  };
}

function buildBienestarPdfmeInput(
  delivery: NormalizedDelivery,
  representative: Pick<LegalRepresentative, 'representativeName'>,
): Record<string, string> {
  const emissionPlace = process.env.EMISSION_PLACE?.trim() || 'Guadalajara, Jal.';
  // shortcut: teléfono y correo del representante salen de env/default hasta agregarlos a LegalRepresentative en mantenimiento (F26/F27).
  const contactPhone = process.env.REPRESENTATIVE_PHONE?.trim() || '5533327972';
  const contactEmail = process.env.REPRESENTATIVE_EMAIL?.trim() || 'amoreno@pisa.com.mx';

  const societyUpper = delivery.societyName.toUpperCase();
  const repNameUpper = representative.representativeName.toUpperCase();
  const supplyOrder = delivery.supplyOrder ?? '';
  const remissionNumber = delivery.remissionNumber ?? '';
  const clues = delivery.clues ?? '';
  const firstItem = delivery.items[0];
  const firstClave = firstItem ? formatBienestarClave(firstItem.materialCode) : '';
  const firstDescription = firstItem?.description ?? '';
  const firstBatch = firstItem?.batch ?? '';
  const firstMfgDate = formatImssShortDate(firstItem?.manufactureDate ?? '');
  const firstExpiryDate = formatImssShortDate(firstItem?.expiryDate ?? '');
  const firstQty = firstItem ? String(Math.round(firstItem.quantity)) : '0';
  const shelfLifeMonths = firstItem
    ? calculateShelfLifeMonths(delivery.deliveryDate, firstItem.expiryDate)
    : 12;

  const zcv7Rows = delivery.items.map((item) => [
    delivery.contractNumber,
    supplyOrder,
    remissionNumber,
    item.batch,
    formatImssShortDate(item.manufactureDate ?? ''),
    formatImssShortDate(item.expiryDate),
    String(Math.round(item.quantity)),
  ]);

  const odlRows = [
    ['ORDEN DE SUMINISTRO', supplyOrder],
    ['REMISIÓN', remissionNumber],
    ['CLAVE', firstClave],
    ['DESCRIPCIÓN', firstDescription],
    ['LOTE', firstBatch],
  ];

  const oplRecipientLine = [delivery.sapClientId, delivery.destinationName]
    .filter(Boolean)
    .join(' | ');

  return {
    // Hoja 1: ZCV7 (Carta Garantía contra Defectos y/o Vicios Ocultos)
    zcv7_deliveryNumber: delivery.deliveryNumber,
    zcv7_placeAndDate: `${emissionPlace}, a ${formatBienestarWeekdayDate(delivery.deliveryDate)}`,
    zcv7_docTitle: 'CARTA GARANTÍA CONTRA DEFECTOS Y/O VICIOS OCULTOS',
    zcv7_institution: 'IMSS BIENESTAR SERVICIOS PÚBLICOS DE SALUD\nPRESENTE.',
    zcv7_bodyParagraph: `El que suscribe C. ${repNameUpper} en mi carácter de Representante Legal de la empresa ${societyUpper}, nos comprometemos a realizar el canje del producto en caso de resultar cualquier defecto de fabricación y/o vicio oculto. El producto será canjeado por uno con lote y fecha de caducidad vigentes en un plazo de 20 días posteriores a la solicitud de canje sin costo para la institución, del insumo que se describe a continuación:`,
    zcv7_itemClave: firstClave,
    zcv7_itemDescription: firstDescription,
    zcv7_itemsTable: JSON.stringify(zcv7Rows),
    zcv7_addressHeader: 'El canje será realizado en la siguiente dirección',
    zcv7_addressLabels: 'CLUES destino\nNombre del establecimiento\nDirección',
    zcv7_addressValues: `${clues}\n${delivery.destinationName}\n${delivery.effectiveAddress}`,
    zcv7_contactHeader:
      'En caso de requerir hacer efectivo este documento, se pone a disposición el siguiente contacto',
    zcv7_contactLabels: 'Representante legal\nTeléfono\nCorreo electrónico',
    zcv7_contactValues: `C. ${repNameUpper}\n${contactPhone}\n${contactEmail}`,
    zcv7_signatureAtte: 'ATENTAMENTE',
    zcv7_signatureDetails: `${repNameUpper}\nRepresentante Legal`,

    // Hoja 2: Vicios ODL (sin membrete)
    odl_deliveryNumber: delivery.deliveryNumber,
    odl_docTitle: 'CARTA GARANTÍA CONTRA DEFECTOS DE FABRICACIÓN Y OTROS VICIOS OCULTOS',
    odl_institution:
      'INSTITUTO MEXICANO DEL SEGURO SOCIAL PARA EL BIENESTAR (IMSS-BIENESTAR)\nPRESENTE',
    odl_bodyParagraph: `El que subscribe C. ${repNameUpper}, en mi carácter de representante legal de la empresa ${societyUpper}. manifiesto mi compromiso de realizar el canje del producto en caso de resultar cualquier defecto de fabricación y/o vicio oculto. El producto será canjeado por uno con lote y caducidad vigentes en un plazo de 15 días hábiles posteriores a la solicitud de canje sin costo alguno para la institución que lo solicita, del insumo que se describe a continuación:`,
    odl_itemsTable: JSON.stringify(odlRows),
    odl_addressIntro:
      'El canje será realizado en el mismo punto de entrega, correspondiente a la siguiente dirección',
    odl_infoLabels:
      'CLUES Destino\nNombre del establecimiento\nDirección\n\nNombre:\nCorreo Electronico\nNúmero telefonico',
    odl_infoValues: `${clues}\n${delivery.destinationName}\n${delivery.effectiveAddress}\n\n${repNameUpper}\n\n`,
    odl_signatureLabel: 'NOMBRE Y FIRMA DEL REPRESENTANTE LEGAL',

    // Hoja 3: Canje OPL (sin membrete)
    opl_placeAndDate: `${emissionPlace} a ${formatBienestarMonthDate(delivery.deliveryDate)}`,
    opl_docTitle: 'CARTA COMPROMISO CANJE POR CORTA CADUCIDAD',
    opl_recipient: `SERVICIOS DE SALUD DEL INSTITUTO MEXICANO DEL SEGURO SOCIAL PARA EL BIENESTAR\n${oplRecipientLine}\nPRESENTE`,
    opl_introParagraph: `C. ${repNameUpper}, en mi carácter de representante legal de ${societyUpper}. notifico la entrega de los bienes que se detallan en la siguiente tabla, los cuales cuentan con una caducidad de ${shelfLifeMonths} meses y los días ${firstExpiryDate}`,
    opl_tableTop: JSON.stringify([
      ['Orden de\nsuministro', supplyOrder],
      ['Orden de\nremisión', remissionNumber],
      ['Contrato', delivery.contractNumber],
    ]),
    opl_tableMid1: JSON.stringify([['Clave', firstClave, 'Lote', firstBatch]]),
    opl_tableMid2: JSON.stringify([
      [
        'Fecha\nfabricación\ndd/mm/aaaa',
        firstMfgDate,
        'Fecha de\ncaducidad\ndd/mm/aaaa',
        firstExpiryDate,
        'Piezas',
        firstQty,
      ],
    ]),
    opl_tableBottom: JSON.stringify([['Descripción', firstDescription]]),
    opl_closingParagraph:
      'Bajo protesta de decir verdad comento lo siguiente, esta garantía estará vigente a partir de la fecha de recepción de los bienes en los almacenes del área requirente, mi representada se compromete a canjear los bienes en un plazo no mayor a 15 días naturales posteriores a la notificación oficial de las áreas requirentes, sin costo alguno para estas últimas.',
    opl_contactBlock: `En caso de requerir hacer efectivo este documento, se pone a disposición los siguientes datos de contacto.\nNombre: ${repNameUpper}\nCorreo electrónico: ${contactEmail}\nNúmero telefónico: ${contactPhone}`,
    opl_signatureAtte: 'ATENTAMENTE',
    opl_signatureDetails: `${repNameUpper}\nREPRESENTANTE LEGAL`,
  };
}

export function buildPdfmeInput(
  templateId: DocumentTemplateId,
  delivery: NormalizedDelivery,
  representative: Pick<LegalRepresentative, 'representativeName'>,
): Record<string, string> {
  return templateId === 'imss_cartas_entrega'
    ? buildImssPdfmeInput(delivery, representative)
    : buildBienestarPdfmeInput(delivery, representative);
}
