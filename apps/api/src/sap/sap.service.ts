import { Inject, Injectable, Optional } from '@nestjs/common';
import type { BatchLookupResponse, NormalizedDelivery } from '@pisa/shared';
import { DataStoreService } from '../db/datastore.service';
import { RulesService } from '../rules/rules.service';
import { getTemplatesForClient } from '../templates/template-registry';
import { mapSapResponseToDelivery } from './sap.mapper';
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

@Injectable()
export class SapService {
  private readonly provider: SapProvider;
  private readonly rawCache = new Map<string, CachedSapEntry>();

  constructor(
    @Inject(DataStoreService) private readonly db: DataStoreService,
    @Optional() @Inject(RulesService) private readonly rulesService?: RulesService,
  ) {
    const mode = (process.env.SAP_PROVIDER || 'mock').trim().toLowerCase();
    this.provider = mode === 'http' || mode === 'cpi' ? new CpiSapProvider() : new MockSapProvider();
  }

  get providerMode(): 'mock' | 'http' {
    return this.provider.mode;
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
      const mapped = mapSapResponseToDelivery(raw);

      // Siempre consultar direccion alterna fresca en DB aunque el crudo SAP venga de cache
      const alternate = mapped.sapClientId
        ? await this.db.findAddressBySapClientId(mapped.sapClientId)
        : null;

      const availableDocuments = this.rulesService
        ? this.rulesService.resolveForClient(mapped.clientType).documents
        : getTemplatesForClient(mapped.clientType);

      if (!cacheHit && ttlMs > 0 && cacheKey) {
        this.rawCache.set(cacheKey, { raw, expiresAt: Date.now() + ttlMs });
      }

      return {
        ...mapped,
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
