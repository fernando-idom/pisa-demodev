import { describe, expect, it } from 'vitest';
import { isBienestarOplDestination } from '@pisa/shared';
import {
  mapSapResponseForMarbete,
  mapSapResponseToDelivery,
  normalizeExpiryDate,
  suggestMarbeteFormat,
} from './sap.mapper';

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

  it('sugiere imss_resto para almacenes delegacionales IMSS y opl_imss solo para OPL/Birmex', () => {
    const resto = mapSapResponseForMarbete({
      deliveryNumber: '293286004',
      plantCode: 'PISA_TEXCOCO',
      clientType: 'IMSS',
      clientName: 'IMSS DELEGACION NORTE DEL DF',
      destinationName: 'I.M.S.S.(ALMACEN DELEGACION NORTE DEL DISTRITO FEDERAL)',
      items: [{ materialCode: '010 000 5291 00', description: 'MEROPENEM', batch: 'J25A043', expiryDate: '04-2027', quantity: 229 }],
    });
    expect(resto.suggestedFormat).toBe('imss_resto');

    expect(
      suggestMarbeteFormat('IMSS', 'ALMACÉN DELEGACIONAL EN BAJA CALIFORNIA SUR', 'IMSS ORDINARIO OPL'),
    ).toBe('opl_imss');
  });

  it('distingue destinos IMSS-Bienestar OPL de unidades directas', () => {
    expect(isBienestarOplDestination('OPL IMSS BIENESTAR XALAPA')).toBe(true);
    expect(isBienestarOplDestination('ALMACÉN ESTATAL IMSS-BIENESTAR ESTADO DE MÉXICO', 'Lerma')).toBe(true);
    expect(isBienestarOplDestination('HOSPITAL GENERAL AJUSCO MEDIO')).toBe(false);
    expect(isBienestarOplDestination('HOSPITAL GENERAL DE TOLUCA', 'Toluca')).toBe(false);
  });

  it('valida centro/WERKS contra lista de centros autorizados y rechaza centros no registrados', () => {
    const centers = [
      { code: 'DN16', name: 'Almacén General PISA Texcoco', societyName: 'PISA', erpSystem: 'ECC', representativeId: null, updatedAt: '' },
      { code: '3501', name: 'Almacén General Dist. IARE', societyName: 'IARE', erpSystem: 'S/4HANA', representativeId: null, updatedAt: '' },
    ];

    const mapped = mapSapResponseToDelivery(
      {
        entrega: '0080412401',
        centro: '3501',
        cliente: 'IMSS',
        posiciones: [{ clave: '1', descripcion: 'X', lote: 'L1', caducidad: '01/2028', cantidad: 1 }],
      },
      centers,
    );
    expect(mapped.plantCode).toBe('3501');
    expect(mapped.plantName).toBe('Almacén General Dist. IARE');
    expect(mapped.societyName).toBe('IARE');

    expect(() =>
      mapSapResponseToDelivery(
        {
          entrega: '0080412499',
          centro: 'AG01',
          cliente: 'IMSS',
          posiciones: [{ clave: '1', descripcion: 'X', lote: 'L1', caducidad: '01/2028', cantidad: 1 }],
        },
        centers,
      ),
    ).toThrow(/AG01.*no está autorizado/);
  });

  it('mapea el contrato real de CPI (entregaSalida, unidadMedida, centro y ordenSuministro en posiciones)', () => {
    const centers = [
      { code: 'DF08', name: 'Centro DF08', societyName: 'PISA', erpSystem: 'ECC', representativeId: null, updatedAt: '' },
    ];
    const mapped = mapSapResponseToDelivery(
      {
        entregaSalida: '0290002906',
        estado: 'OK',
        cluesDestino: 'INSTITUTO',
        nombreEstablecimiento: 'MEXICANO DEL SEGURO SOCIA',
        direccion: 'AVENIDA PASEO DE LA REFORMA DE 476',
        posiciones: [
          {
            posicion: '000010',
            ordenSuministro: 'TEST',
            clave: '010.0000.prueba',
            descripcion: '1 ALNEX Sol. Iny. 100ml VET',
            lote: '',
            cantidad: 1,
            unidadMedida: 'PZA',
            centro: 'DF08',
          },
        ],
      },
      centers,
    );

    expect(mapped.deliveryNumber).toBe('0290002906');
    expect(mapped.plantCode).toBe('DF08');
    expect(mapped.clientType).toBe('IMSS');
    expect(mapped.supplyOrder).toBe('TEST');
    expect(mapped.destinationName).toBe('MEXICANO DEL SEGURO SOCIA');
    expect(mapped.items[0].unit).toBe('PZA');
  });

  it('mapea entrega CPI de ISSSTE con nombre partido y posiciones Z005 vacias para marbete', () => {
    const centers = [
      { code: 'DN16', name: 'Almacén General PiSA Texcoco', societyName: 'PISA', erpSystem: 'ECC', representativeId: null, updatedAt: '' },
    ];
    const mapped = mapSapResponseForMarbete(
      {
        entregaSalida: '0290002907',
        estado: 'ADVERTENCIA',
        cluesDestino: 'INSTITUTO',
        nombreEstablecimiento: 'DE SEGURIDAD Y SERVICIOS',
        direccion: 'CALLE PRINCIPAL 123',
        posiciones: [
          {
            posicion: '000010',
            ordenSuministro: 'PRUEBA1',
            clave: '',
            descripcion: '',
            lote: '',
            cantidad: 5,
            unidadMedida: 'PZA',
            centro: 'DN16',
          },
          {
            posicion: '900001',
            ordenSuministro: 'PRUEBA1',
            clave: '',
            descripcion: '',
            lote: '0000032278',
            cantidad: 5,
            unidadMedida: 'PZA',
            centro: 'DN16',
          },
        ],
      },
      centers,
    );

    expect(mapped.clientType).toBe('ISSSTE');
    expect(mapped.suggestedFormat).toBe('issste');
    expect(mapped.plantCode).toBe('DN16');
    expect(mapped.items).toHaveLength(2);
  });
});
