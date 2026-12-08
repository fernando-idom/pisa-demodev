import { afterEach, describe, expect, it } from 'vitest';
import { DataStoreService } from '../db/datastore.service';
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
});
