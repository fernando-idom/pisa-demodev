import { afterEach, describe, expect, it } from 'vitest';
import { DataStoreService } from './datastore.service';

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalService = process.env.K_SERVICE;

afterEach(() => {
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalService === undefined) delete process.env.K_SERVICE;
  else process.env.K_SERVICE = originalService;
});

describe('DataStoreService configuration', () => {
  it('rejects missing or SQLite database configuration on Cloud Run', () => {
    process.env.K_SERVICE = 'pisa-api';
    delete process.env.DATABASE_URL;
    expect(() => new DataStoreService()).toThrow(/DATABASE_URL.*PostgreSQL.*Cloud Run/);

    process.env.DATABASE_URL = 'file:./data/pisa.sqlite';
    expect(() => new DataStoreService()).toThrow(/DATABASE_URL.*PostgreSQL.*Cloud Run/);
  });

  it('accepts PostgreSQL on Cloud Run', () => {
    process.env.K_SERVICE = 'pisa-api';
    process.env.DATABASE_URL = 'postgresql://localhost:5432/pisa';
    expect(new DataStoreService().engine).toBe('postgres');
  });

  it('keeps SQLite available for local development', () => {
    delete process.env.K_SERVICE;
    delete process.env.DATABASE_URL;
    expect(new DataStoreService().engine).toBe('sqlite');
  });
});
