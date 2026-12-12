import { PDFDocument } from '@pdfme/pdf-lib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DataStoreService } from '../db/datastore.service';
import { RulesService } from '../rules/rules.service';
import { SapService } from '../sap/sap.service';
import { isOpdCuliacan, sanitizeCode128 } from '@pisa/shared';
import { buildIsssteCode128, formatIsssteDate } from './marbete-pdf';
import { PrintService } from './print.service';

describe('Marbetes PDF & SAP lookup', () => {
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

  it('formatea caducidad ISSSTE forzando día 01 y construye Code 128 compuesto', () => {
    expect(formatIsssteDate('15/05/2028', true)).toBe('2028 05 01');
    expect(buildIsssteCode128('U26Y188', '01/05/2026', '15/05/2028', 45, true)).toBe(
      'U26Y188 20260501202805010045',
    );
    expect(sanitizeCode128('LÓTÉ\n123')).toBe('LT123');
    expect(sanitizeCode128('   ')).toBe('000000000000');
  });

  it('genera PDF de 3 etiquetas 4×6 pulgadas para 3 copias ISSSTE y cubre los 5 formatos del catálogo', async () => {
    const issste = await sap.getDeliveryForMarbete('293299101');
    expect(issste.clientType).toBe('ISSSTE');
    expect(issste.suggestedFormat).toBe('issste');

    const res = await printService.generateMarbetes(
      {
        deliveryNumber: '293299101',
        format: 'issste',
        variant: 'PISA',
        items: [{ lineNumber: '000010', copies: 3, piecesPerLabel: 45, expiryDay01: true }],
      },
      userId,
    );
    expect(res.totalDocuments).toBe(3);
    const doc = await PDFDocument.load(res.buffer);
    expect(doc.getPageCount()).toBe(3);
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBeCloseTo(6 * 72, 1);
    expect(height).toBeCloseTo(4 * 72, 1);

    const formats: Array<{ delivery: string; format: 'imss_bienestar' | 'imss_resto' | 'opl_imss' | 'opd_colectiva'; variant?: string }> = [
      { delivery: '293213562', format: 'imss_bienestar' },
      { delivery: '293286004', format: 'imss_resto', variant: 'LOTE_BARCODE' },
      { delivery: '293211387', format: 'opl_imss', variant: 'SECO_HUEHUETOCA' },
      { delivery: '293299202', format: 'opd_colectiva' },
    ];

    for (const f of formats) {
      const d = await sap.getDeliveryForMarbete(f.delivery);
      const out = await printService.generateMarbetes(
        {
          deliveryNumber: f.delivery,
          format: f.format,
          variant: f.variant,
          items: [{ lineNumber: d.items[0].lineNumber, copies: 1, piecesPerLabel: d.items[0].quantity }],
        },
        userId,
      );
      expect(out.buffer.byteLength).toBeGreaterThan(1000);
    }
  });

  it('valida reglas de negocio por cliente, modalidad OPL/Directo, RESTO y OPD Culiacán', async () => {
    const imssResto = await sap.getDeliveryForMarbete('293286004');
    const imssOpl = await sap.getDeliveryForMarbete('293211387');
    expect(imssResto.suggestedFormat).toBe('imss_resto');
    expect(imssOpl.suggestedFormat).toBe('opl_imss');

    await expect(
      printService.generateMarbetes(
        {
          deliveryNumber: '293213562',
          format: 'issste',
          variant: 'PISA',
          items: [{ lineNumber: '000010', copies: 1, piecesPerLabel: 100 }],
        },
        userId,
      ),
    ).rejects.toThrow(/no aplica para el cliente BIENESTAR/i);

    await expect(
      printService.generateMarbetes(
        {
          deliveryNumber: '293299101',
          format: 'imss_bienestar',
          items: [{ lineNumber: '000010', copies: 1, piecesPerLabel: 45 }],
        },
        userId,
      ),
    ).rejects.toThrow(/no aplica para el cliente ISSSTE/i);

    await expect(
      printService.generateMarbetes(
        {
          deliveryNumber: '293286004',
          format: 'issste',
          items: [{ lineNumber: '000010', copies: 1, piecesPerLabel: 229 }],
        },
        userId,
      ),
    ).rejects.toThrow(/no aplica para el cliente IMSS/i);

    const imssAsOpl = await printService.generateMarbetes(
      {
        deliveryNumber: '293286004',
        format: 'opl_imss',
        variant: 'SECO_HUEHUETOCA',
        items: [{ lineNumber: '000010', copies: 1, piecesPerLabel: 229 }],
      },
      userId,
    );
    expect(imssAsOpl.totalDocuments).toBe(1);

    await expect(
      printService.generateMarbetes(
        {
          deliveryNumber: '293299101',
          format: 'issste',
          variant: 'PISA',
          items: [{ lineNumber: '000010', copies: 1, piecesPerLabel: 45, isResto: true }],
        },
        userId,
      ),
    ).rejects.toThrow(/RESTO solo aplica/i);

    await expect(
      printService.generateMarbetes(
        {
          deliveryNumber: '293213562',
          format: 'imss_bienestar',
          variant: 'OPL',
          items: [{ lineNumber: '000010', copies: 1, piecesPerLabel: 2, isResto: true }],
        },
        userId,
      ),
    ).rejects.toThrow(/RESTO solo aplica/i);

    await expect(
      printService.generateMarbetes(
        {
          deliveryNumber: '293213562',
          format: 'imss_bienestar',
          items: [{ lineNumber: '000010', copies: 1, piecesPerLabel: 2, isResto: true }],
        },
        userId,
      ),
    ).rejects.toThrow(/RESTO solo aplica/i);

    const bienestarDirectoResto = await printService.generateMarbetes(
      {
        deliveryNumber: '293284063',
        format: 'imss_bienestar',
        variant: 'DIRECTO',
        items: [{ lineNumber: '000010', copies: 1, piecesPerLabel: 2, isResto: true }],
      },
      userId,
    );
    expect(bienestarDirectoResto.totalDocuments).toBe(1);

    const opdBase = await sap.getDeliveryForMarbete('293299202');
    expect(isOpdCuliacan('OPD HOSPITAL CIVIL DE CULIACAN')).toBe(true);
    vi.spyOn(sap, 'getDeliveryForMarbete').mockResolvedValueOnce({
      ...opdBase,
      destinationName: 'OPD HOSPITAL CIVIL DE CULIACAN',
      effectiveAddress: 'Culiacán, Sinaloa',
    });
    await expect(
      printService.generateMarbetes(
        {
          deliveryNumber: '293299202',
          format: 'opd_colectiva',
          items: [{ lineNumber: '000010', copies: 1, piecesPerLabel: 10 }],
        },
        userId,
      ),
    ).rejects.toThrow(/Culiacán/i);
  });
});
