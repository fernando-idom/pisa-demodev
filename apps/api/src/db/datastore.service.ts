import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  ALLOWED_PLANT_CODE,
  DEFAULT_CENTER_CODE,
  type AlternateAddress,
  type LegalRepresentative,
  type PrintLogEntry,
  type SapCenter,
  type UpdateSapCenter,
  type UpsertAlternateAddress,
  type UpsertLegalRepresentative,
  type UpsertSapCenter,
} from '@pisa/shared';
import { hashPassword } from '../auth/password.util';
import {
  DEFAULT_ADDRESSES,
  DEFAULT_CENTERS,
  DEFAULT_REPRESENTATIVES,
  getDefaultUsers,
} from './default-seed';

const LEGACY_SHIFT_REP_ID_RE = /^(shift-|rep-(mat|ves|noc|1093)-)/;
const PREVIOUS_EIGHT_CENTER_CODES = new Set([
  'DN16',
  '1093',
  'DA23',
  '1163',
  'DF03',
  '3501',
  'MN02',
  '3001',
]);
const OLD_CENTER_NAMES = new Set([
  'Almacén General PISA Texcoco',
  'PiSA Texcoco',
  'Almacén General PiSA Texcoco',
  'PiSA Tlajomulco',
  'Almacén PiSA Tlajomulco',
  'Almacén General AMSA',
  'Almacén General Dist. AMSA',
  'Almacén General IARE',
  'Almacén General Dist. IARE',
  'Almacén General DIMESA',
  'Almacén General Dist. DIMESA',
]);

export interface StoredUser {
  id: string;
  username: string;
  name: string;
  passwordHash: string;
  active: boolean;
}

export interface NewPrintLog {
  userId: string;
  deliveryNumbers: string[];
  clientTypes: string[];
  templatesUsed: string[];
  pdfSha256: string;
  status: string;
}

interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: unknown[]): unknown;
    get(...params: unknown[]): Record<string, unknown> | undefined;
    all(...params: unknown[]): Array<Record<string, unknown>>;
  };
  close(): void;
}

/**
 * Capa unica de persistencia:
 * - Usa PostgreSQL via Prisma cuando DATABASE_URL inicia con postgres:// o postgresql://.
 * - shortcut: en desarrollo local sin Docker/Postgres usa node:sqlite integrado en Node 24; quitar fallback cuando todos los ambientes tengan PostgreSQL.
 */
@Injectable()
export class DataStoreService implements OnModuleInit, OnModuleDestroy {
  private prisma: any = null;
  private sqlite: SqliteDb | null = null;
  public readonly engine: 'postgres' | 'sqlite';

  constructor() {
    const dbUrl = process.env.DATABASE_URL || 'file:./data/pisa.sqlite';
    const isPostgres = /^postgres(ql)?:\/\//i.test(dbUrl);
    if (process.env.K_SERVICE && !isPostgres) {
      throw new Error('DATABASE_URL must be a PostgreSQL connection URL when running on Cloud Run.');
    }
    this.engine = isPostgres ? 'postgres' : 'sqlite';
  }

  async onModuleInit(): Promise<void> {
    if (this.engine === 'postgres') {
      const { PrismaClient } = await import('@prisma/client');
      this.prisma = new PrismaClient();
      await this.prisma.$connect();
      await this.seedPostgresIfEmpty();
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => SqliteDb };
    const rawUrl = process.env.DATABASE_URL || 'file:./data/pisa.sqlite';
    const filePath = rawUrl === ':memory:' ? ':memory:' : resolve(rawUrl.replace(/^file:/, ''));
    if (filePath !== ':memory:') {
      mkdirSync(dirname(filePath), { recursive: true });
    }
    this.sqlite = new DatabaseSync(filePath);
    this.initSqliteSchema();
    this.seedSqliteIfEmpty();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.prisma) await this.prisma.$disconnect();
    if (this.sqlite) this.sqlite.close();
  }

  private initSqliteSchema(): void {
    this.sqlite!.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS alternate_addresses (
        id TEXT PRIMARY KEY,
        sap_client_id TEXT UNIQUE NOT NULL,
        hospital_name TEXT NOT NULL,
        sap_address_ref TEXT NOT NULL DEFAULT '',
        override_address TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS legal_representatives (
        id TEXT PRIMARY KEY,
        representative_name TEXT NOT NULL,
        role_title TEXT NOT NULL,
        seal_code TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sap_centers (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        society_name TEXT NOT NULL,
        erp_system TEXT NOT NULL DEFAULT '',
        representative_id TEXT,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS print_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        delivery_numbers TEXT NOT NULL,
        client_types TEXT NOT NULL,
        templates_used TEXT NOT NULL,
        pdf_sha256 TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS delivery_remissions (
        delivery_number TEXT PRIMARY KEY,
        remission_number TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    const centerCols = this.sqlite!.prepare('PRAGMA table_info(sap_centers)').all();
    if (centerCols.length > 0 && !centerCols.some((c) => c.name === 'representative_id')) {
      this.sqlite!.exec('ALTER TABLE sap_centers ADD COLUMN representative_id TEXT;');
    }
    this.sqlite!.exec(
      'CREATE INDEX IF NOT EXISTS idx_sap_centers_rep ON sap_centers(representative_id);',
    );
  }

  private seedSqliteIfEmpty(): void {
    const db = this.sqlite!;
    const now = new Date().toISOString();

    const userCount = Number(db.prepare('SELECT COUNT(*) as c FROM users').get()?.c ?? 0);
    if (userCount === 0) {
      const stmt = db.prepare(
        'INSERT INTO users (id, username, name, password_hash, active, created_at) VALUES (?, ?, ?, ?, 1, ?)',
      );
      for (const u of getDefaultUsers()) {
        stmt.run(randomUUID(), u.username, u.name, hashPassword(u.password), now);
      }
    }

    const existingCenters = db
      .prepare('SELECT code, name, representative_id FROM sap_centers')
      .all();

    const shouldUpgradeDefaultCenters =
      existingCenters.length === 0 ||
      (existingCenters.length <= 8 &&
        existingCenters.every((c) => PREVIOUS_EIGHT_CENTER_CODES.has(String(c.code))));

    if (shouldUpgradeDefaultCenters) {
      const upsertRep = db.prepare(
        `INSERT INTO legal_representatives (id, representative_name, role_title, seal_code, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           representative_name = excluded.representative_name,
           role_title = excluded.role_title,
           seal_code = excluded.seal_code,
           updated_at = excluded.updated_at`,
      );
      for (const rep of DEFAULT_REPRESENTATIVES) {
        upsertRep.run(rep.id, rep.representativeName, rep.roleTitle, rep.sealCode, now);
      }

      const defaultRepByName = new Map(
        DEFAULT_REPRESENTATIVES.map((r) => [r.representativeName.toLowerCase(), r.id]),
      );
      const defaultCenterRepByCode = new Map(
        DEFAULT_CENTERS.map((c) => [c.code, c.representativeId]),
      );
      const allReps = db
        .prepare('SELECT id, representative_name FROM legal_representatives')
        .all();
      const legacyReps = allReps.filter((r) => LEGACY_SHIFT_REP_ID_RE.test(String(r.id)));

      if (legacyReps.length > 0) {
        const legacyNameById = new Map(
          legacyReps.map((r) => [String(r.id), String(r.representative_name)]),
        );
        const updateCenterRep = db.prepare(
          'UPDATE sap_centers SET representative_id = ?, updated_at = ? WHERE code = ?',
        );
        for (const c of existingCenters) {
          const curRepId = c.representative_id ? String(c.representative_id) : null;
          if (!curRepId || !LEGACY_SHIFT_REP_ID_RE.test(curRepId)) continue;
          const legacyName = legacyNameById.get(curRepId)?.toLowerCase() ?? '';
          const mappedRepId =
            defaultRepByName.get(legacyName) ??
            defaultCenterRepByCode.get(String(c.code)) ??
            null;
          updateCenterRep.run(mappedRepId, now, String(c.code));
        }

        const deleteLegacyRep = db.prepare('DELETE FROM legal_representatives WHERE id = ?');
        for (const r of legacyReps) {
          deleteLegacyRep.run(String(r.id));
        }
      }

      const repIdSet = new Set(
        db
          .prepare('SELECT id FROM legal_representatives')
          .all()
          .map((r) => String(r.id)),
      );
      const refreshedCenters = db
        .prepare('SELECT code, name, representative_id FROM sap_centers')
        .all();
      const byCode = new Map(refreshedCenters.map((c) => [String(c.code), c]));

      const insertCenter = db.prepare(
        `INSERT INTO sap_centers (code, name, society_name, erp_system, representative_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      const updateCenter = db.prepare(
        `UPDATE sap_centers
         SET name = ?, representative_id = ?, updated_at = ?
         WHERE code = ?`,
      );

      for (const c of DEFAULT_CENTERS) {
        const prev = byCode.get(c.code);
        const fallbackRepId =
          c.representativeId && repIdSet.has(c.representativeId) ? c.representativeId : null;
        if (!prev) {
          insertCenter.run(c.code, c.name, c.societyName, c.erpSystem, fallbackRepId, now);
        } else {
          const nextName = OLD_CENTER_NAMES.has(String(prev.name)) ? c.name : String(prev.name);
          const prevRepId = prev.representative_id ? String(prev.representative_id) : null;
          const nextRepId = prevRepId && repIdSet.has(prevRepId) ? prevRepId : fallbackRepId;
          updateCenter.run(nextName, nextRepId, now, c.code);
        }
      }
    }

    const addrCount = Number(db.prepare('SELECT COUNT(*) as c FROM alternate_addresses').get()?.c ?? 0);
    if (addrCount === 0) {
      const stmt = db.prepare(
        `INSERT INTO alternate_addresses
          (id, sap_client_id, hospital_name, sap_address_ref, override_address, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const a of DEFAULT_ADDRESSES) {
        stmt.run(randomUUID(), a.sapClientId, a.hospitalName, a.sapAddressRef, a.overrideAddress, now);
      }
    }
  }

  private async seedPostgresIfEmpty(): Promise<void> {
    const userCount = await this.prisma.user.count();
    if (userCount === 0) {
      for (const u of getDefaultUsers()) {
        await this.prisma.user.create({
          data: {
            username: u.username,
            name: u.name,
            passwordHash: hashPassword(u.password),
            active: true,
          },
        });
      }
    }

    const existingCenters = await this.prisma.sapCenter.findMany({
      select: { code: true, name: true, representativeId: true },
    });

    const shouldUpgradeDefaultCenters =
      existingCenters.length === 0 ||
      (existingCenters.length <= 8 &&
        existingCenters.every((c: { code: string }) => PREVIOUS_EIGHT_CENTER_CODES.has(c.code)));

    if (shouldUpgradeDefaultCenters) {
      for (const rep of DEFAULT_REPRESENTATIVES) {
        await this.prisma.legalRepresentative.upsert({
          where: { id: rep.id },
          update: {
            representativeName: rep.representativeName,
            roleTitle: rep.roleTitle,
            sealCode: rep.sealCode,
          },
          create: rep,
        });
      }

      const defaultRepByName = new Map(
        DEFAULT_REPRESENTATIVES.map((r) => [r.representativeName.toLowerCase(), r.id]),
      );
      const defaultCenterRepByCode = new Map(
        DEFAULT_CENTERS.map((c) => [c.code, c.representativeId]),
      );
      const allReps: Array<{ id: string; representativeName: string }> =
        await this.prisma.legalRepresentative.findMany({
          select: { id: true, representativeName: true },
        });
      const legacyReps = allReps.filter((r) => LEGACY_SHIFT_REP_ID_RE.test(r.id));

      if (legacyReps.length > 0) {
        const legacyNameById = new Map(legacyReps.map((r) => [r.id, r.representativeName]));
        for (const c of existingCenters as Array<{
          code: string;
          name: string;
          representativeId: string | null;
        }>) {
          if (!c.representativeId || !LEGACY_SHIFT_REP_ID_RE.test(c.representativeId)) continue;
          const legacyName = legacyNameById.get(c.representativeId)?.toLowerCase() ?? '';
          const mappedRepId =
            defaultRepByName.get(legacyName) ?? defaultCenterRepByCode.get(c.code) ?? null;
          await this.prisma.sapCenter.update({
            where: { code: c.code },
            data: { representativeId: mappedRepId },
          });
        }

        await this.prisma.legalRepresentative.deleteMany({
          where: { id: { in: legacyReps.map((r) => r.id) } },
        });
      }

      const remainingReps: Array<{ id: string }> = await this.prisma.legalRepresentative.findMany({
        select: { id: true },
      });
      const repIdSet = new Set(remainingReps.map((r) => r.id));
      const refreshedCenters: Array<{ code: string; name: string; representativeId: string | null }> =
        await this.prisma.sapCenter.findMany({
          select: { code: true, name: true, representativeId: true },
        });
      const byCode = new Map(refreshedCenters.map((c) => [c.code, c]));

      for (const c of DEFAULT_CENTERS) {
        const prev = byCode.get(c.code);
        const fallbackRepId =
          c.representativeId && repIdSet.has(c.representativeId) ? c.representativeId : null;
        if (!prev) {
          await this.prisma.sapCenter.create({
            data: { ...c, representativeId: fallbackRepId },
          });
        } else {
          const shouldRefreshName = OLD_CENTER_NAMES.has(prev.name);
          const nextRepId =
            prev.representativeId && repIdSet.has(prev.representativeId)
              ? prev.representativeId
              : fallbackRepId;
          if (shouldRefreshName || nextRepId !== prev.representativeId) {
            await this.prisma.sapCenter.update({
              where: { code: c.code },
              data: {
                ...(shouldRefreshName ? { name: c.name } : {}),
                representativeId: nextRepId,
              },
            });
          }
        }
      }
    }

    const addrCount = await this.prisma.alternateAddress.count();
    if (addrCount === 0) {
      for (const a of DEFAULT_ADDRESSES) {
        await this.prisma.alternateAddress.create({ data: a });
      }
    }
  }

  // --- Users ---
  async findUserByUsername(username: string): Promise<StoredUser | null> {
    if (this.engine === 'postgres') {
      return this.prisma.user.findUnique({ where: { username } });
    }
    const row = this.sqlite!.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!row) return null;
    return {
      id: String(row.id),
      username: String(row.username),
      name: String(row.name),
      passwordHash: String(row.password_hash),
      active: Boolean(row.active),
    };
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    if (this.engine === 'postgres') {
      return this.prisma.user.findUnique({ where: { id } });
    }
    const row = this.sqlite!.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!row) return null;
    return {
      id: String(row.id),
      username: String(row.username),
      name: String(row.name),
      passwordHash: String(row.password_hash),
      active: Boolean(row.active),
    };
  }

  // --- Alternate Addresses ---
  async listAddresses(): Promise<AlternateAddress[]> {
    if (this.engine === 'postgres') {
      const rows = await this.prisma.alternateAddress.findMany({ orderBy: { hospitalName: 'asc' } });
      return rows.map((r: any) => ({ ...r, updatedAt: r.updatedAt.toISOString() }));
    }
    const rows = this.sqlite!.prepare('SELECT * FROM alternate_addresses ORDER BY hospital_name ASC').all();
    return rows.map(this.mapSqliteAddress);
  }

  async findAddressBySapClientId(sapClientId: string): Promise<AlternateAddress | null> {
    if (this.engine === 'postgres') {
      const r = await this.prisma.alternateAddress.findUnique({ where: { sapClientId } });
      return r ? { ...r, updatedAt: r.updatedAt.toISOString() } : null;
    }
    const row = this.sqlite!.prepare('SELECT * FROM alternate_addresses WHERE sap_client_id = ?').get(sapClientId);
    return row ? this.mapSqliteAddress(row) : null;
  }

  async createAddress(data: UpsertAlternateAddress): Promise<AlternateAddress> {
    if (this.engine === 'postgres') {
      const r = await this.prisma.alternateAddress.create({ data });
      return { ...r, updatedAt: r.updatedAt.toISOString() };
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    this.sqlite!
      .prepare(
        `INSERT INTO alternate_addresses (id, sap_client_id, hospital_name, sap_address_ref, override_address, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, data.sapClientId, data.hospitalName, data.sapAddressRef, data.overrideAddress, now);
    return { id, ...data, updatedAt: now };
  }

  async updateAddress(id: string, data: UpsertAlternateAddress): Promise<AlternateAddress | null> {
    if (this.engine === 'postgres') {
      const existing = await this.prisma.alternateAddress.findUnique({ where: { id } });
      if (!existing) return null;
      const r = await this.prisma.alternateAddress.update({ where: { id }, data });
      return { ...r, updatedAt: r.updatedAt.toISOString() };
    }
    const existing = this.sqlite!.prepare('SELECT id FROM alternate_addresses WHERE id = ?').get(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.sqlite!
      .prepare(
        `UPDATE alternate_addresses
         SET sap_client_id = ?, hospital_name = ?, sap_address_ref = ?, override_address = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(data.sapClientId, data.hospitalName, data.sapAddressRef, data.overrideAddress, now, id);
    return { id, ...data, updatedAt: now };
  }

  async deleteAddress(id: string): Promise<boolean> {
    if (this.engine === 'postgres') {
      const existing = await this.prisma.alternateAddress.findUnique({ where: { id } });
      if (!existing) return false;
      await this.prisma.alternateAddress.delete({ where: { id } });
      return true;
    }
    const existing = this.sqlite!.prepare('SELECT id FROM alternate_addresses WHERE id = ?').get(id);
    if (!existing) return false;
    this.sqlite!.prepare('DELETE FROM alternate_addresses WHERE id = ?').run(id);
    return true;
  }

  private mapSqliteAddress(row: Record<string, unknown>): AlternateAddress {
    return {
      id: String(row.id),
      sapClientId: String(row.sap_client_id),
      hospitalName: String(row.hospital_name),
      sapAddressRef: String(row.sap_address_ref ?? ''),
      overrideAddress: String(row.override_address),
      updatedAt: String(row.updated_at),
    };
  }

  // --- SAP Centers ---
  private sortCenters(list: SapCenter[]): SapCenter[] {
    return list.sort((a, b) => {
      const bySociety = a.societyName.localeCompare(b.societyName, 'es');
      if (bySociety !== 0) return bySociety;
      const byErp = a.erpSystem.localeCompare(b.erpSystem, 'es');
      if (byErp !== 0) return byErp;
      return a.code.localeCompare(b.code, 'es');
    });
  }

  private mapSqliteCenter(row: Record<string, unknown>): SapCenter {
    return {
      code: String(row.code),
      name: String(row.name),
      societyName: String(row.society_name),
      erpSystem: String(row.erp_system ?? ''),
      representativeId: row.representative_id ? String(row.representative_id) : null,
      updatedAt: String(row.updated_at),
    };
  }

  private mapPrismaCenter(row: any): SapCenter {
    return {
      code: row.code,
      name: row.name,
      societyName: row.societyName,
      erpSystem: row.erpSystem ?? '',
      representativeId: row.representativeId ?? null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async listCenters(): Promise<SapCenter[]> {
    if (this.engine === 'postgres') {
      const rows = await this.prisma.sapCenter.findMany();
      return this.sortCenters(rows.map((r: any) => this.mapPrismaCenter(r)));
    }
    const rows = this.sqlite!.prepare('SELECT * FROM sap_centers').all();
    return this.sortCenters(rows.map((r) => this.mapSqliteCenter(r)));
  }

  async findCenterByCode(code: string): Promise<SapCenter | null> {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return null;
    if (this.engine === 'postgres') {
      const r = await this.prisma.sapCenter.findUnique({ where: { code: normalized } });
      return r ? this.mapPrismaCenter(r) : null;
    }
    const row = this.sqlite!.prepare('SELECT * FROM sap_centers WHERE code = ?').get(normalized);
    return row ? this.mapSqliteCenter(row) : null;
  }

  async createCenter(data: UpsertSapCenter): Promise<SapCenter> {
    const code = data.code.trim().toUpperCase();
    const repId = data.representativeId?.trim() || null;
    if (repId) {
      const rep = await this.findRepresentativeById(repId);
      if (!rep) throw new Error('REPRESENTATIVE_NOT_FOUND');
    }
    const payload = {
      code,
      name: data.name.trim(),
      societyName: data.societyName.trim(),
      erpSystem: data.erpSystem.trim(),
      representativeId: repId,
    };
    if (this.engine === 'postgres') {
      const r = await this.prisma.sapCenter.create({ data: payload });
      return this.mapPrismaCenter(r);
    }
    const now = new Date().toISOString();
    this.sqlite!
      .prepare(
        `INSERT INTO sap_centers (code, name, society_name, erp_system, representative_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        payload.code,
        payload.name,
        payload.societyName,
        payload.erpSystem,
        payload.representativeId,
        now,
      );
    return { ...payload, updatedAt: now };
  }

  async updateCenter(code: string, data: UpdateSapCenter): Promise<SapCenter | null> {
    const normalized = code.trim().toUpperCase();
    const hasRepField = data.representativeId !== undefined;
    const repId = hasRepField ? data.representativeId?.trim() || null : undefined;
    if (repId) {
      const rep = await this.findRepresentativeById(repId);
      if (!rep) throw new Error('REPRESENTATIVE_NOT_FOUND');
    }

    const payload = {
      name: data.name.trim(),
      societyName: data.societyName.trim(),
      erpSystem: data.erpSystem.trim(),
      ...(hasRepField ? { representativeId: repId } : {}),
    };

    if (this.engine === 'postgres') {
      const existing = await this.prisma.sapCenter.findUnique({ where: { code: normalized } });
      if (!existing) return null;
      const r = await this.prisma.sapCenter.update({ where: { code: normalized }, data: payload });
      return this.mapPrismaCenter(r);
    }
    const existing = this.sqlite!.prepare('SELECT * FROM sap_centers WHERE code = ?').get(normalized);
    if (!existing) return null;
    const nextRepId = hasRepField
      ? (repId ?? null)
      : existing.representative_id
        ? String(existing.representative_id)
        : null;
    const now = new Date().toISOString();
    this.sqlite!
      .prepare(
        `UPDATE sap_centers
         SET name = ?, society_name = ?, erp_system = ?, representative_id = ?, updated_at = ?
         WHERE code = ?`,
      )
      .run(payload.name, payload.societyName, payload.erpSystem, nextRepId, now, normalized);
    return {
      code: normalized,
      name: payload.name,
      societyName: payload.societyName,
      erpSystem: payload.erpSystem,
      representativeId: nextRepId,
      updatedAt: now,
    };
  }

  async assignCenterRepresentative(
    code: string,
    representativeId: string | null,
  ): Promise<SapCenter | null> {
    const normalized = code.trim().toUpperCase();
    const repId = representativeId?.trim() || null;
    if (repId) {
      const rep = await this.findRepresentativeById(repId);
      if (!rep) throw new Error('REPRESENTATIVE_NOT_FOUND');
    }

    if (this.engine === 'postgres') {
      const existing = await this.prisma.sapCenter.findUnique({ where: { code: normalized } });
      if (!existing) return null;
      const r = await this.prisma.sapCenter.update({
        where: { code: normalized },
        data: { representativeId: repId },
      });
      return this.mapPrismaCenter(r);
    }
    const existing = this.sqlite!.prepare('SELECT code FROM sap_centers WHERE code = ?').get(normalized);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.sqlite!
      .prepare('UPDATE sap_centers SET representative_id = ?, updated_at = ? WHERE code = ?')
      .run(repId, now, normalized);
    return this.findCenterByCode(normalized);
  }

  async deleteCenter(code: string): Promise<boolean> {
    const normalized = code.trim().toUpperCase();
    if (this.engine === 'postgres') {
      const existing = await this.prisma.sapCenter.findUnique({ where: { code: normalized } });
      if (!existing) return false;
      await this.prisma.sapCenter.delete({ where: { code: normalized } });
      return true;
    }
    const existing = this.sqlite!.prepare('SELECT code FROM sap_centers WHERE code = ?').get(normalized);
    if (!existing) return false;
    this.sqlite!.prepare('DELETE FROM sap_centers WHERE code = ?').run(normalized);
    return true;
  }

  // --- Legal Representatives ---
  private sortRepresentatives(list: LegalRepresentative[]): LegalRepresentative[] {
    return list.sort((a, b) => a.representativeName.localeCompare(b.representativeName, 'es'));
  }

  private mapSqliteRepresentative(row: Record<string, unknown>): LegalRepresentative {
    return {
      id: String(row.id),
      representativeName: String(row.representative_name),
      roleTitle: String(row.role_title),
      sealCode: String(row.seal_code ?? ''),
      updatedAt: String(row.updated_at),
    };
  }

  async listRepresentatives(): Promise<LegalRepresentative[]> {
    if (this.engine === 'postgres') {
      const rows = await this.prisma.legalRepresentative.findMany();
      return this.sortRepresentatives(
        rows.map((r: any) => ({ ...r, updatedAt: r.updatedAt.toISOString() })),
      );
    }
    const rows = this.sqlite!.prepare('SELECT * FROM legal_representatives').all();
    return this.sortRepresentatives(rows.map((r) => this.mapSqliteRepresentative(r)));
  }

  async findRepresentativeById(id: string): Promise<LegalRepresentative | null> {
    const cleaned = id.trim();
    if (!cleaned) return null;
    if (this.engine === 'postgres') {
      const r = await this.prisma.legalRepresentative.findUnique({ where: { id: cleaned } });
      return r ? { ...r, updatedAt: r.updatedAt.toISOString() } : null;
    }
    const row = this.sqlite!.prepare('SELECT * FROM legal_representatives WHERE id = ?').get(cleaned);
    return row ? this.mapSqliteRepresentative(row) : null;
  }

  async createRepresentative(data: UpsertLegalRepresentative): Promise<LegalRepresentative> {
    const payload = {
      representativeName: data.representativeName.trim(),
      roleTitle: data.roleTitle.trim(),
      sealCode: data.sealCode.trim(),
    };
    if (this.engine === 'postgres') {
      const r = await this.prisma.legalRepresentative.create({ data: payload });
      return { ...r, updatedAt: r.updatedAt.toISOString() };
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    this.sqlite!
      .prepare(
        `INSERT INTO legal_representatives (id, representative_name, role_title, seal_code, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(id, payload.representativeName, payload.roleTitle, payload.sealCode, now);
    return { id, ...payload, updatedAt: now };
  }

  async updateRepresentative(
    id: string,
    data: UpsertLegalRepresentative,
  ): Promise<LegalRepresentative | null> {
    const payload = {
      representativeName: data.representativeName.trim(),
      roleTitle: data.roleTitle.trim(),
      sealCode: data.sealCode.trim(),
    };
    if (this.engine === 'postgres') {
      const existing = await this.prisma.legalRepresentative.findUnique({ where: { id } });
      if (!existing) return null;
      const r = await this.prisma.legalRepresentative.update({ where: { id }, data: payload });
      return { ...r, updatedAt: r.updatedAt.toISOString() };
    }
    const existing = this.sqlite!.prepare('SELECT id FROM legal_representatives WHERE id = ?').get(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.sqlite!
      .prepare(
        `UPDATE legal_representatives
         SET representative_name = ?, role_title = ?, seal_code = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(payload.representativeName, payload.roleTitle, payload.sealCode, now, id);
    return { id, ...payload, updatedAt: now };
  }

  async deleteRepresentative(id: string): Promise<boolean> {
    if (this.engine === 'postgres') {
      const existing = await this.prisma.legalRepresentative.findUnique({ where: { id } });
      if (!existing) return false;
      await this.prisma.$transaction([
        this.prisma.sapCenter.updateMany({
          where: { representativeId: id },
          data: { representativeId: null },
        }),
        this.prisma.legalRepresentative.delete({ where: { id } }),
      ]);
      return true;
    }
    const existing = this.sqlite!.prepare('SELECT id FROM legal_representatives WHERE id = ?').get(id);
    if (!existing) return false;
    const now = new Date().toISOString();
    this.sqlite!.exec('BEGIN');
    try {
      this.sqlite!
        .prepare('UPDATE sap_centers SET representative_id = NULL, updated_at = ? WHERE representative_id = ?')
        .run(now, id);
      this.sqlite!.prepare('DELETE FROM legal_representatives WHERE id = ?').run(id);
      this.sqlite!.exec('COMMIT');
    } catch (err) {
      this.sqlite!.exec('ROLLBACK');
      throw err;
    }
    return true;
  }

  async getRepresentativeForCenter(centerCode?: string): Promise<LegalRepresentative | null> {
    const rawCode = centerCode?.trim().toUpperCase();
    let resolvedCode = rawCode || DEFAULT_CENTER_CODE;
    if (resolvedCode === ALLOWED_PLANT_CODE) {
      const hasLegacyCode = await this.findCenterByCode(resolvedCode);
      if (!hasLegacyCode) resolvedCode = DEFAULT_CENTER_CODE;
    }
    const center = await this.findCenterByCode(resolvedCode);
    if (!center?.representativeId) return null;
    return this.findRepresentativeById(center.representativeId);
  }

  // --- Print Logs (append-only) ---
  async appendPrintLog(entry: NewPrintLog): Promise<void> {
    const deliveryNumbers = JSON.stringify(entry.deliveryNumbers);
    const clientTypes = JSON.stringify(entry.clientTypes);
    const templatesUsed = JSON.stringify(entry.templatesUsed);

    if (this.engine === 'postgres') {
      await this.prisma.printLog.create({
        data: {
          userId: entry.userId,
          deliveryNumbers,
          clientTypes,
          templatesUsed,
          pdfSha256: entry.pdfSha256,
          status: entry.status,
        },
      });
      return;
    }

    this.sqlite!
      .prepare(
        `INSERT INTO print_logs (id, user_id, delivery_numbers, client_types, templates_used, pdf_sha256, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        entry.userId,
        deliveryNumbers,
        clientTypes,
        templatesUsed,
        entry.pdfSha256,
        entry.status,
        new Date().toISOString(),
      );
  }

  async listPrintLogs(options?: { delivery?: string; limit?: number }): Promise<PrintLogEntry[]> {
    const parsedLimit = Number(options?.limit ?? 50);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(Math.floor(parsedLimit), 200) : 50;
    const deliveryFilter = options?.delivery?.trim() || undefined;

    if (this.engine === 'postgres') {
      const rows = await this.prisma.printLog.findMany({
        where: deliveryFilter ? { deliveryNumbers: { contains: deliveryFilter } } : undefined,
        include: { user: { select: { username: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });

      return rows.map((r: any) => ({
        id: r.id,
        userId: r.userId,
        username: r.user?.username ?? 'desconocido',
        userName: r.user?.name ?? 'Usuario eliminado',
        deliveryNumbers: this.parseJsonArray(r.deliveryNumbers),
        clientTypes: this.parseJsonArray(r.clientTypes),
        templatesUsed: this.parseJsonArray(r.templatesUsed),
        pdfSha256: r.pdfSha256,
        status: r.status,
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      }));
    }

    const sql = deliveryFilter
      ? `SELECT p.*, u.username AS user_username, u.name AS user_name
         FROM print_logs p
         LEFT JOIN users u ON u.id = p.user_id
         WHERE p.delivery_numbers LIKE ?
         ORDER BY p.created_at DESC
         LIMIT ?`
      : `SELECT p.*, u.username AS user_username, u.name AS user_name
         FROM print_logs p
         LEFT JOIN users u ON u.id = p.user_id
         ORDER BY p.created_at DESC
         LIMIT ?`;

    const rows = deliveryFilter
      ? this.sqlite!.prepare(sql).all(`%${deliveryFilter}%`, limit)
      : this.sqlite!.prepare(sql).all(limit);

    return rows.map((row) => ({
      id: String(row.id),
      userId: String(row.user_id),
      username: String(row.user_username ?? 'desconocido'),
      userName: String(row.user_name ?? 'Usuario eliminado'),
      deliveryNumbers: this.parseJsonArray(row.delivery_numbers),
      clientTypes: this.parseJsonArray(row.client_types),
      templatesUsed: this.parseJsonArray(row.templates_used),
      pdfSha256: String(row.pdf_sha256),
      status: String(row.status),
      createdAt: String(row.created_at),
    }));
  }

  // --- Delivery Remissions ---
  async findRemissionByDeliveryNumber(deliveryNumber: string): Promise<string | null> {
    if (this.engine === 'postgres') {
      const r = await this.prisma.deliveryRemission.findUnique({ where: { deliveryNumber } });
      return r ? String(r.remissionNumber) : null;
    }
    const row = this.sqlite!
      .prepare('SELECT remission_number FROM delivery_remissions WHERE delivery_number = ?')
      .get(deliveryNumber);
    return row ? String(row.remission_number) : null;
  }

  async upsertRemission(
    deliveryNumber: string,
    remissionNumber: string,
  ): Promise<{ deliveryNumber: string; remissionNumber: string; updatedAt: string }> {
    if (this.engine === 'postgres') {
      const r = await this.prisma.deliveryRemission.upsert({
        where: { deliveryNumber },
        create: { deliveryNumber, remissionNumber },
        update: { remissionNumber },
      });
      return {
        deliveryNumber: String(r.deliveryNumber),
        remissionNumber: String(r.remissionNumber),
        updatedAt: r.updatedAt.toISOString(),
      };
    }
    const now = new Date().toISOString();
    this.sqlite!
      .prepare(
        `INSERT INTO delivery_remissions (delivery_number, remission_number, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(delivery_number) DO UPDATE SET
           remission_number = excluded.remission_number,
           updated_at = excluded.updated_at`,
      )
      .run(deliveryNumber, remissionNumber, now);
    return { deliveryNumber, remissionNumber, updatedAt: now };
  }

  async deleteRemission(deliveryNumber: string): Promise<boolean> {
    if (this.engine === 'postgres') {
      const res = await this.prisma.deliveryRemission.deleteMany({ where: { deliveryNumber } });
      return res.count > 0;
    }
    const existing = this.sqlite!
      .prepare('SELECT delivery_number FROM delivery_remissions WHERE delivery_number = ?')
      .get(deliveryNumber);
    if (!existing) return false;
    this.sqlite!.prepare('DELETE FROM delivery_remissions WHERE delivery_number = ?').run(deliveryNumber);
    return true;
  }

  private parseJsonArray(raw: unknown): string[] {
    if (Array.isArray(raw)) return raw.map(String);
    try {
      const parsed = JSON.parse(String(raw ?? '[]'));
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
}
