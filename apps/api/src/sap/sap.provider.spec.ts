import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CpiSapProvider, HttpSapProvider } from './sap.provider';

describe('CpiSapProvider', () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.SAP_ENDPOINT_URL = 'https://cpi.pisa.test/http/deliveries';
    delete process.env.SAP_MAX_RETRIES;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('expone mode http y mantiene alias HttpSapProvider', () => {
    const provider = new CpiSapProvider();
    expect(provider.mode).toBe('http');
    expect(HttpSapProvider).toBe(CpiSapProvider);
  });

  it('reintenta ante HTTP 503 y propaga correlationId en X-Correlation-Id hasta resolver 200', async () => {
    const payload = { deliveryNumber: '0080412377', items: [] };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce({ ok: false, status: 503 } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => payload,
      } as Response);
    globalThis.fetch = fetchMock;

    const provider = new CpiSapProvider();
    const result = await provider.fetchRawDelivery('0080412377', 'corr-test-001');

    expect(result).toEqual(payload);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, init] of fetchMock.mock.calls) {
      const headers = init?.headers as Record<string, string>;
      expect(headers['X-Correlation-Id']).toBe('corr-test-001');
    }
  });

  it('no reintenta ante HTTP 404 y lanza NotFoundException en un solo intento', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce({ ok: false, status: 404 } as Response);
    globalThis.fetch = fetchMock;

    const provider = new CpiSapProvider();
    await expect(provider.fetchRawDelivery('0099999999', 'corr-404')).rejects.toThrow(NotFoundException);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('no reintenta ante HTTP 400 ni 401/403 ni 500', async () => {
    const provider = new CpiSapProvider();

    const fetch400 = vi.fn<typeof fetch>().mockResolvedValueOnce({ ok: false, status: 400 } as Response);
    globalThis.fetch = fetch400;
    await expect(provider.fetchRawDelivery('bad')).rejects.toThrow(BadRequestException);
    expect(fetch400).toHaveBeenCalledTimes(1);

    const fetch401 = vi.fn<typeof fetch>().mockResolvedValueOnce({ ok: false, status: 401 } as Response);
    globalThis.fetch = fetch401;
    await expect(provider.fetchRawDelivery('0080412377')).rejects.toThrow(UnauthorizedException);
    expect(fetch401).toHaveBeenCalledTimes(1);

    const fetch500 = vi.fn<typeof fetch>().mockResolvedValueOnce({ ok: false, status: 500 } as Response);
    globalThis.fetch = fetch500;
    await expect(provider.fetchRawDelivery('0080412377')).rejects.toThrow(BadGatewayException);
    expect(fetch500).toHaveBeenCalledTimes(1);
  });

  it('respeta SAP_MAX_RETRIES en errores de timeout y red', async () => {
    process.env.SAP_MAX_RETRIES = '1';
    const provider = new CpiSapProvider();

    const timeoutErr = Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    const fetchTimeout = vi.fn<typeof fetch>().mockRejectedValue(timeoutErr);
    globalThis.fetch = fetchTimeout;
    await expect(provider.fetchRawDelivery('0080412377')).rejects.toThrow(GatewayTimeoutException);
    expect(fetchTimeout).toHaveBeenCalledTimes(2);

    const fetchNetwork = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'));
    globalThis.fetch = fetchNetwork;
    await expect(provider.fetchRawDelivery('0080412377')).rejects.toThrow(BadGatewayException);
    expect(fetchNetwork).toHaveBeenCalledTimes(2);
  });

  it('obtiene y cachea token OAuth2 client_credentials e invalida cache en 401', async () => {
    process.env.SAP_AUTH_TYPE = 'oauth2';
    process.env.SAP_TOKEN_URL = 'https://auth.sap.test/oauth/token';
    process.env.SAP_CLIENT_ID = 'cid!1';
    process.env.SAP_CLIENT_SECRET = 'sec$2';

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'tok-1', expires_in: 3600 }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ deliveryNumber: '0080412377', items: [] }),
      } as Response)
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'tok-2', expires_in: 3600 }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ deliveryNumber: '0080412377', items: [] }),
      } as Response);
    globalThis.fetch = fetchMock;

    const provider = new CpiSapProvider();
    await provider.fetchRawDelivery('0080412377');
    await expect(provider.fetchRawDelivery('0080412377')).rejects.toThrow(UnauthorizedException);
    await provider.fetchRawDelivery('0080412377');

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://auth.sap.test/oauth/token');
    expect((fetchMock.mock.calls[1]?.[1]?.headers as Record<string, string>).Authorization).toBe('Bearer tok-1');
    expect((fetchMock.mock.calls[2]?.[1]?.headers as Record<string, string>).Authorization).toBe('Bearer tok-1');
    expect((fetchMock.mock.calls[4]?.[1]?.headers as Record<string, string>).Authorization).toBe('Bearer tok-2');
  });

  it('envía POST { entregas: [...] } y desenvuelve respuesta CPI con estado OK y ERROR', async () => {
    process.env.SAP_HTTP_METHOD = 'POST';
    process.env.SAP_DELIVERY_PARAM = 'entregas';

    const okEntry = {
      entregaSalida: '0290002906',
      estado: 'OK',
      cluesDestino: 'INSTITUTO',
      nombreEstablecimiento: 'MEXICANO DEL SEGURO SOCIA',
      posiciones: [{ clave: '010.0000.prueba', cantidad: 1, unidadMedida: 'PZA', centro: 'DF08' }],
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ totalSolicitadas: 1, totalEncontradas: 1, entregas: [okEntry] }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          totalSolicitadas: 1,
          totalEncontradas: 0,
          entregas: [
            {
              entregaSalida: '0080001235',
              estado: 'ERROR',
              mensajes: [{ tipo: 'E', mensaje: 'La entrega 80001235 no existe' }],
            },
          ],
        }),
      } as Response);
    globalThis.fetch = fetchMock;

    const provider = new CpiSapProvider();
    const res = await provider.fetchRawDelivery('290002906');
    expect(res).toEqual(okEntry);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ entregas: ['290002906'] }));

    await expect(provider.fetchRawDelivery('80001235')).rejects.toThrow('La entrega 80001235 no existe');
  });

  it('envía redirect: "error", exige HTTPS en Cloud Run y rechaza respuestas mayores a 5 MB', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-length': '99999999' }),
      body: { cancel: vi.fn().mockResolvedValue(undefined) } as unknown as ReadableStream,
      text: async () => '{}',
    } as unknown as Response);
    globalThis.fetch = fetchMock;

    const provider = new CpiSapProvider();
    await expect(provider.fetchRawDelivery('0080412377')).rejects.toThrow(/tamaño máximo/i);
    expect(fetchMock.mock.calls[0]?.[1]?.redirect).toBe('error');

    process.env.K_SERVICE = 'pisa-api';
    process.env.SAP_ENDPOINT_URL = 'http://cpi.pisa.local/http/entregas';
    await expect(provider.fetchRawDelivery('0080412377')).rejects.toThrow(/HTTPS/i);
  });
});
