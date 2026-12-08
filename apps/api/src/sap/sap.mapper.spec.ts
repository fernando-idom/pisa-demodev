import { describe, expect, it } from 'vitest';
import { mapSapResponseToDelivery, normalizeExpiryDate } from './sap.mapper';

describe('sap.mapper', () => {
  it('normaliza caducidades MM/AAAA anteponiendo 01 y fechas ISO a DD/MM/AAAA', () => {
    expect(normalizeExpiryDate('03/2028')).toBe('01/03/2028');
    expect(normalizeExpiryDate('09-2027')).toBe('01/09/2027');
    expect(normalizeExpiryDate('2028-05')).toBe('01/05/2028');
    expect(normalizeExpiryDate('2028-01-15')).toBe('15/01/2028');
    expect(normalizeExpiryDate('12/06/2029')).toBe('12/06/2029');
  });

  it('mapea una entrega valida de PiSA Texcoco para IMSS-Bienestar', () => {
    const mapped = mapSapResponseToDelivery({
      entrega: '0080412401',
      planta: 'PiSA Texcoco',
      cliente: 'IMSS-Bienestar',
      clienteSap: '0001005102',
      destino: 'Almacén Estatal EdoMex',
      direccion: 'Carretera Toluca Km 42',
      posiciones: [
        { clave: '010.000.3614', descripcion: 'Solución Hartmann', lote: 'H26E301', caducidad: '05/2028', cantidad: 1800, unidad: 'ENV' },
      ],
    });

    expect(mapped.clientType).toBe('BIENESTAR');
    expect(mapped.plantCode).toBe('PISA_TEXCOCO');
    expect(mapped.items[0].expiryDate).toBe('01/05/2028');
  });

  it('conserva orderReference y clientName personalizado cuando vienen de SAP', () => {
    const mapped = mapSapResponseToDelivery({
      deliveryNumber: '293286004',
      orderNumber: '260689749',
      orderReference: '274674493',
      plantCode: 'PISA_TEXCOCO',
      clientType: 'IMSS',
      clientName: 'IMSS DELEGACION NORTE DEL DF',
      sapClientId: '358003150900',
      destinationName: 'I.M.S.S.(ALMACEN DELEGACION NORTE DEL DISTRITO FEDERAL)',
      items: [
        { materialCode: '010 000 5291 00', description: 'MEROPENEM', batch: 'J25A043', expiryDate: '04-2027', quantity: 229 },
      ],
    });

    expect(mapped.orderReference).toBe('274674493');
    expect(mapped.clientName).toBe('IMSS DELEGACION NORTE DEL DF');
    expect(mapped.societyName).toBe('Laboratorios PISA S.A. de C.V.');
  });

  it('conserva supplyOrder, remissionNumber y clues para entregas Bienestar', () => {
    const mapped = mapSapResponseToDelivery({
      deliveryNumber: '293284063',
      contractNumber: 'IB/1682/2025',
      ordenSuministro: 'IMB-09-02-2026-09269525-U013',
      remision: '1214124319',
      cluesDestino: 'DFIMB002674',
      plantCode: 'PISA_TEXCOCO',
      clientType: 'BIENESTAR',
      items: [
        { materialCode: '040.000.4060.00', description: 'Midazolam', batch: 'B26G305', expiryDate: '31-08-2028', quantity: 290 },
      ],
    });

    expect(mapped.supplyOrder).toBe('IMB-09-02-2026-09269525-U013');
    expect(mapped.remissionNumber).toBe('1214124319');
    expect(mapped.clues).toBe('DFIMB002674');
  });

  it('rechaza entregas que no provienen de PiSA Texcoco o de clientes fuera de alcance', () => {
    expect(() =>
      mapSapResponseToDelivery({
        entrega: '0080412499',
        planta: 'PiSA Tlajomulco',
        cliente: 'IMSS',
        posiciones: [{ clave: '1', descripcion: 'X', lote: 'L1', caducidad: '01/2028', cantidad: 1 }],
      }),
    ).toThrow(/PiSA Texcoco/);

    expect(() =>
      mapSapResponseToDelivery({
        entrega: '0080412500',
        planta: 'PiSA Texcoco',
        cliente: 'ISSSTE',
        posiciones: [{ clave: '1', descripcion: 'X', lote: 'L1', caducidad: '01/2028', cantidad: 1 }],
      }),
    ).toThrow(/IMSS o Bienestar/);
  });
});
