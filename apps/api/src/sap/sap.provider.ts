import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

export interface SapProvider {
  readonly mode: 'mock' | 'http';
  fetchRawDelivery(deliveryNumber: string, correlationId?: string): Promise<unknown>;
}

const MOCK_DELIVERIES: Record<string, Record<string, unknown>> = {
  '293286004': {
    deliveryNumber: '293286004',
    orderNumber: '260689749',
    orderReference: '274674493',
    contractNumber: '—',
    plantCode: 'PISA_TEXCOCO',
    plantName: 'PiSA Texcoco',
    societyName: 'Laboratorios PISA S.A. de C.V.',
    clientType: 'IMSS',
    clientName: 'IMSS DELEGACION NORTE DEL DF',
    sapClientId: '358003150900',
    destinationName: 'I.M.S.S.(ALMACEN DELEGACION NORTE DEL DISTRITO FEDERAL)',
    sapAddress: 'Almacén Delegación Norte del Distrito Federal',
    deliveryDate: '2026-11-17',
    items: [
      {
        lineNumber: '000010',
        materialCode: '010 000 5291 00',
        description:
          'MEROPENEM SOLUCION INYECTABLE CADA FRASCO AMPULA CON POLVO CONTIENE: MEROPENEM TRIHIDRATADO EQUIVALENTE A 500 MG DE MEROPENEM. ENVASE CON 1 FRASCO AMPULA.',
        batch: 'J25A043',
        manufactureDate: '04-2025',
        expiryDate: '04-2027',
        quantity: 229,
        unit: 'PZA',
      },
    ],
  },
  '293284063': {
    deliveryNumber: '293284063',
    orderNumber: '—',
    contractNumber: 'IB/1682/2025',
    supplyOrder: 'IMB-09-02-2026-09269525-U013',
    clues: 'DFIMB002674',
    plantCode: 'PISA_TEXCOCO',
    plantName: 'PiSA Texcoco',
    societyName: 'Laboratorios PISA S.A. de C.V.',
    clientType: 'BIENESTAR',
    clientName: 'IMSS BIENESTAR SERVICIOS PÚBLICOS DE SALUD',
    sapClientId: 'IMSSB22032024LAGO',
    destinationName: 'HOSPITAL GENERAL AJUSCO MEDIO "DRA. OBDULIA RODRIGUEZ RODRIGUEZ"',
    sapAddress: 'CALLE ENCINOS NO. 41 AMPLIACION MIGUEL HIDALGO 4TA SECCION TLALPAN DF 14250',
    deliveryDate: '2026-11-13',
    items: [
      {
        lineNumber: '000010',
        materialCode: '040.000.4060.00',
        description:
          'Midazolam. Solución Inyectable Cada ampolleta contiene Clorhidrato de midazolam equivalente a 50 mg de midazolam o Midazolam 50 mg Envase con 5 ampolletas con 10 ml.',
        batch: 'B26G305',
        manufactureDate: '31-08-2026',
        expiryDate: '31-08-2028',
        quantity: 290,
        unit: 'PZA',
      },
    ],
  },
  '0080412377': {
    deliveryNumber: '0080412377',
    orderNumber: '4500910001',
    contractNumber: 'IMSS-LIC-2026-0418',
    plantCode: 'PISA_TEXCOCO',
    plantName: 'PiSA Texcoco',
    societyName: 'PiSA Farmacéutica',
    clientType: 'IMSS',
    sapClientId: '0001004290',
    destinationName: 'HOSPITAL GENERAL REGIONAL NO. 196 IMSS ECATEPEC',
    sapAddress: 'Av. Central S/N, Ecatepec de Morelos, Edo. de México',
    deliveryDate: '2026-11-19',
    items: [
      {
        lineNumber: '000010',
        materialCode: '010.000.0104',
        description: 'Paracetamol 500 mg, caja con 10 tabletas',
        batch: 'L24K118',
        manufactureDate: '2025-03-10',
        expiryDate: '03/2028',
        quantity: 1200,
        unit: 'CAJ',
      },
      {
        lineNumber: '000020',
        materialCode: '010.000.3610',
        description: 'Solución glucosada al 5%, envase 1000 ml',
        batch: 'S25B042',
        manufactureDate: '2025-09-01',
        expiryDate: '09/2027',
        quantity: 640,
        unit: 'ENV',
      },
      {
        lineNumber: '000030',
        materialCode: '010.000.2304',
        description: 'Ceftriaxona 1 g, solución inyectable',
        batch: 'C25A207',
        manufactureDate: '2025-01-15',
        expiryDate: '2028-01-01',
        quantity: 300,
        unit: 'ENV',
      },
    ],
  },
  '0080412380': {
    deliveryNumber: '0080412380',
    orderNumber: '4500910012',
    contractNumber: 'IMSS-LIC-2026-0499',
    plantCode: 'PISA_TEXCOCO',
    plantName: 'PiSA Texcoco',
    societyName: 'PiSA Farmacéutica',
    clientType: 'IMSS',
    sapClientId: '0001004315',
    destinationName: 'ALMACÉN DELEGACIONAL IMSS ESTADO DE MÉXICO ORIENTE',
    sapAddress: 'Calle Poniente 146 No. 825, Col. Industrial Vallejo, CP 02300, CDMX',
    deliveryDate: '2026-11-19',
    items: [
      {
        lineNumber: '000010',
        materialCode: '010.000.3608',
        description: 'Cloruro de sodio al 0.9%, solución inyectable 500 ml',
        batch: 'N26C011',
        expiryDate: '06/2028',
        quantity: 2400,
        unit: 'ENV',
      },
      {
        lineNumber: '000020',
        materialCode: '010.000.5186',
        description: 'Omeprazol 40 mg, solución inyectable con diluyente',
        batch: 'O26D104',
        expiryDate: '11/2027',
        quantity: 850,
        unit: 'CAJ',
      },
    ],
  },
  '0080412385': {
    deliveryNumber: '0080412385',
    orderNumber: '4500910029',
    contractNumber: 'IMSS-LIC-2026-0520',
    plantCode: 'PISA_TEXCOCO',
    plantName: 'PiSA Texcoco',
    societyName: 'PiSA Farmacéutica',
    clientType: 'IMSS',
    sapClientId: '0001004401',
    destinationName: 'UMAE HOSPITAL DE ESPECIALIDADES CMN LA RAZA',
    sapAddress: 'Calz. Vallejo y Jacarandas S/N, Col. La Raza, Azcapotzalco, CP 02990, CDMX',
    deliveryDate: '2026-11-19',
    items: [
      {
        lineNumber: '000010',
        materialCode: '010.000.4241',
        description: 'Enoxaparina sódica 40 mg/0.4 ml, jeringa prellenada',
        batch: 'E26A089',
        expiryDate: '08/2027',
        quantity: 500,
        unit: 'CAJ',
      },
    ],
  },
  '0080412401': {
    deliveryNumber: '0080412401',
    orderNumber: '4500920110',
    contractNumber: 'BIENESTAR-CON-2026-118',
    plantCode: 'PISA_TEXCOCO',
    plantName: 'PiSA Texcoco',
    societyName: 'PiSA Farmacéutica',
    clientType: 'BIENESTAR',
    sapClientId: '0001005102',
    destinationName: 'ALMACÉN ESTATAL IMSS-BIENESTAR ESTADO DE MÉXICO',
    sapAddress: 'Carretera Toluca-México Km 42, Lerma, Edo. de México',
    deliveryDate: '2026-11-19',
    items: [
      {
        lineNumber: '000010',
        materialCode: '010.000.3614',
        description: 'Solución Hartmann (Ringer Lactato) 1000 ml',
        batch: 'H26E301',
        expiryDate: '05/2028',
        quantity: 1800,
        unit: 'ENV',
      },
      {
        lineNumber: '000020',
        materialCode: '010.000.1931',
        description: 'Ampicilina 500 mg, solución inyectable',
        batch: 'A26F112',
        expiryDate: '10/2027',
        quantity: 950,
        unit: 'ENV',
      },
      {
        lineNumber: '000030',
        materialCode: '010.000.0104',
        description: 'Paracetamol 500 mg, caja con 10 tabletas',
        batch: 'L24K118',
        expiryDate: '03/2028',
        quantity: 2000,
        unit: 'CAJ',
      },
    ],
  },
  '0080412405': {
    deliveryNumber: '0080412405',
    orderNumber: '4500920144',
    contractNumber: 'BIENESTAR-CON-2026-142',
    plantCode: 'PISA_TEXCOCO',
    plantName: 'PiSA Texcoco',
    societyName: 'PiSA Farmacéutica',
    clientType: 'BIENESTAR',
    sapClientId: '0001005199',
    destinationName: 'HOSPITAL GENERAL TEXCOCO BICENTENARIO (IMSS-BIENESTAR)',
    sapAddress: 'Av. Juárez Sur No. 402, Col. San Mateo, CP 56100, Texcoco, Edo. de México',
    deliveryDate: '2026-11-19',
    items: [
      {
        lineNumber: '000010',
        materialCode: '010.000.3609',
        description: 'Cloruro de sodio al 0.9%, solución inyectable 1000 ml',
        batch: 'N26G402',
        expiryDate: '07/2028',
        quantity: 1100,
        unit: 'ENV',
      },
      {
        lineNumber: '000020',
        materialCode: '010.000.3422',
        description: 'Ketorolaco trometamina 30 mg/1 ml, solución inyectable',
        batch: 'K26B077',
        expiryDate: '04/2028',
        quantity: 420,
        unit: 'CAJ',
      },
    ],
  },
  '0080412499': {
    deliveryNumber: '0080412499',
    orderNumber: '4500999999',
    contractNumber: 'IMSS-LIC-2026-0900',
    plantCode: 'PISA_TLAJOMULCO',
    plantName: 'PiSA Tlajomulco',
    societyName: 'PiSA Farmacéutica',
    clientType: 'IMSS',
    sapClientId: '0001009999',
    destinationName: 'HGR 46 GUADALAJARA',
    sapAddress: 'Av. Lázaro Cárdenas 1200, Guadalajara, Jal.',
    deliveryDate: '2026-11-19',
    items: [
      {
        lineNumber: '000010',
        materialCode: '010.000.0104',
        description: 'Paracetamol 500 mg',
        batch: 'L99Z001',
        expiryDate: '12/2028',
        quantity: 100,
        unit: 'CAJ',
      },
    ],
  },
};

export class MockSapProvider implements SapProvider {
  public readonly mode = 'mock' as const;

  async fetchRawDelivery(deliveryNumber: string, _correlationId?: string): Promise<unknown> {
    const cleaned = deliveryNumber.trim();
    const padded = /^\d+$/.test(cleaned) ? cleaned.padStart(10, '0') : cleaned;
    const hit = MOCK_DELIVERIES[cleaned] ?? MOCK_DELIVERIES[padded];
    if (!hit) {
      throw new NotFoundException(`No encontramos la entrega ${cleaned} en SAP.`);
    }
    return structuredClone(hit);
  }
}

const RETRYABLE_HTTP_STATUSES = new Set([502, 503, 504]);
const RETRY_DELAYS_MS = [200, 500];

function resolveMaxRetries(): number {
  const raw = process.env.SAP_MAX_RETRIES;
  if (raw === undefined || raw.trim() === '') return 2;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 2;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class CpiSapProvider implements SapProvider {
  public readonly mode = 'http' as const;

  private buildHeaders(correlationId: string): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Correlation-Id': correlationId,
    };

    const authType = (process.env.SAP_AUTH_TYPE || 'none').toLowerCase();
    if (authType === 'bearer' && process.env.SAP_AUTH_TOKEN) {
      headers.Authorization = `Bearer ${process.env.SAP_AUTH_TOKEN}`;
    } else if (authType === 'basic' && process.env.SAP_AUTH_USER) {
      const encoded = Buffer.from(
        `${process.env.SAP_AUTH_USER}:${process.env.SAP_AUTH_PASSWORD ?? ''}`,
      ).toString('base64');
      headers.Authorization = `Basic ${encoded}`;
    } else if (authType === 'apikey' && process.env.SAP_AUTH_TOKEN) {
      headers[process.env.SAP_API_KEY_HEADER || 'x-api-key'] = process.env.SAP_AUTH_TOKEN;
    }

    return headers;
  }

  async fetchRawDelivery(deliveryNumber: string, correlationId?: string): Promise<unknown> {
    const baseUrl = process.env.SAP_ENDPOINT_URL?.trim();
    if (!baseUrl) {
      throw new BadGatewayException('SAP_ENDPOINT_URL no está configurado en el servidor.');
    }

    const method = (process.env.SAP_HTTP_METHOD || 'GET').toUpperCase();
    const paramName = process.env.SAP_DELIVERY_PARAM || 'entrega';
    const parsedTimeout = Number(process.env.SAP_TIMEOUT_MS ?? 10000);
    const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 10000;
    const maxRetries = resolveMaxRetries();
    const resolvedCorrelationId = correlationId?.trim() || randomUUID();
    const headers = this.buildHeaders(resolvedCorrelationId);

    let url = baseUrl;
    let body: string | undefined;
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify({ [paramName]: deliveryNumber.trim() });
    } else {
      const sep = baseUrl.includes('?') ? '&' : '?';
      url = `${baseUrl}${sep}${encodeURIComponent(paramName)}=${encodeURIComponent(deliveryNumber.trim())}`;
    }

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      let response: Response;
      try {
        response = await fetch(url, {
          method,
          headers,
          body,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err: any) {
        const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
        if (attempt < maxRetries) {
          await sleep(RETRY_DELAYS_MS[attempt] ?? 500 * Math.pow(2, attempt - 1));
          continue;
        }
        if (isTimeout) {
          throw new GatewayTimeoutException(
            `El servicio de SAP tardó más de ${timeoutMs} ms al consultar la entrega ${deliveryNumber}.`,
          );
        }
        throw new BadGatewayException(
          `No fue posible conectar con el servicio de SAP (correlationId: ${resolvedCorrelationId}).`,
        );
      }

      if (response.status === 400) {
        await response.body?.cancel?.().catch(() => {});
        throw new BadRequestException(
          `Solicitud inválida a SAP para la entrega ${deliveryNumber} (correlationId: ${resolvedCorrelationId}).`,
        );
      }
      if (response.status === 401 || response.status === 403) {
        await response.body?.cancel?.().catch(() => {});
        throw new UnauthorizedException('Credenciales de integración SAP rechazadas.');
      }
      if (response.status === 404) {
        await response.body?.cancel?.().catch(() => {});
        throw new NotFoundException(`No encontramos la entrega ${deliveryNumber} en SAP.`);
      }

      if (RETRYABLE_HTTP_STATUSES.has(response.status)) {
        await response.body?.cancel?.().catch(() => {});
        if (attempt < maxRetries) {
          await sleep(RETRY_DELAYS_MS[attempt] ?? 500 * Math.pow(2, attempt - 1));
          continue;
        }
        throw new BadGatewayException(
          `Error HTTP ${response.status} al consultar SAP (correlationId: ${resolvedCorrelationId}).`,
        );
      }

      if (!response.ok) {
        await response.body?.cancel?.().catch(() => {});
        throw new BadGatewayException(
          `Error HTTP ${response.status} al consultar SAP (correlationId: ${resolvedCorrelationId}).`,
        );
      }

      return response.json();
    }

    throw new BadGatewayException(
      `No fue posible conectar con el servicio de SAP (correlationId: ${resolvedCorrelationId}).`,
    );
  }
}

export { CpiSapProvider as HttpSapProvider };
