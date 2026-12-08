import { UnprocessableEntityException } from '@nestjs/common';
import {
  ALLOWED_PLANT_CODE,
  ALLOWED_PLANT_LABEL,
  type ClientType,
  type DeliveryItem,
} from '@pisa/shared';

export interface MappedSapDelivery {
  deliveryNumber: string;
  orderNumber: string;
  orderReference?: string;
  contractNumber: string;
  supplyOrder?: string;
  remissionNumber?: string;
  clues?: string;
  plantCode: string;
  plantName: string;
  societyName: string;
  clientType: ClientType;
  clientName: string;
  sapClientId: string;
  destinationName: string;
  sapAddress: string;
  deliveryDate: string;
  items: DeliveryItem[];
}

/**
 * Normaliza fechas de caducidad de SAP:
 * - "MM/AAAA" o "MM-AAAA" -> "01/MM/AAAA" (regla regulatoria PiSA)
 * - "AAAA-MM" -> "01/MM/AAAA"
 * - "AAAA-MM-DD" -> "DD/MM/AAAA"
 */
export function normalizeExpiryDate(raw: string): string {
  const value = raw.trim();
  const mmYyyy = /^(\d{2})[/-](\d{4})$/.exec(value);
  if (mmYyyy) return `01/${mmYyyy[1]}/${mmYyyy[2]}`;

  const yyyyMm = /^(\d{4})[/-](\d{2})$/.exec(value);
  if (yyyyMm) return `01/${yyyyMm[2]}/${yyyyMm[1]}`;

  const isoDate = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (isoDate) return `${isoDate[3]}/${isoDate[2]}/${isoDate[1]}`;

  return value;
}

function normalizeClientType(rawClient: string): ClientType | null {
  const upper = rawClient.toUpperCase();
  if (upper.includes('BIENESTAR')) return 'BIENESTAR';
  if (upper.includes('IMSS')) return 'IMSS';
  return null;
}

function isAllowedTexcocoPlant(plantCode: string, plantName: string): boolean {
  const combined = `${plantCode} ${plantName}`.toUpperCase();
  return (
    combined.includes('TEXCOCO') ||
    combined.includes('PISA_TEXCOCO') ||
    combined.includes('TXC')
  );
}

/**
 * Punto unico de traduccion entre el JSON crudo que regresara el endpoint de SAP
 * y el modelo interno normalizado del gestor de impresion.
 * Cuando SAP entregue el contrato JSON final, solo ajusta los nombres de campos aqui.
 */
export function mapSapResponseToDelivery(raw: unknown): MappedSapDelivery {
  if (!raw || typeof raw !== 'object') {
    throw new UnprocessableEntityException('La respuesta de SAP no contiene un objeto JSON válido.');
  }

  const data = raw as Record<string, any>;
  const deliveryNumber = String(data.deliveryNumber ?? data.entrega ?? data.VBELN ?? '').trim();
  if (!deliveryNumber) {
    throw new UnprocessableEntityException('La respuesta de SAP no incluye número de entrega.');
  }

  const plantCode = String(data.plantCode ?? data.planta ?? data.WERKS ?? '').trim();
  const plantName = String(data.plantName ?? data.nombrePlanta ?? plantCode).trim();
  if (!isAllowedTexcocoPlant(plantCode, plantName)) {
    throw new UnprocessableEntityException(
      `La entrega ${deliveryNumber} pertenece a "${plantName || plantCode || 'planta desconocida'}". Esta versión solo permite entregas desde ${ALLOWED_PLANT_LABEL}.`,
    );
  }

  const rawClient = String(data.clientType ?? data.cliente ?? data.clientName ?? '').trim();
  const clientType = normalizeClientType(rawClient);
  if (!clientType) {
    throw new UnprocessableEntityException(
      `Cliente "${rawClient || 'desconocido'}" fuera de alcance en la entrega ${deliveryNumber}. Solo se admiten entregas para IMSS o Bienestar.`,
    );
  }

  const rawItems = Array.isArray(data.items ?? data.posiciones) ? (data.items ?? data.posiciones) : [];
  if (rawItems.length === 0) {
    throw new UnprocessableEntityException(`La entrega ${deliveryNumber} no contiene partidas.`);
  }

  const items: DeliveryItem[] = rawItems.map((it: Record<string, any>, idx: number) => ({
    lineNumber: String(it.lineNumber ?? it.posicion ?? it.POSNR ?? (idx + 1) * 10),
    materialCode: String(it.materialCode ?? it.clave ?? it.MATNR ?? '').trim(),
    description: String(it.description ?? it.descripcion ?? it.ARKTX ?? '').trim(),
    batch: String(it.batch ?? it.lote ?? it.CHARG ?? '').trim(),
    manufactureDate: it.manufactureDate ?? it.fechaFabricacion
      ? normalizeExpiryDate(String(it.manufactureDate ?? it.fechaFabricacion))
      : undefined,
    expiryDate: normalizeExpiryDate(String(it.expiryDate ?? it.caducidad ?? it.VFDAT ?? '')),
    quantity: Number(it.quantity ?? it.cantidad ?? it.LFIMG ?? 0),
    unit: String(it.unit ?? it.unidad ?? it.MEINS ?? 'PZA').trim(),
  }));

  const rawOrderRef = String(data.orderReference ?? data.referencia2 ?? '').trim();
  const rawSupplyOrder = String(data.supplyOrder ?? data.ordenSuministro ?? '').trim();
  const rawRemissionNumber = String(
    data.remissionNumber ?? data.remision ?? data.ordenRemision ?? '',
  ).trim();
  const rawClues = String(data.clues ?? data.cluesDestino ?? '').trim();
  const explicitClientName = String(data.clientName ?? data.solicitante ?? '').trim();

  return {
    deliveryNumber,
    orderNumber: String(data.orderNumber ?? data.pedido ?? data.BSTNK ?? '—').trim(),
    ...(rawOrderRef ? { orderReference: rawOrderRef } : {}),
    contractNumber: String(data.contractNumber ?? data.contrato ?? data.licitacion ?? data.BSTKD ?? '—').trim(),
    ...(rawSupplyOrder ? { supplyOrder: rawSupplyOrder } : {}),
    ...(rawRemissionNumber ? { remissionNumber: rawRemissionNumber } : {}),
    ...(rawClues ? { clues: rawClues } : {}),
    plantCode: ALLOWED_PLANT_CODE,
    plantName: ALLOWED_PLANT_LABEL,
    societyName: String(data.societyName ?? data.sociedad ?? 'Laboratorios PISA S.A. de C.V.').trim(),
    clientType,
    clientName:
      explicitClientName ||
      (clientType === 'BIENESTAR'
        ? 'IMSS-Bienestar'
        : 'Instituto Mexicano del Seguro Social (IMSS)'),
    sapClientId: String(data.sapClientId ?? data.clienteSap ?? data.KUNNR ?? '').trim(),
    destinationName: String(data.destinationName ?? data.destino ?? '').trim(),
    sapAddress: String(data.sapAddress ?? data.direccion ?? '').trim(),
    deliveryDate: normalizeExpiryDate(
      String(data.deliveryDate ?? data.fechaEntrega ?? new Date().toISOString().slice(0, 10)),
    ),
    items,
  };
}
