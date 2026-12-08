import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type {
  AlternateAddress,
  PrintLogEntry,
  ShiftCode,
  ShiftRepresentative,
  UpdateShiftRepresentative,
  UpsertAlternateAddress,
} from '@pisa/shared';
import { hashPassword } from '../auth/password.util';
import { DEFAULT_ADDRESSES, DEFAULT_SHIFTS, getDefaultUsers } from './default-seed';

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

    // eslint-disable-next-line @typescript-eslint/no-var-requires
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
      CREATE TABLE IF NOT EXISTS shift_representatives (
        shift_code TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        schedule TEXT NOT NULL,
        representative_name TEXT NOT NULL,
        role_title TEXT NOT NULL,
        notary_power TEXT NOT NULL DEFAULT '',
        seal_code TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 0,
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

    const shiftCount = Number(db.prepare('SELECT COUNT(*) as c FROM shift_representatives').get()?.c ?? 0);
    if (shiftCount === 0) {
      const stmt = db.prepare(
        `INSERT INTO shift_representatives
          (shift_code, label, schedule, representative_name, role_title, notary_power, seal_code, is_active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const s of DEFAULT_SHIFTS) {
        stmt.run(
          s.shiftCode,
          s.label,
          s.schedule,
          s.representativeName,
          s.roleTitle,
          s.notaryPower,
          s.sealCode,
          s.isActive ? 1 : 0,
          now,
        );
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
    const shiftCount = await this.prisma.shiftRepresentative.count();
    if (shiftCount === 0) {
      for (const s of DEFAULT_SHIFTS) {
        await this.prisma.shiftRepresentative.create({ data: s });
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

  // --- Shift Representatives ---
  async listShifts(): Promise<ShiftRepresentative[]> {
    const order: Record<ShiftCode, number> = { MATUTINO: 1, VESPERTINO: 2, NOCTURNO: 3 };
    if (this.engine === 'postgres') {
      const rows = await this.prisma.shiftRepresentative.findMany();
      return rows
        .map((r: any) => ({ ...r, shiftCode: r.shiftCode as ShiftCode, updatedAt: r.updatedAt.toISOString() }))
        .sort((a: ShiftRepresentative, b: ShiftRepresentative) => order[a.shiftCode] - order[b.shiftCode]);
    }
    const rows = this.sqlite!.prepare('SELECT * FROM shift_representatives').all();
    return rows
      .map(this.mapSqliteShift)
      .sort((a, b) => order[a.shiftCode] - order[b.shiftCode]);
  }

  async getActiveShift(): Promise<ShiftRepresentative> {
    const shifts = await this.listShifts();
    return shifts.find((s) => s.isActive) ?? shifts[0];
  }

  async updateShift(shiftCode: ShiftCode, data: UpdateShiftRepresentative): Promise<ShiftRepresentative | null> {
    if (this.engine === 'postgres') {
      const existing = await this.prisma.shiftRepresentative.findUnique({ where: { shiftCode } });
      if (!existing) return null;
      const r = await this.prisma.shiftRepresentative.update({ where: { shiftCode }, data });
      return { ...r, shiftCode: r.shiftCode as ShiftCode, updatedAt: r.updatedAt.toISOString() };
    }
    const existing = this.sqlite!.prepare('SELECT * FROM shift_representatives WHERE shift_code = ?').get(shiftCode);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.sqlite!
      .prepare(
        `UPDATE shift_representatives
         SET label = ?, schedule = ?, representative_name = ?, role_title = ?, notary_power = ?, seal_code = ?, updated_at = ?
         WHERE shift_code = ?`,
      )
      .run(
        data.label,
        data.schedule,
        data.representativeName,
        data.roleTitle,
        data.notaryPower,
        data.sealCode,
        now,
        shiftCode,
      );
    const updated = this.sqlite!.prepare('SELECT * FROM shift_representatives WHERE shift_code = ?').get(shiftCode)!;
    return this.mapSqliteShift(updated);
  }

  async activateShift(shiftCode: ShiftCode): Promise<ShiftRepresentative | null> {
    if (this.engine === 'postgres') {
      const existing = await this.prisma.shiftRepresentative.findUnique({ where: { shiftCode } });
      if (!existing) return null;
      await this.prisma.$transaction([
        this.prisma.shiftRepresentative.updateMany({ data: { isActive: false } }),
        this.prisma.shiftRepresentative.update({ where: { shiftCode }, data: { isActive: true } }),
      ]);
      const r = await this.prisma.shiftRepresentative.findUnique({ where: { shiftCode } });
      return { ...r, shiftCode: r.shiftCode as ShiftCode, updatedAt: r.updatedAt.toISOString() };
    }
    const existing = this.sqlite!.prepare('SELECT * FROM shift_representatives WHERE shift_code = ?').get(shiftCode);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.sqlite!.exec('BEGIN');
    try {
      this.sqlite!.prepare('UPDATE shift_representatives SET is_active = 0').run();
      this.sqlite!
        .prepare('UPDATE shift_representatives SET is_active = 1, updated_at = ? WHERE shift_code = ?')
        .run(now, shiftCode);
      this.sqlite!.exec('COMMIT');
    } catch (err) {
      this.sqlite!.exec('ROLLBACK');
      throw err;
    }
    const updated = this.sqlite!.prepare('SELECT * FROM shift_representatives WHERE shift_code = ?').get(shiftCode)!;
    return this.mapSqliteShift(updated);
  }

  private mapSqliteShift(row: Record<string, unknown>): ShiftRepresentative {
    return {
      shiftCode: String(row.shift_code) as ShiftCode,
      label: String(row.label),
      schedule: String(row.schedule),
      representativeName: String(row.representative_name),
      roleTitle: String(row.role_title),
      notaryPower: String(row.notary_power ?? ''),
      sealCode: String(row.seal_code ?? ''),
      isActive: Boolean(row.is_active),
      updatedAt: String(row.updated_at),
    };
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
