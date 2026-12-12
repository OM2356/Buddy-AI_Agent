import path from 'node:path';
import type { DbHealthStatus } from '../shared/types.ts';
import { PostgresAdapter } from './pg-db.ts';
import { EXPECTED_TABLES, PG_SCHEMA_MIGRATIONS } from './pg-schema.ts';
import { seedDatabase } from './seed.ts';

export type SqlParam = string | number | null;

export interface DbAdapter {
  readonly engine: 'postgres' | 'sqlite';
  query<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | null>;
  execute(sql: string, params?: SqlParam[]): Promise<void>;
  execRaw(sql: string): Promise<void>;
  listTableNames(): Promise<string[]>;
  close(): Promise<void>;
}

export class DatabaseNotPersistentError extends Error {
  readonly code = 'DATABASE_NOT_PERSISTENT';
  readonly status = 503;
  constructor() {
    super(
      'DATABASE_URL is required in production, Vercel, and Railway environments. Configure a PostgreSQL (Neon) connection string.'
    );
  }
}

let cachedAdapter: DbAdapter | null = null;
let initPromise: Promise<DbAdapter> | null = null;

export function getConfiguredDbEngine(): 'postgres' | 'sqlite' {
  return process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0
    ? 'postgres'
    : 'sqlite';
}

export function isProductionWithoutDatabase(): boolean {
  const isProdOrHosted =
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL === '1' ||
    Boolean(process.env.RAILWAY_ENVIRONMENT);
  return isProdOrHosted && !process.env.DATABASE_URL?.trim() && process.env.ALLOW_SQLITE_IN_PROD !== '1';
}

export async function createDbAdapter(overridePath?: string): Promise<DbAdapter> {
  if (overridePath) {
    const { SqliteAdapter } = await import('./sqlite-db.ts');
    return new SqliteAdapter(overridePath);
  }
  if (isProductionWithoutDatabase()) {
    throw new DatabaseNotPersistentError();
  }
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    return new PostgresAdapter(databaseUrl);
  }
  const { SqliteAdapter } = await import('./sqlite-db.ts');
  const localDbPath =
    process.env.SQLITE_DB_PATH?.trim() || path.resolve(process.cwd(), 'data', 'buddy-elder.db');
  return new SqliteAdapter(localDbPath);
}

export async function runMigrationsOnAdapter(adapter: DbAdapter): Promise<{ applied: string[]; skipped: string[] }> {
  const existingTables = await adapter.listTableNames();
  const appliedIds = new Set<string>();

  if (existingTables.includes('schema_migrations')) {
    const rows = await adapter.query<{ id: string }>('SELECT id FROM schema_migrations ORDER BY id');
    for (const row of rows) {
      appliedIds.add(row.id);
    }
  }

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const migration of PG_SCHEMA_MIGRATIONS) {
    if (appliedIds.has(migration.id)) {
      skipped.push(migration.id);
      continue;
    }
    await adapter.execRaw(migration.sql);
    await adapter.execute(
      `INSERT INTO schema_migrations (id, applied_at) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`,
      [migration.id, new Date().toISOString()]
    );
    applied.push(migration.id);
  }

  return { applied, skipped };
}

export async function getMigrationStatusReadOnly(adapter: DbAdapter): Promise<{
  hasMigrationsTable: boolean;
  applied: string[];
  pending: string[];
  message: string;
}> {
  const tables = await adapter.listTableNames();
  if (!tables.includes('schema_migrations')) {
    return {
      hasMigrationsTable: false,
      applied: [],
      pending: PG_SCHEMA_MIGRATIONS.map((m) => m.id),
      message: 'no migrations table yet',
    };
  }
  const rows = await adapter.query<{ id: string }>('SELECT id FROM schema_migrations ORDER BY id');
  const applied = rows.map((r) => r.id);
  const appliedSet = new Set(applied);
  const pending = PG_SCHEMA_MIGRATIONS.filter((m) => !appliedSet.has(m.id)).map((m) => m.id);
  return {
    hasMigrationsTable: true,
    applied,
    pending,
    message: pending.length === 0 ? 'all migrations applied' : `${pending.length} pending migration(s)`,
  };
}

export async function getDb(): Promise<DbAdapter> {
  if (cachedAdapter) {
    return cachedAdapter;
  }
  if (!initPromise) {
    initPromise = (async () => {
      const adapter = await createDbAdapter();
      await runMigrationsOnAdapter(adapter);
      await seedDatabase(adapter);
      cachedAdapter = adapter;
      return adapter;
    })();
  }
  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

export async function setTestDb(adapter: DbAdapter | null): Promise<void> {
  if (cachedAdapter && cachedAdapter !== adapter) {
    await cachedAdapter.close();
  }
  cachedAdapter = adapter;
  initPromise = adapter ? Promise.resolve(adapter) : null;
  if (adapter) {
    await runMigrationsOnAdapter(adapter);
    await seedDatabase(adapter);
  }
}

export async function getDbHealth(adapter?: DbAdapter): Promise<DbHealthStatus> {
  const db = adapter ?? (await getDb());
  const tables = await db.listTableNames();
  const tableSet = new Set(tables);
  const missingTables = EXPECTED_TABLES.filter((t) => !tableSet.has(t));
  const schemaReady = missingTables.length === 0;
  let migrationCount = 0;
  if (tableSet.has('schema_migrations')) {
    const rows = await db.query<{ id: string }>('SELECT id FROM schema_migrations');
    migrationCount = rows.length;
  }
  return {
    ok: schemaReady,
    connected: true,
    engine: db.engine,
    schemaReady,
    tableCount: tables.length,
    expectedTableCount: EXPECTED_TABLES.length,
    missingTables,
    migrationCount,
  };
}
