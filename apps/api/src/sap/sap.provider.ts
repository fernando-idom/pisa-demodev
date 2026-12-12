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
  // Entregas demo basadas en Catálogo de Etiquetas CAB Logistics 2026
  '293213562': {
    deliveryNumber: '293213562',
    orderNumber: '260457500',
    contractNumber: '012NEF001I03125-108-00 / SAI U250733',
    supplyOrder: '012NEF001I03125-108-00 / SAI U250733',
    plantCode: 'PISA_TEXCOCO',
    plantName: 'PiSA Texcoco',
    societyName: 'Laboratorios PISA, S.A. de C.V.',
    clientType: 'BIENESTAR',
    clientName: 'IMSS-BIENESTAR',
    sapClientId: 'IMSSB-XALAPA-01',
    destinationName: 'OPL IMSS BIENESTAR XALAPA',
    sapAddress: 'Carretera Xalapa-Veracruz Km 4.5, Xalapa, Veracruz',
    deliveryDate: '2026-11-20',
    items: [
      {
        lineNumber: '000010',
        materialCode: '010.000.4061.00',
        description:
          'CISATRACURIO BESILATO DE. SOLUCIÓN INYECTABLE CADA ML CONTIENE: BESILATO DE CISATRACURIO EQUIVALENTE A 2 MG DE CISATRACURIO ENVASE CON 1 AMPOLLETA CON 5 ML. FORMA FARMACÉUTICA: SOLUCIÓN',
        batch: 'B26A618',
        manufactureDate: '01/04/2026',
        expiryDate: '01/04/2028',
        quantity: 100,
        unit: 'PZA',
        storageCondition: 'Conservese a Temperatura Entre 2-8 °C',
        manufacturer: 'Laboratorios PISA, S.A. de C.V.',
      },
    ],
  },
  '293211387': {
    deliveryNumber: '293211387',
    orderNumber: '260457568',
    contractNumber: '012NEF001I03125-108-00 / SAI U250733',
    remissionNumber: '3708852',
    plantCode: 'PISA_TEXCOCO',
    plantName: 'PiSA Texcoco',
    societyName: 'Laboratorios PISA, S.A. de C.V.',
    clientType: 'IMSS',
    clientName: 'IMSS ORDINARIO OPL',
    sapClientId: 'IMSS-OPL-BCS-01',
    destinationName: 'ALMACÉN DELEGACIONAL EN BAJA CALIFORNIA SUR',
    sapAddress: 'CUAUHTÉMOC Y CARRANZA NO. 2415, COL. LA RINCONADA, C.P. 23040, LA PAZ, BAJA CALIFORNIA SUR',
    deliveryDate: '2026-11-20',
    items: [
      {
        lineNumber: '000010',
        materialCode: '060.125.0038',
        description:
          'BOLSAS. PARA ALIMENTACIÓN PARENTERAL PEDIÁTRICA DE 500 ML DE ETILVINIL ACETATO CON BURETA DE 150 ML GRADUADA PARA LLENADO DE LA BOLSA EN VOLÚMENES PRECISOS CON CÁPSULA DE INYECCIÓN PARA MEDICAMENTOS CON CONEXIÓN LUER LOCK PARA EL SISTEMA DE LLENADO CON PINZA PARA SELLADO HERMÉTICO',
        batch: '036624',
        manufactureDate: '04/03/2026',
        expiryDate: '04/03/2031',
        quantity: 12,
        unit: 'PZA',
        sanitaryReg: '420C93 SSA',
        storageCondition: 'CONSÉRVESE A NO MÁS DE 30°C',
        manufacturer: 'Laboratorios PISA, S.A. de C.V.',
      },
    ],
  },
  '293299101': {
    deliveryNumber: '293299101',
    orderNumber: '260991001',
    contractNumber: 'ISSSTE-CEN-2026-014',
    plantCode: 'PISA_TEXCOCO',
    plantName: 'PiSA Texcoco',
    societyName: 'LABORATORIOS PISA S.A. DE C.V.',
    clientType: 'ISSSTE',
    clientName: 'ISSSTE',
    sapClientId: 'ISSSTE-001',
    destinationName: 'ALMACÉN CENTRAL ISSSTE CDMX',
    sapAddress: 'Av. San Fernando No. 547, Tlalpan, CDMX',
    deliveryDate: '2026-11-20',
    items: [
      {
        lineNumber: '000010',
        materialCode: '010.000.5165.00',
        description: 'METFORMINA 850 MG, TABLETA.',
        batch: 'U26Y188',
        manufactureDate: '01/05/2026',
        expiryDate: '01/05/2028',
        quantity: 45,
        unit: 'PZA',
        sanitaryReg: '299M2000 SSA IV',
        storageCondition: 'CONSÉRVESE A NO MÁS DE 30°C.',
        manufacturer:
          'LABORATORIOS PISA, S.A. DE C.V. CARRETERA SAN ISIDRO MAZATEPEC No. 7000, EDIFICIOS A, B, C Y E. SANTA CRUZ DE LAS FLORES, C.P. 45640, TLAJOMULCO DE ZUÑIGA, JALISCO, MÉXICO',
        barcodeEan: '17501125167239',
      },
      {
        lineNumber: '000020',
        materialCode: '010.000.0476.00',
        description: 'METILPREDNISOLONA 500 MG, S.I.',
        batch: 'Z24J042',
        manufactureDate: '01/06/2024',
        expiryDate: '01/06/2026',
        quantity: 1,
        unit: 'PZA',
        sanitaryReg: '466M2002 SSA IV',
        storageCondition: 'CONSÉRVESE A NO MÁS DE 30°C. PROTÉJASE DE LA LUZ.',
        manufacturer:
          'LABORATORIOS PISA, S.A. DE C.V. CALLE 7 No. 1308, ZONA INDUSTRIAL, C.P. 44940, GUADALAJARA, JALISCO, MÉXICO.',
        barcodeEan: '17501125198035',
      },
    ],
  },
  '293299202': {
    deliveryNumber: '293299202',
    orderNumber: '260992002',
    contractNumber: 'OPD-HCG-2026-088',
    plantCode: 'PISA_TEXCOCO',
    plantName: 'PiSA Texcoco',
    societyName: 'LABORATORIOS PISA S.A. DE C.V.',
    clientType: 'OPD',
    clientName: 'OPD HOSPITAL CIVIL DE GUADALAJARA',
    sapClientId: 'OPD-HCG-01',
    destinationName: 'HOSPITAL CIVIL DE GUADALAJARA',
    sapAddress: 'Calle Hospital No. 278, Col. El Retiro, Guadalajara, Jal.',
    deliveryDate: '2026-11-20',
    items: [
      {
        lineNumber: '000010',
        materialCode: '2541241140',
        description:
          'EQUIPOS. PARA VENOCLISIS. SIN AGUJA ESTÉRILES DESECHABLES. NORMOGOTERO. MARCA PYMPSA PRESENTACION EQUIPO',
        batch: '026451',
        manufactureDate: '01/02/2026',
        expiryDate: '01/02/2031',
        quantity: 192,
        unit: 'PZA',
        sanitaryReg: '84828 SSA',
        manufacturer: 'LABORATORIOS PISA S.A. DE C.V.',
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
const MAX_SAP_RESPONSE_BYTES = 5 * 1024 * 1024;

function assertSafeSapUrl(rawUrl: string, label: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new BadGatewayException(`${label} no es una URL válida.`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new BadGatewayException(`${label} debe usar protocolo HTTP o HTTPS.`);
  }
  if (process.env.K_SERVICE && parsed.protocol !== 'https:') {
    throw new BadGatewayException(`${label} debe usar HTTPS en producción.`);
  }
  return rawUrl;
}

async function readBoundedJson(response: Response, label: string): Promise<any> {
  const lenHeader = response.headers?.get?.('content-length');
  if (lenHeader !== null && lenHeader !== undefined) {
    const contentLength = Number(lenHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_SAP_RESPONSE_BYTES) {
      await response.body?.cancel?.().catch(() => {});
      throw new BadGatewayException(`Respuesta de ${label} excede el tamaño máximo permitido.`);
    }
  }
  if (typeof response.text === 'function') {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_SAP_RESPONSE_BYTES) {
      throw new BadGatewayException(`Respuesta de ${label} excede el tamaño máximo permitido.`);
    }
    return JSON.parse(text);
  }
  return response.json();
}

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
  private cachedToken: { value: string; expiresAt: number } | null = null;

  private async fetchOAuthToken(timeoutMs: number): Promise<string> {
    if (this.cachedToken && this.cachedToken.expiresAt > Date.now()) {
      return this.cachedToken.value;
    }

    const rawTokenUrl = process.env.SAP_TOKEN_URL?.trim();
    const clientId = (process.env.SAP_CLIENT_ID ?? process.env.SAP_AUTH_USER)?.trim();
    const clientSecret = (process.env.SAP_CLIENT_SECRET ?? process.env.SAP_AUTH_PASSWORD)?.trim();
    if (!rawTokenUrl || !clientId || !clientSecret) {
      throw new BadGatewayException(
        'Configuración OAuth2 de SAP incompleta (SAP_TOKEN_URL, SAP_CLIENT_ID, SAP_CLIENT_SECRET).',
      );
    }

    const tokenUrl = assertSafeSapUrl(rawTokenUrl, 'SAP_TOKEN_URL');
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    let response: Response;
    try {
      response = await fetch(tokenUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${basic}`,
        },
        body: 'grant_type=client_credentials',
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err: any) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new GatewayTimeoutException(`El servidor OAuth2 de SAP tardó más de ${timeoutMs} ms.`);
      }
      throw new BadGatewayException('No fue posible conectar con el servidor OAuth2 de SAP.');
    }

    if (response.status === 401 || response.status === 403) {
      await response.body?.cancel?.().catch(() => {});
      throw new UnauthorizedException('Credenciales OAuth2 de SAP rechazadas.');
    }
    if (!response.ok) {
      await response.body?.cancel?.().catch(() => {});
      throw new BadGatewayException(`Error HTTP ${response.status} al obtener token OAuth2 de SAP.`);
    }

    const data = (await readBoundedJson(response, 'OAuth2 SAP')) as {
      access_token?: unknown;
      expires_in?: unknown;
    };
    if (typeof data?.access_token !== 'string' || !data.access_token) {
      throw new BadGatewayException('Respuesta OAuth2 de SAP sin access_token válido.');
    }

    const expiresIn = typeof data.expires_in === 'number' && Number.isFinite(data.expires_in) ? data.expires_in : 0;
    this.cachedToken = {
      value: data.access_token,
      expiresAt: Date.now() + Math.max(0, expiresIn - 30) * 1000,
    };
    return data.access_token;
  }

  private async buildHeaders(correlationId: string, timeoutMs: number): Promise<Record<string, string>> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Correlation-Id': correlationId,
    };

    const authType = (process.env.SAP_AUTH_TYPE || 'none').toLowerCase();
    if (authType === 'oauth2' || authType === 'client_credentials') {
      headers.Authorization = `Bearer ${await this.fetchOAuthToken(timeoutMs)}`;
    } else if (authType === 'bearer' && process.env.SAP_AUTH_TOKEN) {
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
    const rawBaseUrl = process.env.SAP_ENDPOINT_URL?.trim();
    if (!rawBaseUrl) {
      throw new BadGatewayException('SAP_ENDPOINT_URL no está configurado en el servidor.');
    }
    const baseUrl = assertSafeSapUrl(rawBaseUrl, 'SAP_ENDPOINT_URL');

    const method = (process.env.SAP_HTTP_METHOD || 'GET').toUpperCase();
    const paramName = process.env.SAP_DELIVERY_PARAM || 'entrega';
    const parsedTimeout = Number(process.env.SAP_TIMEOUT_MS ?? 10000);
    const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 10000;
    const maxRetries = resolveMaxRetries();
    const resolvedCorrelationId = correlationId?.trim() || randomUUID();
    const headers = await this.buildHeaders(resolvedCorrelationId, timeoutMs);

    let url = baseUrl;
    let body: string | undefined;
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      const cleaned = deliveryNumber.trim();
      body = JSON.stringify({ [paramName]: paramName === 'entregas' ? [cleaned] : cleaned });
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
          redirect: 'error',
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
        this.cachedToken = null;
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

      const payload = await readBoundedJson(response, 'SAP');
      if (payload && typeof payload === 'object' && Array.isArray((payload as any).entregas)) {
        const list = (payload as any).entregas as Array<Record<string, any>>;
        const target = deliveryNumber.trim().replace(/^0+/, '');
        const entry =
          list.find((e) => {
            const id = String(e?.entregaSalida ?? e?.entrega ?? e?.deliveryNumber ?? '').trim().replace(/^0+/, '');
            return id === target;
          }) ?? list[0];
        if (!entry) {
          throw new NotFoundException(`No encontramos la entrega ${deliveryNumber} en SAP.`);
        }
        if (String(entry.estado ?? '').toUpperCase() === 'ERROR') {
          const sapMsg = Array.isArray(entry.mensajes) ? String(entry.mensajes[0]?.mensaje ?? '').trim() : '';
          throw new NotFoundException(sapMsg || `No encontramos la entrega ${deliveryNumber} en SAP.`);
        }
        return entry;
      }
      return payload;
    }

    throw new BadGatewayException(
      `No fue posible conectar con el servicio de SAP (correlationId: ${resolvedCorrelationId}).`,
    );
  }
}

export { CpiSapProvider as HttpSapProvider };
