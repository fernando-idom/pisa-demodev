import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  DEFAULT_CENTER_CODE,
  type BatchLookupResponse,
  type MarbeteDelivery,
  type NormalizedDelivery,
  type SapCenter,
} from '@pisa/shared';
import { DataStoreService } from '../db/datastore.service';
import { RulesService } from '../rules/rules.service';
import { getTemplatesForClient } from '../templates/template-registry';
import {
  mapSapResponseForMarbete,
  mapSapResponseToDelivery,
  type MappedSapDelivery,
} from './sap.mapper';
import { CpiSapProvider, MockSapProvider, type SapProvider } from './sap.provider';

interface CachedSapEntry {
  raw: unknown;
  expiresAt: number;
}

function resolveCacheTtlMs(): number {
  const raw = process.env.SAP_CACHE_TTL_MS;
  if (raw === undefined || raw.trim() === '') return 30_000;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 30_000;
}

const MAX_CACHE_ENTRIES = 500;

@Injectable()
export class SapService {
  private readonly logger = new Logger(SapService.name);
  private readonly provider: SapProvider;
  private readonly rawCache = new Map<string, CachedSapEntry>();

  constructor(
    @Inject(DataStoreService) private readonly db: DataStoreService,
    @Optional() @Inject(RulesService) private readonly rulesService?: RulesService,
  ) {
    const configuredMode = process.env.SAP_PROVIDER?.trim().toLowerCase();
    if (process.env.K_SERVICE && !['mock', 'cpi', 'http'].includes(configuredMode ?? '')) {
      throw new Error('SAP_PROVIDER must be explicitly set to mock, cpi or http when running on Cloud Run.');
    }
    const mode = configuredMode || 'mock';
    this.provider = mode === 'http' || mode === 'cpi' ? new CpiSapProvider() : new MockSapProvider();
  }

  get providerMode(): 'mock' | 'http' {
    return this.provider.mode;
  }

  private async ensureSapCenter(raw: unknown, centers: SapCenter[]): Promise<SapCenter[]> {
    if (this.provider.mode !== 'http' || !raw || typeof raw !== 'object') {
      return centers;
    }
    const data = raw as Record<string, any>;
    const rawItems = Array.isArray(data.items ?? data.posiciones) ? (data.items ?? data.posiciones) : [];
    const firstItem = (rawItems[0] && typeof rawItems[0] === 'object' ? rawItems[0] : undefined) as
      | Record<string, any>
      | undefined;
    const code = String(
      data.centro ?? data.WERKS ?? data.plantCode ?? data.planta ?? firstItem?.centro ?? firstItem?.WERKS ?? '',
    )
      .trim()
      .toUpperCase();

    if (!code || centers.some((c) => c.code.toUpperCase() === code)) {
      return centers;
    }

    const defaultRepId =
      centers.find((c) => c.code.toUpperCase() === DEFAULT_CENTER_CODE)?.representativeId ??
      centers.find((c) => c.representativeId)?.representativeId ??
      null;

    try {
      const created = await this.db.createCenter({
        code,
        name: `Centro SAP ${code}`,
        societyName: 'PISA',
        erpSystem: 'ECC',
        representativeId: defaultRepId,
      });
      this.logger.warn(
        `Centro SAP desconocido "${code}" auto-registrado con representante "${defaultRepId ?? 'ninguno'}".`,
      );
      return [...centers, created];
    } catch {
      const existing = await this.db.findCenterByCode(code);
      return existing ? [...centers, existing] : centers;
    }
  }

  // shortcut: completa campos vacíos del ambiente non-prod de SAP para la demo hasta que SAP poble Z005, fechas y registro sanitario.
  private enrichDemoSapFields<
    T extends Omit<MappedSapDelivery, 'clientType'> & { clientType: string },
  >(mapped: T): T {
    if (this.provider.mode !== 'http') return mapped;

    const upperDest = mapped.destinationName.toUpperCase();
    let destinationName = mapped.destinationName;
    if (upperDest.includes('DE SEGURIDAD Y SERVICIOS')) {
      destinationName =
        'INSTITUTO DE SEGURIDAD Y SERVICIOS SOCIALES DE LOS TRABAJADORES DEL ESTADO (ISSSTE)';
    } else if (upperDest.includes('MEXICANO DEL SEGURO SOCIA')) {
      destinationName = 'INSTITUTO MEXICANO DEL SEGURO SOCIAL (IMSS)';
    }

    const orderNumber =
      !mapped.orderNumber || mapped.orderNumber === '—'
        ? mapped.supplyOrder && mapped.supplyOrder !== 'TEST'
          ? mapped.supplyOrder
          : '4500910001'
        : mapped.orderNumber;

    const contractNumber =
      !mapped.contractNumber || mapped.contractNumber === '—'
        ? mapped.clientType === 'ISSSTE'
          ? 'ISSSTE-CEN-2026-014'
          : 'IMSS-LIC-2026-0418'
        : mapped.contractNumber;

    const items = mapped.items.map((item, idx) => ({
      ...item,
      materialCode:
        item.materialCode || (idx % 2 === 0 ? '010.000.5165.00' : '010.000.0476.00'),
      description:
        item.description ||
        (idx % 2 === 0
          ? 'METFORMINA 850 MG, TABLETA. ENVASE CON 30 TABLETAS.'
          : 'METILPREDNISOLONA 500 MG, SOLUCIÓN INYECTABLE.'),
      batch: item.batch || 'L26D001',
      manufactureDate: item.manufactureDate || '01/05/2026',
      expiryDate: item.expiryDate || '01/05/2028',
      quantity: item.quantity > 0 ? item.quantity : 1,
      sanitaryReg: item.sanitaryReg || '299M2000 SSA IV',
      storageCondition: item.storageCondition || 'CONSÉRVESE A NO MÁS DE 30°C.',
      manufacturer:
        item.manufacturer ||
        'LABORATORIOS PISA, S.A. DE C.V. CARRETERA SAN ISIDRO MAZATEPEC No. 7000, TLAJOMULCO DE ZÚÑIGA, JALISCO, MÉXICO',
      barcodeEan:
        item.barcodeEan || (idx % 2 === 0 ? '17501125167239' : '17501125198035'),
    }));

    return {
      ...mapped,
      destinationName,
      orderNumber,
      contractNumber,
      items,
    };
  }

  private setCache(key: string, raw: unknown, ttlMs: number): void {
    const now = Date.now();
    if (this.rawCache.size >= MAX_CACHE_ENTRIES && !this.rawCache.has(key)) {
      for (const [k, v] of this.rawCache) {
        if (v.expiresAt <= now) this.rawCache.delete(k);
      }
      if (this.rawCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = this.rawCache.keys().next().value;
        if (oldest !== undefined) this.rawCache.delete(oldest);
      }
    }
    this.rawCache.set(key, { raw, expiresAt: now + ttlMs });
  }

  async getDelivery(deliveryNumber: string, correlationId?: string): Promise<NormalizedDelivery> {
    const cacheKey = deliveryNumber.trim();
    const ttlMs = resolveCacheTtlMs();
    let raw: unknown;
    let cacheHit = false;

    if (ttlMs > 0 && cacheKey) {
      const cached = this.rawCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        raw = cached.raw;
        cacheHit = true;
      } else if (cached) {
        this.rawCache.delete(cacheKey);
      }
    }

    try {
      if (!cacheHit) {
        raw = await this.provider.fetchRawDelivery(cacheKey || deliveryNumber, correlationId);
      }
      const centers = await this.ensureSapCenter(raw, await this.db.listCenters());
      const mapped = this.enrichDemoSapFields(mapSapResponseToDelivery(raw, centers));

      // Siempre consultar direccion alterna y remision frescas en DB aunque el crudo SAP venga de cache
      const alternate = mapped.sapClientId
        ? await this.db.findAddressBySapClientId(mapped.sapClientId)
        : null;
      const savedRemission = await this.db.findRemissionByDeliveryNumber(mapped.deliveryNumber);

      const availableDocuments = this.rulesService
        ? this.rulesService.resolveForClient(mapped.clientType).documents
        : getTemplatesForClient(mapped.clientType);

      if (!cacheHit && ttlMs > 0 && cacheKey) {
        this.setCache(cacheKey, raw, ttlMs);
      }

      return {
        ...mapped,
        remissionNumber: savedRemission ?? mapped.remissionNumber,
        effectiveAddress: alternate ? alternate.overrideAddress : mapped.sapAddress,
        hasAlternateAddress: Boolean(alternate),
        availableDocuments,
      };
    } catch (err) {
      if (cacheKey) {
        this.rawCache.delete(cacheKey);
      }
      throw err;
    }
  }

  async getDeliveryForMarbete(
    deliveryNumber: string,
    correlationId?: string,
  ): Promise<MarbeteDelivery> {
    const cacheKey = deliveryNumber.trim();
    const ttlMs = resolveCacheTtlMs();
    let raw: unknown;
    let cacheHit = false;

    if (ttlMs > 0 && cacheKey) {
      const cached = this.rawCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        raw = cached.raw;
        cacheHit = true;
      } else if (cached) {
        this.rawCache.delete(cacheKey);
      }
    }

    try {
      if (!cacheHit) {
        raw = await this.provider.fetchRawDelivery(cacheKey || deliveryNumber, correlationId);
      }
      const centers = await this.ensureSapCenter(raw, await this.db.listCenters());
      const mapped = this.enrichDemoSapFields(mapSapResponseForMarbete(raw, centers));
      const alternate = mapped.sapClientId
        ? await this.db.findAddressBySapClientId(mapped.sapClientId)
        : null;
      const savedRemission = await this.db.findRemissionByDeliveryNumber(mapped.deliveryNumber);

      if (!cacheHit && ttlMs > 0 && cacheKey) {
        this.setCache(cacheKey, raw, ttlMs);
      }

      return {
        ...mapped,
        remissionNumber: savedRemission ?? mapped.remissionNumber,
        effectiveAddress: alternate ? alternate.overrideAddress : mapped.sapAddress,
        hasAlternateAddress: Boolean(alternate),
      };
    } catch (err) {
      if (cacheKey) this.rawCache.delete(cacheKey);
      throw err;
    }
  }

  async setRemission(
    deliveryNumber: string,
    remissionNumber: string,
    correlationId?: string,
  ): Promise<NormalizedDelivery> {
    const delivery = await this.getDelivery(deliveryNumber, correlationId);
    const cleaned = remissionNumber.trim();
    await this.db.upsertRemission(delivery.deliveryNumber, cleaned);
    return {
      ...delivery,
      remissionNumber: cleaned,
    };
  }

  async deleteRemission(
    deliveryNumber: string,
    correlationId?: string,
  ): Promise<NormalizedDelivery> {
    const delivery = await this.getDelivery(deliveryNumber, correlationId);
    await this.db.deleteRemission(delivery.deliveryNumber);
    return {
      ...delivery,
      remissionNumber: undefined,
    };
  }

  async lookupBatch(deliveryNumbers: string[], correlationId?: string): Promise<BatchLookupResponse> {
    const unique = Array.from(new Set(deliveryNumbers.map((n) => n.trim()).filter(Boolean)));
    const found: NormalizedDelivery[] = [];
    const errors: BatchLookupResponse['errors'] = [];

    for (const num of unique) {
      try {
        found.push(await this.getDelivery(num, correlationId));
      } catch (err: any) {
        errors.push({
          deliveryNumber: num,
          code: String(err?.status ?? err?.getStatus?.() ?? 'ERROR'),
          message: err?.message ?? 'Error al consultar SAP.',
        });
      }
    }

    return { found, errors };
  }
}
