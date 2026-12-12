import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import vercelHandler from '../api/index.ts';
import { setTestDb } from '../server/db.ts';
import { SqliteAdapter } from '../server/sqlite-db.ts';

let baseUrl = '';
let server: http.Server;

describe('Vercel serverless entrypoint (api/index.ts)', () => {
  beforeAll(async () => {
    await setTestDb(new SqliteAdapter(':memory:'));
    server = http.createServer(vercelHandler);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await setTestDb(null);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('serves /api/health and /api/health/db with JSON 200', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = (await healthRes.json()) as { success: boolean };
    expect(healthJson.success).toBe(true);

    const dbRes = await fetch(`${baseUrl}/api/health/db`);
    expect(dbRes.status).toBe(200);
    const dbJson = (await dbRes.json()) as { data: { schemaReady: boolean; tableCount: number } };
    expect(dbJson.data.schemaReady).toBe(true);
    expect(dbJson.data.tableCount).toBe(21);
  });

  it('returns JSON 401 on protected routes and JSON 404 on unknown routes', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/ai/conversations`);
    expect(unauthRes.status).toBe(401);
    const unauthJson = (await unauthRes.json()) as { success: boolean; code: string };
    expect(unauthJson).toMatchObject({ success: false, code: 'UNAUTHORIZED' });

    const notFoundRes = await fetch(`${baseUrl}/api/does-not-exist`);
    expect(notFoundRes.status).toBe(404);
    const notFoundJson = (await notFoundRes.json()) as { success: boolean; code: string };
    expect(notFoundJson).toMatchObject({ success: false, code: 'API_NOT_FOUND' });
  });
});
