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
