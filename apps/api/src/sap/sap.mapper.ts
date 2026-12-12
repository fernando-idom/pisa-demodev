import { UnprocessableEntityException } from '@nestjs/common';
import {
  ALLOWED_PLANT_CODE,
  ALLOWED_PLANT_LABEL,
  DEFAULT_CENTER_CODE,
  normalizeUpper,
  type ClientType,
  type DeliveryItem,
  type MarbeteClientType,
  type MarbeteFormatId,
  type SapCenter,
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
  if (upper.includes('IMSS') || upper.includes('SEGURO SOCIA')) return 'IMSS';
  return null;
}

function normalizeMarbeteClientType(rawClient: string, destinationName: string): MarbeteClientType {
  const upper = `${rawClient} ${destinationName}`.toUpperCase();
  if (upper.includes('ISSSTE') || upper.includes('SEGURIDAD Y SERVICIOS')) return 'ISSSTE';
  if (upper.includes('BIENESTAR')) return 'BIENESTAR';
  if (upper.includes('OPD') || upper.includes('HOSPITAL CIVIL')) return 'OPD';
  return 'IMSS';
}

export function suggestMarbeteFormat(
  clientType: MarbeteClientType,
  destinationName: string,
  clientName = '',
  sapClientId = '',
): MarbeteFormatId {
  if (clientType === 'ISSSTE') return 'issste';
  if (clientType === 'BIENESTAR') return 'imss_bienestar';
  if (clientType === 'OPD') return 'opd_colectiva';
  const haystack = normalizeUpper(`${clientName} ${destinationName} ${sapClientId}`);
  if (
    haystack.includes('OPL') ||
    haystack.includes('HUEHUETOCA') ||
    haystack.includes('LAGOS DE GUADALUPE') ||
    haystack.includes('BIRMEX')
  ) {
    return 'opl_imss';
  }
  return 'imss_resto';
}

function isAllowedTexcocoPlant(plantCode: string, plantName: string): boolean {
  const combined = `${plantCode} ${plantName}`.toUpperCase();
  return (
    combined.includes('TEXCOCO') ||
    combined.includes('PISA_TEXCOCO') ||
    combined.includes('TXC')
  );
}

function resolvePlantInfo(
  rawPlantCode: string,
  rawPlantName: string,
  deliveryNumber: string,
  allowedCenters?: SapCenter[],
): { plantCode: string; plantName: string; defaultSocietyName: string } {
  if (allowedCenters && allowedCenters.length > 0) {
    const upperCode = rawPlantCode.toUpperCase();
    let matched = upperCode
      ? allowedCenters.find((c) => c.code.toUpperCase() === upperCode)
      : undefined;
    if (!matched && isAllowedTexcocoPlant(rawPlantCode, rawPlantName)) {
      matched =
        allowedCenters.find((c) => c.code.toUpperCase() === DEFAULT_CENTER_CODE) ?? undefined;
      if (!matched) {
        return {
          plantCode: ALLOWED_PLANT_CODE,
          plantName: ALLOWED_PLANT_LABEL,
          defaultSocietyName: 'Laboratorios PISA S.A. de C.V.',
        };
      }
    }
    if (!matched) {
      throw new UnprocessableEntityException(
        `El centro "${rawPlantCode || rawPlantName || 'desconocido'}" no está autorizado en Tablas de mantenimiento.`,
      );
    }
    return {
      plantCode: matched.code,
      plantName: matched.name,
      defaultSocietyName:
        matched.societyName === 'PISA'
          ? 'Laboratorios PISA S.A. de C.V.'
          : matched.societyName,
    };
  }

  if (!isAllowedTexcocoPlant(rawPlantCode, rawPlantName)) {
    throw new UnprocessableEntityException(
      `La entrega ${deliveryNumber} pertenece a "${rawPlantName || rawPlantCode || 'planta desconocida'}". Esta versión solo permite entregas desde ${ALLOWED_PLANT_LABEL}.`,
    );
  }
  return {
    plantCode: ALLOWED_PLANT_CODE,
    plantName: ALLOWED_PLANT_LABEL,
    defaultSocietyName: 'Laboratorios PISA S.A. de C.V.',
  };
}

/**
 * Punto unico de traduccion entre el JSON crudo que regresara el endpoint de SAP
 * y el modelo interno normalizado del gestor de impresion.
 * Cuando SAP entregue el contrato JSON final, solo ajusta los nombres de campos aqui.
 */
export function mapSapResponseToDelivery(
  raw: unknown,
  allowedCenters?: SapCenter[],
): MappedSapDelivery {
  if (!raw || typeof raw !== 'object') {
    throw new UnprocessableEntityException('La respuesta de SAP no contiene un objeto JSON válido.');
  }

  const data = raw as Record<string, any>;
  const deliveryNumber = String(data.deliveryNumber ?? data.entregaSalida ?? data.entrega ?? data.VBELN ?? '').trim();
  if (!deliveryNumber) {
    throw new UnprocessableEntityException('La respuesta de SAP no incluye número de entrega.');
  }

  const rawItems = Array.isArray(data.items ?? data.posiciones) ? (data.items ?? data.posiciones) : [];
  if (rawItems.length === 0) {
    throw new UnprocessableEntityException(`La entrega ${deliveryNumber} no contiene partidas.`);
  }
  const firstItem = (rawItems[0] && typeof rawItems[0] === 'object' ? rawItems[0] : undefined) as
    | Record<string, any>
    | undefined;

  const rawPlantCode = String(
    data.centro ?? data.WERKS ?? data.plantCode ?? data.planta ?? firstItem?.centro ?? firstItem?.WERKS ?? '',
  ).trim();
  const rawPlantName = String(data.plantName ?? data.nombrePlanta ?? rawPlantCode).trim();
  const resolvedPlant = resolvePlantInfo(rawPlantCode, rawPlantName, deliveryNumber, allowedCenters);

  const rawClient =
    String(data.clientType ?? data.cliente ?? data.clientName ?? '').trim() ||
    `${data.cluesDestino ?? ''} ${data.nombreEstablecimiento ?? ''} ${data.destinationName ?? data.destino ?? ''}`.trim();
  const clientType = normalizeClientType(rawClient);
  if (!clientType) {
    throw new UnprocessableEntityException(
      `Cliente "${rawClient || 'desconocido'}" fuera de alcance en la entrega ${deliveryNumber}. Solo se admiten entregas para IMSS o Bienestar.`,
    );
  }

  const items: DeliveryItem[] = rawItems.map((it: Record<string, any>, idx: number) => {
    const sanitaryReg = String(it.sanitaryReg ?? it.registroSanitario ?? '').trim();
    const storageCondition = String(it.storageCondition ?? it.conservacion ?? '').trim();
    const manufacturer = String(it.manufacturer ?? it.fabricante ?? '').trim();
    const barcodeEan = String(it.barcodeEan ?? it.ean ?? it.codigoBarras ?? '').trim();
    return {
      lineNumber: String(it.lineNumber ?? it.posicion ?? it.POSNR ?? (idx + 1) * 10),
      materialCode: String(it.materialCode ?? it.clave ?? it.MATNR ?? '').trim(),
      description: String(it.description ?? it.descripcion ?? it.ARKTX ?? '').trim(),
      batch: String(it.batch ?? it.lote ?? it.CHARG ?? '').trim(),
      manufactureDate: it.manufactureDate ?? it.fechaFabricacion
        ? normalizeExpiryDate(String(it.manufactureDate ?? it.fechaFabricacion))
        : undefined,
      expiryDate: normalizeExpiryDate(String(it.expiryDate ?? it.caducidad ?? it.VFDAT ?? '')),
      quantity: Number(it.quantity ?? it.cantidad ?? it.LFIMG ?? 0),
      unit: String(it.unit ?? it.unidad ?? it.unidadMedida ?? it.MEINS ?? 'PZA').trim(),
      ...(sanitaryReg ? { sanitaryReg } : {}),
      ...(storageCondition ? { storageCondition } : {}),
      ...(manufacturer ? { manufacturer } : {}),
      ...(barcodeEan ? { barcodeEan } : {}),
    };
  });

  const rawOrderRef = String(data.orderReference ?? data.referencia2 ?? '').trim();
  const rawSupplyOrder = String(
    data.supplyOrder ?? data.ordenSuministro ?? firstItem?.ordenSuministro ?? firstItem?.supplyOrder ?? '',
  ).trim();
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
    plantCode: resolvedPlant.plantCode,
    plantName: resolvedPlant.plantName,
    societyName: String(
      data.societyName ?? data.sociedad ?? resolvedPlant.defaultSocietyName,
    ).trim(),
    clientType,
    clientName:
      explicitClientName ||
      (clientType === 'BIENESTAR'
        ? 'IMSS-Bienestar'
        : 'Instituto Mexicano del Seguro Social (IMSS)'),
    sapClientId: String(data.sapClientId ?? data.clienteSap ?? data.KUNNR ?? '').trim(),
    destinationName: String(data.destinationName ?? data.destino ?? data.nombreEstablecimiento ?? '').trim(),
    sapAddress: String(data.sapAddress ?? data.direccion ?? '').trim(),
    deliveryDate: normalizeExpiryDate(
      String(data.deliveryDate ?? data.fechaEntrega ?? new Date().toISOString().slice(0, 10)),
    ),
    items,
  };
}

export interface MappedMarbeteDelivery extends Omit<MappedSapDelivery, 'clientType'> {
  clientType: MarbeteClientType;
  suggestedFormat: MarbeteFormatId;
}

/**
 * Variante para el portal de marbetes: acepta IMSS, Bienestar, ISSSTE y OPD
 * reutilizando la misma normalizacion de SAP sin alterar las reglas V1 de cartas.
 */
export function mapSapResponseForMarbete(
  raw: unknown,
  allowedCenters?: SapCenter[],
): MappedMarbeteDelivery {
  if (!raw || typeof raw !== 'object') {
    throw new UnprocessableEntityException('La respuesta de SAP no contiene un objeto JSON válido.');
  }
  const data = raw as Record<string, any>;
  const rawClient = String(data.clientType ?? data.cliente ?? data.clientName ?? '').trim();
  const destinationName = String(
    data.destinationName ?? data.destino ?? data.nombreEstablecimiento ?? '',
  ).trim();
  const clientType = normalizeMarbeteClientType(rawClient, destinationName);

  // Reutiliza mapSapResponseToDelivery inyectando un clientType valido temporal para validar planta/partidas una sola vez.
  const base = mapSapResponseToDelivery({ ...data, clientType: 'IMSS' }, allowedCenters);
  const explicitClientName = String(data.clientName ?? data.solicitante ?? '').trim();
  const defaultNames: Record<MarbeteClientType, string> = {
    IMSS: 'Instituto Mexicano del Seguro Social (IMSS)',
    BIENESTAR: 'IMSS-Bienestar',
    ISSSTE: 'ISSSTE',
    OPD: 'OPD Hospital Civil de Guadalajara',
  };

  const clientName = explicitClientName || defaultNames[clientType];

  return {
    ...base,
    clientType,
    clientName,
    suggestedFormat: suggestMarbeteFormat(
      clientType,
      base.destinationName,
      clientName,
      base.sapClientId,
    ),
  };
}
