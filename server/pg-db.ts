import { Pool } from 'pg';
import type { SqlParam } from './sqlite-db.ts';

export class PostgresAdapter {
  readonly engine = 'postgres' as const;
  private pool: Pool;

  constructor(connectionString: string) {
    const isLocal =
      connectionString.includes('localhost') ||
      connectionString.includes('127.0.0.1');
    this.pool = new Pool({
      connectionString,
      max: process.env.VERCEL === '1' ? 3 : 10,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const result = await this.pool.query(sql, params);
    return result.rows as T[];
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql: string, params: SqlParam[] = []): Promise<void> {
    await this.pool.query(sql, params);
  }

  async execRaw(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async listTableNames(): Promise<string[]> {
    const rows = await this.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`
    );
    return rows.map((r) => r.table_name);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
