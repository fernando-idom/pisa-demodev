import { PDFDocument } from '@pdfme/pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataStoreService } from '../db/datastore.service';
import { RulesService } from '../rules/rules.service';
import { SapService } from '../sap/sap.service';
import {
  buildPdfmeInput,
  calculateShelfLifeMonths,
  formatBienestarClave,
  formatBienestarMonthDate,
  formatBienestarWeekdayDate,
  formatImssClave,
  formatImssLongDate,
  formatImssMonthYear,
  formatImssShortDate,
} from '../templates/template-registry';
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

  it('formatea campos IMSS y genera un PDF único de 3 hojas (ZCV1, ZCC1, ZCV6) para la entrega 293286004', async () => {
    expect(formatImssClave('010.000.5291.00')).toBe('010 000 5291 00');
    expect(formatImssMonthYear('01/04/2027')).toBe('04-2027');
    expect(formatImssMonthYear('2025-04-01')).toBe('04-2025');
    expect(formatImssShortDate('17/11/2026')).toBe('17-11-2026');
    expect(formatImssLongDate('17/11/2026')).toBe('17 de Noviembre del 2026');

    const delivery = await sap.getDelivery('293286004');
    const rep = await db.getRepresentativeForCenter(delivery.plantCode);
    expect(rep).not.toBeNull();

    const input = buildPdfmeInput('imss_cartas_entrega', delivery, rep!);
    expect(input.zcv1_subjectLine).toBe('ASUNTO: CARTA DE VICIOS OCULTOS');
    expect(input.zcv1_placeAndDate).toBe('Guadalajara, Jal., a 17-11-2026');
    expect(input.zcv1_orderRefBlock).toBe('274674493');
    expect(JSON.parse(input.zcv1_itemsTable)).toEqual([
      [
        '010 000 5291 00',
        'MEROPENEM SOLUCION INYECTABLE CADA FRASCO AMPULA CON POLVO CONTIENE: MEROPENEM TRIHIDRATADO EQUIVALENTE A 500 MG DE MEROPENEM. ENVASE CON 1 FRASCO AMPULA.',
        'J25A043',
        '229.00',
        '04-2025',
        '04-2027',
      ],
    ]);
    expect(input.zcc1_subjectLine).toBe('ASUNTO: CARTA COMPROMISO DE CANJE');
    expect(input.zcc1_expiryNoteTitle).toBe('*Producto con Caducidad Menor a 12 Meses');
    expect(input.zcv6_docTitle).toBe('CARTA GARANTÍA');
    expect(input.zcv6_longDate).toBe('17 de Noviembre del 2026');

    const result = await printService.generateSingle('293286004', 'imss_cartas_entrega', userId);
    expect(result.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(result.sha256).toHaveLength(64);
    expect(result.totalDocuments).toBe(1);

    const pdfDoc = await PDFDocument.load(result.buffer);
    expect(pdfDoc.getPageCount()).toBe(3);
  });

  it('bloquea impresion Bienestar sin orden de remision, la guarda e inyecta en las 3 hojas de 293284063', async () => {
    expect(formatBienestarClave('040 000 4060 00')).toBe('040.000.4060.00');
    expect(formatBienestarWeekdayDate('13/11/2026')).toBe('viernes, 13 de noviembre de 2026');
    expect(formatBienestarMonthDate('24/02/2026')).toBe('24 febrero 2026');
    expect(calculateShelfLifeMonths('24/02/2026', '01/03/2027')).toBe(12);

    await expect(
      printService.generateSingle('293284063', 'bienestar_cartas_entrega', userId),
    ).rejects.toThrow(/orden de remisión/i);

    const updated = await sap.setRemission('293284063', '1214124319');
    expect(updated.remissionNumber).toBe('1214124319');

    const rep = await db.getRepresentativeForCenter(updated.plantCode);
    expect(rep).not.toBeNull();
    const input = buildPdfmeInput('bienestar_cartas_entrega', updated, rep!);
    expect(input.zcv7_docTitle).toBe('CARTA GARANTÍA CONTRA DEFECTOS Y/O VICIOS OCULTOS');
    expect(input.zcv7_placeAndDate).toBe('Guadalajara, Jal., a viernes, 13 de noviembre de 2026');
    expect(JSON.parse(input.zcv7_itemsTable)).toEqual([
      [
        'IB/1682/2025',
        'IMB-09-02-2026-09269525-U013',
        '1214124319',
        'B26G305',
        '31-08-2026',
        '31-08-2028',
        '290',
      ],
    ]);
    expect(input.odl_docTitle).toBe(
      'CARTA GARANTÍA CONTRA DEFECTOS DE FABRICACIÓN Y OTROS VICIOS OCULTOS',
    );
    expect(JSON.parse(input.odl_itemsTable)[1]).toEqual(['REMISIÓN', '1214124319']);
    expect(JSON.parse(input.opl_tableTop)[1]).toEqual(['Orden de\nremisión', '1214124319']);
    expect(input.opl_docTitle).toBe('CARTA COMPROMISO CANJE POR CORTA CADUCIDAD');
    expect(input.opl_placeAndDate).toBe('Guadalajara, Jal. a 13 noviembre 2026');

    const result = await printService.generateSingle(
      '293284063',
      'bienestar_cartas_entrega',
      userId,
    );
    expect(result.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(result.sha256).toHaveLength(64);
    expect(result.totalDocuments).toBe(1);

    const pdfDoc = await PDFDocument.load(result.buffer);
    expect(pdfDoc.getPageCount()).toBe(3);

    const cleared = await sap.deleteRemission('293284063');
    expect(cleared.remissionNumber).toBeUndefined();
    await expect(
      printService.generateSingle('293284063', 'bienestar_cartas_entrega', userId),
    ).rejects.toThrow(/orden de remisión/i);
  });

  it('consolida lote multi-entrega y registra bitacora append-only', async () => {
    const single = await printService.generateSingle('0080412377', 'imss_cartas_entrega', userId);
    expect(single.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    await expect(
      printService.generateBatch(['0080412377', '0080412401'], userId),
    ).rejects.toThrow(/orden de remisión/i);

    await sap.setRemission('0080412401', '3516649005');

    // Lote con 1 entrega IMSS (1 formato 3 hojas) + 1 entrega Bienestar (1 formato 3 hojas) = 2 documentos consolidados
    const batch = await printService.generateBatch(['0080412377', '0080412401'], userId);
    expect(batch.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(batch.totalDocuments).toBe(2);
    expect(batch.buffer.length).toBeGreaterThan(single.buffer.length);

    const pdfDoc = await PDFDocument.load(batch.buffer);
    expect(pdfDoc.getPageCount()).toBe(6);

    const logs = await db.listPrintLogs({ delivery: '0080412401' });
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].username).toBe('operador');
    expect(logs[0].pdfSha256).toBe(batch.sha256);
    expect(logs[0].deliveryNumbers).toEqual(['0080412377', '0080412401']);
  });

  it('usa el representante del centro de la entrega y rechaza impresion si el centro no tiene titular', async () => {
    await db.createCenter({
      code: 'AG01',
      name: 'Almacén General Nuevo',
      societyName: 'AMSA',
      erpSystem: 'S/4HANA',
      representativeId: null,
    });
    const originalFetch = sap['provider'].fetchRawDelivery;
    let mockCenter = '1093';
    sap['provider'].fetchRawDelivery = async (deliveryNumber: string) => ({
      deliveryNumber,
      centro: mockCenter,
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

    try {
      const ok1093 = await printService.generateSingle('293200002', 'imss_cartas_entrega', userId);
      expect(ok1093.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');

      mockCenter = 'AG01';
      await expect(
        printService.generateSingle('293200001', 'imss_cartas_entrega', userId),
      ).rejects.toThrow(/centro AG01 no tiene representante legal asignado/i);

      await db.assignCenterRepresentative('AG01', 'rep-leg-03');
      const okAg01 = await printService.generateSingle('293200003', 'imss_cartas_entrega', userId);
      expect(okAg01.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    } finally {
      sap['provider'].fetchRawDelivery = originalFetch;
      await db.deleteCenter('AG01');
    }
  });

  it('sanitiza filename en generateSingle y generateBatch contra caracteres de header', async () => {
    const originalFetch = sap['provider'].fetchRawDelivery;
    sap['provider'].fetchRawDelivery = async () => ({
      deliveryNumber: '2932"\r\n/evil',
      plantCode: 'DN16',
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

    try {
      const single = await printService.generateSingle('2932evil', 'imss_cartas_entrega', userId);
      expect(single.filename).toBe('2932evil_imss_cartas_entrega.pdf');
      expect(single.filename).not.toMatch(/["\r\n/\\]/);

      const batch = await printService.generateBatch(['2932evil'], userId);
      expect(batch.filename).toBe('entrega_2932evil.pdf');
      expect(batch.filename).not.toMatch(/["\r\n/\\]/);
    } finally {
      sap['provider'].fetchRawDelivery = originalFetch;
    }
  });
});
