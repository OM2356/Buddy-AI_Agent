import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';

export type SqlParam = string | number | null;

export class SqliteUnavailableError extends Error {
  readonly code = 'SQLITE_UNAVAILABLE';
  readonly status = 503;
  constructor(detail?: string) {
    super(
      detail ||
        'Local SQLite (node:sqlite) is unavailable in this Node runtime. Configure DATABASE_URL for PostgreSQL or use Node >= 22.5.'
    );
  }
}

export function convertPgSqlToSqlite(sql: string, params: SqlParam[]): { sql: string; params: SqlParam[] } {
  const orderedParams: SqlParam[] = [];
  const converted = sql.replace(/\$(\d+)/g, (_match, idxStr: string) => {
    const idx = Number(idxStr) - 1;
    if (idx < 0 || idx >= params.length) {
      throw new Error(`Missing SQL parameter $${idxStr}`);
    }
    orderedParams.push(params[idx]);
    return '?';
  });
  return { sql: converted, params: orderedParams };
}

function resolveWritableDbPath(requestedPath: string): string {
  if (requestedPath === ':memory:') return requestedPath;
  const targetDir = path.dirname(requestedPath);
  try {
    fs.mkdirSync(targetDir, { recursive: true });
    fs.accessSync(targetDir, fs.constants.W_OK);
    return requestedPath;
  } catch {
    const fallback = path.join(os.tmpdir(), path.basename(requestedPath) || 'buddy-elder.db');
    console.warn(
      `[Buddy DB] Data directory "${targetDir}" is not writable; falling back to temporary SQLite path "${fallback}".`
    );
    return fallback;
  }
}

export class SqliteAdapter {
  readonly engine = 'sqlite' as const;
  readonly dbPath: string;
  private db: DatabaseSyncType | null = null;
  private initPromise: Promise<DatabaseSyncType> | null = null;
  private closed = false;

  constructor(dbPath: string) {
    this.dbPath = resolveWritableDbPath(dbPath);
  }

  private async getConn(): Promise<DatabaseSyncType> {
    if (this.closed) {
      throw new Error('SQLite connection is closed.');
    }
    if (this.db) return this.db;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        try {
          const sqliteMod = await import('node:sqlite');
          const conn = new sqliteMod.DatabaseSync(this.dbPath);
          conn.exec('PRAGMA foreign_keys = ON;');
          conn.exec('PRAGMA journal_mode = WAL;');
          this.db = conn;
          return conn;
        } catch (err) {
          this.initPromise = null;
          throw new SqliteUnavailableError(err instanceof Error ? err.message : undefined);
        }
      })();
    }
    return this.initPromise;
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const db = await this.getConn();
    const { sql: sqliteSql, params: sqliteParams } = convertPgSqlToSqlite(sql, params);
    const stmt = db.prepare(sqliteSql);
    return stmt.all(...sqliteParams) as T[];
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql: string, params: SqlParam[] = []): Promise<void> {
    const db = await this.getConn();
    const { sql: sqliteSql, params: sqliteParams } = convertPgSqlToSqlite(sql, params);
    const stmt = db.prepare(sqliteSql);
    stmt.run(...sqliteParams);
  }

  async execRaw(sql: string): Promise<void> {
    const db = await this.getConn();
    db.exec(sql);
  }

  async listTableNames(): Promise<string[]> {
    const rows = await this.query<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
    );
    return rows.map((r) => r.name);
  }

  async close(): Promise<void> {
    if (!this.closed) {
      this.closed = true;
      if (this.db) {
        this.db.close();
        this.db = null;
      }
    }
  }
}
