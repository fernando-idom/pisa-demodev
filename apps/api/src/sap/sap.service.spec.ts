import { BadRequestException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataStoreService } from '../db/datastore.service';
import type { CorrelatedRequest } from '../common/correlation.middleware';
import { DeliveriesController } from './deliveries.controller';
import { SapService } from './sap.service';

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalProvider = process.env.SAP_PROVIDER;
const originalService = process.env.K_SERVICE;

afterEach(() => {
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalProvider === undefined) delete process.env.SAP_PROVIDER;
  else process.env.SAP_PROVIDER = originalProvider;
  if (originalService === undefined) delete process.env.K_SERVICE;
  else process.env.K_SERVICE = originalService;
});

describe('SapService configuration', () => {
  it('requires an explicit, recognized provider on Cloud Run', () => {
    process.env.K_SERVICE = 'pisa-api';
    process.env.DATABASE_URL = 'postgresql://localhost:5432/pisa';
    delete process.env.SAP_PROVIDER;
    expect(() => new SapService(new DataStoreService())).toThrow(/SAP_PROVIDER.*Cloud Run/);

    process.env.SAP_PROVIDER = 'cp1';
    expect(() => new SapService(new DataStoreService())).toThrow(/SAP_PROVIDER.*Cloud Run/);
  });

  it('accepts mock and CPI providers on Cloud Run', () => {
    process.env.K_SERVICE = 'pisa-api';
    process.env.DATABASE_URL = 'postgresql://localhost:5432/pisa';
    process.env.SAP_PROVIDER = 'mock';
    expect(new SapService(new DataStoreService()).providerMode).toBe('mock');

    process.env.SAP_PROVIDER = 'cpi';
    expect(new SapService(new DataStoreService()).providerMode).toBe('http');
  });

  it('keeps mock as the local default', () => {
    delete process.env.K_SERVICE;
    delete process.env.SAP_PROVIDER;
    expect(new SapService(new DataStoreService()).providerMode).toBe('mock');
  });

  it('auto-registers an unknown SAP center coming from CPI with default representative', async () => {
    const originalFetch = globalThis.fetch;
    const originalEndpoint = process.env.SAP_ENDPOINT_URL;
    const originalMethod = process.env.SAP_HTTP_METHOD;
    const originalParam = process.env.SAP_DELIVERY_PARAM;
    const originalAuth = process.env.SAP_AUTH_TYPE;

    process.env.SAP_PROVIDER = 'cpi';
    process.env.SAP_ENDPOINT_URL = 'https://cpi.pisa.test/http/pisa/entregas';
    process.env.SAP_HTTP_METHOD = 'POST';
    process.env.SAP_DELIVERY_PARAM = 'entregas';
    process.env.SAP_AUTH_TYPE = 'none';

    globalThis.fetch = vi.fn<typeof fetch>().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        totalSolicitadas: 1,
        totalEncontradas: 1,
        entregas: [
          {
            entregaSalida: '0290002906',
            estado: 'OK',
            cluesDestino: 'INSTITUTO',
            nombreEstablecimiento: 'MEXICANO DEL SEGURO SOCIA',
            direccion: 'AV REFORMA 476',
            posiciones: [
              { posicion: '000010', ordenSuministro: 'TEST', clave: '010.0000.prueba', descripcion: 'DESC', lote: '', cantidad: 1, unidadMedida: 'PZA', centro: 'DF08' },
            ],
          },
        ],
      }),
    } as Response);

    const dn16 = { code: 'DN16', name: 'Texcoco', societyName: 'PISA', erpSystem: 'ECC' as const, representativeId: 'rep-leg-01', updatedAt: '' };
    const createdCenter = { code: 'DF08', name: 'Centro SAP DF08', societyName: 'PISA', erpSystem: 'ECC' as const, representativeId: 'rep-leg-01', updatedAt: '' };
    const mockDb = {
      listCenters: vi.fn().mockResolvedValue([dn16]),
      createCenter: vi.fn().mockResolvedValue(createdCenter),
      findAddressBySapClientId: vi.fn().mockResolvedValue(null),
      findRemissionByDeliveryNumber: vi.fn().mockResolvedValue(null),
    } as unknown as DataStoreService;

    try {
      const service = new SapService(mockDb);
      const delivery = await service.getDelivery('0290002906');
      expect(delivery.plantCode).toBe('DF08');
      expect(delivery.clientType).toBe('IMSS');
      expect(mockDb.createCenter).toHaveBeenCalledWith({
        code: 'DF08',
        name: 'Centro SAP DF08',
        societyName: 'PISA',
        erpSystem: 'ECC',
        representativeId: 'rep-leg-01',
      });
    } finally {
      globalThis.fetch = originalFetch;
      if (originalEndpoint === undefined) delete process.env.SAP_ENDPOINT_URL;
      else process.env.SAP_ENDPOINT_URL = originalEndpoint;
      if (originalMethod === undefined) delete process.env.SAP_HTTP_METHOD;
      else process.env.SAP_HTTP_METHOD = originalMethod;
      if (originalParam === undefined) delete process.env.SAP_DELIVERY_PARAM;
      else process.env.SAP_DELIVERY_PARAM = originalParam;
      if (originalAuth === undefined) delete process.env.SAP_AUTH_TYPE;
      else process.env.SAP_AUTH_TYPE = originalAuth;
      vi.restoreAllMocks();
    }
  });

  it('bounds rawCache at 500 entries and DeliveriesController rejects malformed delivery numbers', async () => {
    delete process.env.K_SERVICE;
    delete process.env.SAP_PROVIDER;
    process.env.SAP_CACHE_TTL_MS = '60000';

    const mockDb = {
      listCenters: vi.fn().mockResolvedValue([]),
      findAddressBySapClientId: vi.fn().mockResolvedValue(null),
      findRemissionByDeliveryNumber: vi.fn().mockResolvedValue(null),
    } as unknown as DataStoreService;

    const service = new SapService(mockDb);
    service['provider'].fetchRawDelivery = async (deliveryNumber: string) => ({
      deliveryNumber,
      plantCode: 'PISA_TEXCOCO',
      clientType: 'IMSS',
      destinationName: 'ALMACEN TEST',
      sapAddress: 'Calle 1',
      items: [
        {
          lineNumber: '000010',
          materialCode: '010.000.0104',
          description: 'Paracetamol',
          batch: 'L1',
          expiryDate: '05/2028',
          quantity: 10,
          unit: 'CAJ',
        },
      ],
    });

    for (let i = 0; i < 520; i++) {
      await service.getDelivery(`2932${String(i).padStart(5, '0')}`);
    }
    expect(service['rawCache'].size).toBeLessThanOrEqual(500);

    const controller = new DeliveriesController(service);
    const req = { correlationId: 'corr-1' } as CorrelatedRequest;
    await expect(controller.getOne('../etc/passwd', req)).rejects.toThrow(BadRequestException);
    await expect(controller.getForMarbete('bad value', req)).rejects.toThrow(BadRequestException);
    await expect(controller.deleteRemission('x'.repeat(33), req)).rejects.toThrow(BadRequestException);
  });
});
