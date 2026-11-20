import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataStoreService } from '../db/datastore.service';
import { RulesService } from '../rules/rules.service';
import { SapService } from '../sap/sap.service';
import { PrintService } from './print.service';

describe('PrintService & SapService (end-to-end en memoria)', () => {
  const originalSeedPassword = process.env.SEED_DEFAULT_PASSWORD;
  let db: DataStoreService;
  let sap: SapService;
  let printService: PrintService;
  let userId: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = ':memory:';
    process.env.SAP_PROVIDER = 'mock';
    process.env.SEED_DEFAULT_PASSWORD = 'test-only-seed-password';
    db = new DataStoreService();
    await db.onModuleInit();
    sap = new SapService(db, new RulesService());
    printService = new PrintService(sap, db);
    const user = await db.findUserByUsername('operador');
    userId = user!.id;
  });

  afterAll(async () => {
    await db.onModuleDestroy();
    if (originalSeedPassword === undefined) delete process.env.SEED_DEFAULT_PASSWORD;
    else process.env.SEED_DEFAULT_PASSWORD = originalSeedPassword;
  });

  it('sustituye domicilio SAP por direccion alterna cuando coincide sapClientId', async () => {
    const withOverride = await sap.getDelivery('0080412377');
    expect(withOverride.hasAlternateAddress).toBe(true);
    expect(withOverride.effectiveAddress).toContain('Puerta 3 Andén Farmacia');
    expect(withOverride.items[0].expiryDate).toBe('01/03/2028');

    const withoutOverride = await sap.getDelivery('0080412380');
    expect(withoutOverride.hasAlternateAddress).toBe(false);
    expect(withoutOverride.effectiveAddress).toBe(withoutOverride.sapAddress);
  });

  it('genera PDF individual real con pdfme, consolida lote multi-entrega y registra bitacora append-only', async () => {
    const single = await printService.generateSingle('0080412377', 'imss_acta_entrega', userId);
    expect(single.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(single.sha256).toHaveLength(64);
    expect(single.totalDocuments).toBe(1);

    // Lote con 1 entrega IMSS (2 docs) + 1 entrega Bienestar (2 docs) = 4 documentos consolidados
    const batch = await printService.generateBatch(['0080412377', '0080412401'], userId);
    expect(batch.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(batch.totalDocuments).toBe(4);
    expect(batch.buffer.length).toBeGreaterThan(single.buffer.length);

    const logs = await db.listPrintLogs({ delivery: '0080412401' });
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].username).toBe('operador');
    expect(logs[0].pdfSha256).toBe(batch.sha256);
    expect(logs[0].deliveryNumbers).toEqual(['0080412377', '0080412401']);
  });
});
