import { afterEach, describe, expect, it } from 'vitest';
import { DataStoreService } from './datastore.service';

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalService = process.env.K_SERVICE;
const originalSeedPassword = process.env.SEED_DEFAULT_PASSWORD;

afterEach(() => {
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalService === undefined) delete process.env.K_SERVICE;
  else process.env.K_SERVICE = originalService;
  if (originalSeedPassword === undefined) delete process.env.SEED_DEFAULT_PASSWORD;
  else process.env.SEED_DEFAULT_PASSWORD = originalSeedPassword;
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

describe('DataStoreService SAP centers & shared legal representatives', () => {
  it('seeds the 12 centers across 6 societies and 20 shared legal representatives, and supports direct center-representative CRUD', async () => {
    delete process.env.K_SERVICE;
    process.env.DATABASE_URL = ':memory:';
    process.env.SEED_DEFAULT_PASSWORD = 'test-only-seed-password';

    const db = new DataStoreService();
    await db.onModuleInit();
    try {
      const centers = await db.listCenters();
      expect(centers).toHaveLength(12);
      expect(centers.map((c) => c.code).sort()).toEqual([
        '1093',
        '1163',
        '3001',
        '3501',
        '3601',
        '3701',
        'DA23',
        'DF03',
        'DN16',
        'MN02',
        'SF01',
        'TM01',
      ]);
      expect(Array.from(new Set(centers.map((c) => c.societyName))).sort()).toEqual([
        'AMSA',
        'DIMESA',
        'IARE',
        'PISA',
        'SAFE',
        'TECNOMED',
      ]);

      const reps = await db.listRepresentatives();
      expect(reps).toHaveLength(20);

      // Direct center resolution & legacy PISA_TEXCOCO fallback to DN16
      expect((await db.getRepresentativeForCenter('DN16'))?.id).toBe('rep-leg-01');
      expect((await db.getRepresentativeForCenter('PISA_TEXCOCO'))?.id).toBe('rep-leg-01');
      expect((await db.getRepresentativeForCenter('1093'))?.id).toBe('rep-leg-02');
      expect((await db.getRepresentativeForCenter('3501'))?.id).toBe('rep-leg-10');

      // New unconfigured center (e.g. AG01 from SAP) starts with null representative
      const ag01 = await db.createCenter({
        code: 'ag01',
        name: 'Almacén General Nuevo',
        societyName: 'QUINTA',
        erpSystem: 'S/4HANA',
        representativeId: null,
      });
      expect(ag01.code).toBe('AG01');
      expect(ag01.representativeId).toBeNull();
      expect(await db.getRepresentativeForCenter('AG01')).toBeNull();

      // Same representative can be assigned to multiple centers, changed, and cleared to null
      const assigned = await db.assignCenterRepresentative('AG01', 'rep-leg-01');
      expect(assigned?.representativeId).toBe('rep-leg-01');
      expect((await db.getRepresentativeForCenter('AG01'))?.id).toBe('rep-leg-01');

      const reassigned = await db.assignCenterRepresentative('AG01', 'rep-leg-03');
      expect(reassigned?.representativeId).toBe('rep-leg-03');
      expect((await db.getRepresentativeForCenter('AG01'))?.id).toBe('rep-leg-03');

      // Updating center metadata without representativeId keeps current representativeId
      const editedCenter = await db.updateCenter('AG01', {
        name: 'Almacén General Actualizado',
        societyName: 'QUINTA',
        erpSystem: 'S/4HANA',
      });
      expect(editedCenter?.name).toBe('Almacén General Actualizado');
      expect(editedCenter?.representativeId).toBe('rep-leg-03');

      const cleared = await db.assignCenterRepresentative('AG01', null);
      expect(cleared?.representativeId).toBeNull();
      expect(await db.getRepresentativeForCenter('AG01')).toBeNull();

      // Representative CRUD & unlinking on delete without deleting centers
      const createdRep = await db.createRepresentative({
        representativeName: 'Lic. Prueba Única',
        roleTitle: 'Apoderado Suplente',
        sealCode: 'PISA-LEG-999',
      });
      const updatedRep = await db.updateRepresentative(createdRep.id, {
        representativeName: 'Lic. Prueba Editada',
        roleTitle: 'Apoderado Titular',
        sealCode: 'PISA-LEG-998',
      });
      expect(updatedRep?.representativeName).toBe('Lic. Prueba Editada');

      await db.assignCenterRepresentative('AG01', createdRep.id);
      expect((await db.getRepresentativeForCenter('AG01'))?.id).toBe(createdRep.id);

      expect(await db.deleteRepresentative(createdRep.id)).toBe(true);
      expect(await db.findRepresentativeById(createdRep.id)).toBeNull();
      expect((await db.findCenterByCode('AG01'))?.representativeId).toBeNull();
      expect(await db.getRepresentativeForCenter('AG01')).toBeNull();

      // Deleting a center keeps shared representatives intact
      await db.assignCenterRepresentative('AG01', 'rep-leg-01');
      expect(await db.deleteCenter('AG01')).toBe(true);
      expect(await db.findCenterByCode('AG01')).toBeNull();
      expect(await db.findRepresentativeById('rep-leg-01')).not.toBeNull();
    } finally {
      await db.onModuleDestroy();
    }
  });

  it('upgrades a pre-existing SQLite database with sap_centers missing representative_id', async () => {
    delete process.env.K_SERVICE;
    process.env.SEED_DEFAULT_PASSWORD = 'test-only-seed-password';

    const { mkdtempSync, rmSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'pisa-preupgrade-centers-'));
    const file = join(dir, 'preupgrade.sqlite');

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require('node:sqlite') as {
      DatabaseSync: new (p: string) => { exec(sql: string): void; close(): void };
    };
    const pre = new DatabaseSync(file);
    pre.exec(`
      CREATE TABLE sap_centers (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        society_name TEXT NOT NULL,
        erp_system TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );
      INSERT INTO sap_centers VALUES
        ('DN16', 'PiSA Texcoco', 'PISA', 'ECC', '2026-01-01T00:00:00Z'),
        ('1093', 'PiSA Tlajomulco', 'PISA', 'S/4HANA', '2026-01-01T00:00:00Z');
      CREATE TABLE shift_representatives (
        id TEXT PRIMARY KEY,
        center_code TEXT NOT NULL DEFAULT 'DN16',
        shift_code TEXT NOT NULL,
        label TEXT NOT NULL,
        schedule TEXT NOT NULL,
        representative_name TEXT NOT NULL,
        role_title TEXT NOT NULL,
        seal_code TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );
    `);
    pre.close();

    process.env.DATABASE_URL = `file:${file}`;
    const db = new DataStoreService();
    await db.onModuleInit();
    try {
      const reps = await db.listRepresentatives();
      expect(reps).toHaveLength(20);

      const centers = await db.listCenters();
      expect(centers).toHaveLength(12);
      expect(centers.every((c) => Boolean(c.representativeId))).toBe(true);
      expect(centers.find((c) => c.code === 'DN16')?.name).toContain('Almacén General PiSA Texcoco');
      expect((await db.getRepresentativeForCenter('DN16'))?.id).toBe('rep-leg-01');
      expect((await db.getRepresentativeForCenter('1093'))?.id).toBe('rep-leg-02');
    } finally {
      await db.onModuleDestroy();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('upgrades an 8-center SQLite database to 12 centers across 6 societies while keeping custom assignments', async () => {
    delete process.env.K_SERVICE;
    process.env.SEED_DEFAULT_PASSWORD = 'test-only-seed-password';

    const { mkdtempSync, rmSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'pisa-upgrade-8to12-'));
    const file = join(dir, 'upgrade8.sqlite');

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require('node:sqlite') as {
      DatabaseSync: new (p: string) => { exec(sql: string): void; close(): void };
    };
    const pre = new DatabaseSync(file);
    pre.exec(`
      CREATE TABLE legal_representatives (
        id TEXT PRIMARY KEY,
        representative_name TEXT NOT NULL,
        role_title TEXT NOT NULL,
        seal_code TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );
      INSERT INTO legal_representatives VALUES
        ('rep-leg-01', 'Lic. A', 'Cargo A', 'S1', '2026-01-01T00:00:00Z'),
        ('rep-leg-03', 'Lic. C', 'Cargo C', 'S3', '2026-01-01T00:00:00Z'),
        ('rep-leg-16', 'Lic. T', 'Cargo T', 'S16', '2026-01-01T00:00:00Z');
      CREATE TABLE sap_centers (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        society_name TEXT NOT NULL,
        erp_system TEXT NOT NULL DEFAULT '',
        representative_id TEXT,
        updated_at TEXT NOT NULL
      );
      INSERT INTO sap_centers VALUES
        ('DN16', 'Almacén General PiSA Texcoco', 'PISA', 'ECC', 'rep-leg-03', '2026-01-01T00:00:00Z'),
        ('1093', 'Almacén PiSA Tlajomulco', 'PISA', 'S/4HANA', NULL, '2026-01-01T00:00:00Z'),
        ('DA23', 'Almacén General AMSA', 'AMSA', 'ECC', NULL, '2026-01-01T00:00:00Z'),
        ('1163', 'Almacén General Dist. AMSA', 'AMSA', 'S/4HANA', NULL, '2026-01-01T00:00:00Z'),
        ('DF03', 'Almacén General IARE', 'IARE', 'ECC', NULL, '2026-01-01T00:00:00Z'),
        ('3501', 'Almacén General Dist. IARE', 'IARE', 'S/4HANA', NULL, '2026-01-01T00:00:00Z'),
        ('MN02', 'Almacén General DIMESA', 'DIMESA', 'ECC', NULL, '2026-01-01T00:00:00Z'),
        ('3001', 'Almacén General Dist. DIMESA', 'DIMESA', 'S/4HANA', NULL, '2026-01-01T00:00:00Z');
    `);
    pre.close();

    process.env.DATABASE_URL = `file:${file}`;
    const db = new DataStoreService();
    await db.onModuleInit();
    try {
      const centers = await db.listCenters();
      expect(centers).toHaveLength(12);
      expect(centers.find((c) => c.code === 'DN16')?.representativeId).toBe('rep-leg-03');
      expect(centers.find((c) => c.code === 'TM01')?.societyName).toBe('TECNOMED');
      expect(centers.find((c) => c.code === 'SF01')?.societyName).toBe('SAFE');
    } finally {
      await db.onModuleDestroy();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('upgrades a post-migration 2-center DB with 6 legacy shift representative IDs to 12 clean centers and 20 clean reps', async () => {
    delete process.env.K_SERVICE;
    process.env.SEED_DEFAULT_PASSWORD = 'test-only-seed-password';

    const { mkdtempSync, rmSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'pisa-postmigration-2centers-'));
    const file = join(dir, 'postmigration.sqlite');

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require('node:sqlite') as {
      DatabaseSync: new (p: string) => { exec(sql: string): void; close(): void };
    };
    const pre = new DatabaseSync(file);
    pre.exec(`
      CREATE TABLE legal_representatives (
        id TEXT PRIMARY KEY,
        representative_name TEXT NOT NULL,
        role_title TEXT NOT NULL,
        seal_code TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );
      INSERT INTO legal_representatives VALUES
        ('rep-1093-mat-1', 'Lic. Adrián Flores Zepeda', 'Apoderado Legal', 'PISA-TLJ-MAT-101', '2026-01-01T00:00:00Z'),
        ('rep-1093-noc-1', 'Lic. Joaquín Herrera Orozco', 'Apoderado Legal', 'PISA-TLJ-NOC-301', '2026-01-01T00:00:00Z'),
        ('shift-nocturno-1', 'Lic. Mónica Ruiz Cárdenas', 'Apoderada Legal', 'PISA-TXC-NOC-102', '2026-01-01T00:00:00Z'),
        ('shift-vespertino-1', 'Lic. Ricardo Peña Ortiz', 'Apoderado Legal', 'PISA-TXC-VES-419', '2026-01-01T00:00:00Z'),
        ('rep-1093-ves-1', 'Lic. Sandra Díaz Plascencia', 'Apoderada Legal', 'PISA-TLJ-VES-201', '2026-01-01T00:00:00Z'),
        ('rep-mat-3', 'Lic. Valeria Domínguez Cruz', 'Apoderada Legal', 'PISA-TXC-MAT-773', '2026-01-01T00:00:00Z');
      CREATE TABLE sap_centers (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        society_name TEXT NOT NULL,
        erp_system TEXT NOT NULL DEFAULT '',
        representative_id TEXT,
        updated_at TEXT NOT NULL
      );
      INSERT INTO sap_centers VALUES
        ('DN16', 'PiSA Texcoco', 'PISA', 'ECC', 'shift-vespertino-1', '2026-01-01T00:00:00Z'),
        ('1093', 'PiSA Tlajomulco', 'PISA', 'S/4HANA', 'rep-1093-noc-1', '2026-01-01T00:00:00Z');
    `);
    pre.close();

    process.env.DATABASE_URL = `file:${file}`;
    const db = new DataStoreService();
    await db.onModuleInit();
    try {
      const reps = await db.listRepresentatives();
      expect(reps).toHaveLength(20);
      expect(reps.every((r) => r.id.startsWith('rep-leg-'))).toBe(true);

      const centers = await db.listCenters();
      expect(centers).toHaveLength(12);
      expect(Array.from(new Set(centers.map((c) => c.societyName))).sort()).toEqual([
        'AMSA',
        'DIMESA',
        'IARE',
        'PISA',
        'SAFE',
        'TECNOMED',
      ]);
      // DN16 mapped Lic. Ricardo Peña Ortiz -> rep-leg-04; 1093 fell back to rep-leg-02
      expect(centers.find((c) => c.code === 'DN16')?.representativeId).toBe('rep-leg-04');
      expect(centers.find((c) => c.code === '1093')?.representativeId).toBe('rep-leg-02');
      expect(centers.every((c) => Boolean(c.representativeId))).toBe(true);
    } finally {
      await db.onModuleDestroy();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
