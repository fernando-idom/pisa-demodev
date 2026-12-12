import { describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import { CorrelationMiddleware, type CorrelatedRequest } from './correlation.middleware';

describe('CorrelationMiddleware', () => {
  it('preserves valid X-Correlation-Id headers and replaces unsafe/CRLF values with a UUID', () => {
    const mw = new CorrelationMiddleware();

    const validReq = {
      method: 'GET',
      originalUrl: '/health',
      header: (name: string) => (name === 'x-correlation-id' ? 'sap-corr_123.abc' : undefined),
    } as unknown as CorrelatedRequest;
    const validRes = { setHeader: vi.fn(), on: vi.fn() } as unknown as Response;
    const next = vi.fn();

    mw.use(validReq, validRes, next);
    expect(validReq.correlationId).toBe('sap-corr_123.abc');
    expect(validRes.setHeader).toHaveBeenCalledWith('X-Correlation-Id', 'sap-corr_123.abc');

    const badReq = {
      method: 'GET',
      originalUrl: '/health',
      header: (name: string) =>
        name === 'x-correlation-id' ? 'evil\r\nX-Injected: true' : undefined,
    } as unknown as CorrelatedRequest;
    const badRes = { setHeader: vi.fn(), on: vi.fn() } as unknown as Response;

    mw.use(badReq, badRes, next);
    expect(badReq.correlationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(badRes.setHeader).toHaveBeenCalledWith('X-Correlation-Id', badReq.correlationId);
  });
});
