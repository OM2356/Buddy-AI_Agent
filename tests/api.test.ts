import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildBuddySystemPrompt,
  evaluateScamHeuristic,
  validateGeminiModelName,
} from '../server/ai.ts';
import { createApp } from '../server/app.ts';
import {
  getDbHealth,
  getMigrationStatusReadOnly,
  setTestDb,
} from '../server/db.ts';
import { EXPECTED_TABLES, PG_SCHEMA_MIGRATIONS } from '../server/pg-schema.ts';
import { resetRateLimitsForTests } from '../server/rate-limit.ts';
import { SqliteAdapter } from '../server/sqlite-db.ts';

let baseUrl = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

async function apiReq(
  pathname: string,
  options: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}
) {
  const headers: Record<string, string> = {
    ...(options.headers || {}),
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.method && options.method !== 'GET') {
    headers['X-Requested-With'] = 'XMLHttpRequest';
  }
  if (options.cookie) {
    headers['Cookie'] = options.cookie;
  }
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, setCookie, text, json };
}

function extractCookieValue(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

describe('Buddy Elder AI API & Security Integration Suite', () => {
  beforeAll(async () => {
    const adapter = new SqliteAdapter(':memory:');
    await setTestDb(adapter);
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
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

  beforeEach(() => {
    resetRateLimitsForTests();
    delete process.env.ADMIN_PASSCODE;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
  });

  it('matches migrations/001_initial.sql exactly with server/pg-schema.ts and verifies 21 tables', async () => {
    const sqlPath = path.resolve(process.cwd(), 'migrations', '001_initial.sql');
    const diskSql = fs.readFileSync(sqlPath, 'utf8').trim();
    expect(PG_SCHEMA_MIGRATIONS[0].sql.trim()).toBe(diskSql);

    const health = await apiReq('/api/health/db');
    expect(health.status).toBe(200);
    expect(health.json?.success).toBe(true);
    const data = health.json?.data as {
      schemaReady: boolean;
      tableCount: number;
      expectedTableCount: number;
      missingTables: string[];
    };
    expect(data.schemaReady).toBe(true);
    expect(data.expectedTableCount).toBe(21);
    expect(data.tableCount).toBe(EXPECTED_TABLES.length);
    expect(data.missingTables).toEqual([]);
  });

  it('keeps db:migrate:status truly read-only when no migrations table exists', async () => {
    const fresh = new SqliteAdapter(':memory:');
    try {
      const status = await getMigrationStatusReadOnly(fresh);
      expect(status.hasMigrationsTable).toBe(false);
      expect(status.message).toBe('no migrations table yet');
      const tables = await fresh.listTableNames();
      expect(tables).toEqual([]);
    } finally {
      await fresh.close();
    }
  });

  it('persists registered users across database close and reopen', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'buddy-persist-'));
    const dbFile = path.join(tmpDir, 'persist.db');
    try {
      const db1 = new SqliteAdapter(dbFile);
      await setTestDb(db1);
      const reg = await apiReq('/api/auth/register', {
        method: 'POST',
        body: {
          email: 'persist@example.com',
          password: 'Password123!',
          displayName: 'Persist Senior',
          role: 'senior',
          language: 'en',
        },
      });
      expect(reg.status).toBe(201);
      await db1.close();

      const db2 = new SqliteAdapter(dbFile);
      await setTestDb(db2);
      const login = await apiReq('/api/auth/login', {
        method: 'POST',
        body: { email: 'persist@example.com', password: 'Password123!' },
      });
      expect(login.status).toBe(200);
      expect((login.json?.data as { user: { email: string } }).user.email).toBe('persist@example.com');
    } finally {
      // Restore fresh in-memory DB for subsequent tests
      await setTestDb(new SqliteAdapter(':memory:'));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('returns JSON 404 for unknown API routes and JSON 401 for unauthenticated protected routes', async () => {
    const missing = await apiReq('/api/does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.headers.get('content-type')).toContain('application/json');
    expect(missing.json).toMatchObject({ success: false, code: 'API_NOT_FOUND' });

    const protectedRes = await apiReq('/api/ai/conversations');
    expect(protectedRes.status).toBe(401);
    expect(protectedRes.headers.get('content-type')).toContain('application/json');
    expect(protectedRes.json).toMatchObject({ success: false, code: 'UNAUTHORIZED' });
  });

  it('fails closed in production when DATABASE_URL or JWT_SECRET is missing', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevJwt = process.env.JWT_SECRET;
    const prevDb = process.env.DATABASE_URL;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.JWT_SECRET;
      process.env.DATABASE_URL = 'postgres://user:pass@localhost:5432/nonexistent';
      const missingJwt = await apiReq('/api/auth/login', {
        method: 'POST',
        body: { email: 'a@b.com', password: 'Password123!' },
      });
      expect(missingJwt.status).toBe(401);
      // Verify signSessionJwt fails closed when JWT_SECRET is absent in production:
      const { signSessionJwt } = await import('../server/auth.ts');
      expect(() => signSessionJwt({ sub: 'u1', role: 'senior', jti: 'j1' })).toThrow(/JWT_SECRET/);

      delete process.env.DATABASE_URL;
      const { isProductionWithoutDatabase } = await import('../server/db.ts');
      expect(isProductionWithoutDatabase()).toBe(true);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevJwt === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = prevJwt;
      if (prevDb === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDb;
    }
  });

  it('enforces register, wrong password, cookie session persistence, server-side logout, and cross-user isolation', async () => {
    const regA = await apiReq('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'usera@example.com',
        password: 'Password123!',
        displayName: 'User A',
        role: 'senior',
        language: 'en',
      },
    });
    expect(regA.status).toBe(201);
    const cookieA = extractCookieValue(regA.setCookie);
    expect(cookieA).toContain('buddy_session=');

    const wrongPwd = await apiReq('/api/auth/login', {
      method: 'POST',
      body: { email: 'usera@example.com', password: 'WrongPassword!' },
    });
    expect(wrongPwd.status).toBe(401);

    const meA = await apiReq('/api/auth/me', { cookie: cookieA });
    expect(meA.status).toBe(200);

    // User B creates a reminder; User A must not touch it
    const regB = await apiReq('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'userb@example.com',
        password: 'Password123!',
        displayName: 'User B',
        role: 'senior',
        language: 'en',
      },
    });
    const cookieB = extractCookieValue(regB.setCookie);
    const remB = await apiReq('/api/reminders', {
      method: 'POST',
      cookie: cookieB,
      body: {
        title: 'User B Medicine',
        category: 'medication',
        dueAt: '2026-12-12T10:00',
        recurrence: 'daily',
        channel: 'app',
      },
    });
    const remBId = (remB.json?.data as { reminder: { id: string } }).reminder.id;
    const crossRead = await apiReq(`/api/reminders/${remBId}/ack`, { method: 'POST', cookie: cookieA });
    expect(crossRead.status).toBe(404);

    // Senior cannot access admin routes
    const adminBlock = await apiReq('/api/admin/overview', { cookie: cookieA });
    expect(adminBlock.status).toBe(403);

    // Logout invalidates session server-side
    const logout = await apiReq('/api/auth/logout', { method: 'POST', cookie: cookieA });
    expect(logout.status).toBe(200);
    const afterLogout = await apiReq('/api/auth/me', { cookie: cookieA });
    expect(afterLogout.status).toBe(401);
  });

  it('handles AI missing key 503, model validation, multilingual guardrails, and heuristic scam fallback', async () => {
    expect(() => validateGeminiModelName('gemini-1.5-flash')).toThrow();
    expect(() => validateGeminiModelName('bad model!')).toThrow();
    expect(validateGeminiModelName('gemini-2.5-flash')).toBe('gemini-2.5-flash');

    for (const lang of ['en', 'hi', 'mr', 'hinglish'] as const) {
      const prompt = buildBuddySystemPrompt(lang, 'Asha');
      expect(prompt).toContain('NEVER ask the user for their OTP');
      expect(prompt).toContain('NEVER diagnose');
      expect(prompt).toContain('112');
    }

    const reg = await apiReq('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'ai@example.com',
        password: 'Password123!',
        displayName: 'AI Tester',
        role: 'senior',
        language: 'en',
      },
    });
    const cookie = extractCookieValue(reg.setCookie);

    const missingKey = await apiReq('/api/ai/chat', {
      method: 'POST',
      cookie,
      body: { message: 'How do I send a WhatsApp photo?' },
    });
    expect(missingKey.status).toBe(503);
    expect(missingKey.json).toMatchObject({ success: false, code: 'MISSING_API_KEY' });

    const red = await apiReq('/api/scam/check', {
      method: 'POST',
      cookie,
      body: {
        inputText: 'Your KYC is suspended. Share OTP and install AnyDesk in 2 hours.',
        channel: 'sms',
      },
    });
    expect(red.status).toBe(201);
    expect((red.json?.data as { result: { riskLevel: string; source: string } }).result).toMatchObject({
      riskLevel: 'RED',
      source: 'heuristic_fallback',
    });

    const yellow = evaluateScamHeuristic('Please click bit.ly/verify-now to view details.', 'en');
    expect(yellow.riskLevel).toBe('YELLOW');

    const green = evaluateScamHeuristic('Mom, dinner is ready at 8pm.', 'en');
    expect(green.riskLevel).toBe('GREEN');
  });

  it('deduplicates same-day check-ins, persists lesson progress, and enforces caregiver permission levels & revocation', async () => {
    const seniorReg = await apiReq('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'senior1@example.com',
        password: 'Password123!',
        displayName: 'Senior One',
        role: 'senior',
        language: 'hi',
      },
    });
    const seniorCookie = extractCookieValue(seniorReg.setCookie);

    // Same-day check-in dedupe
    const c1 = await apiReq('/api/checkins', {
      method: 'POST',
      cookie: seniorCookie,
      body: { mood: 3, energy: 3, painLevel: 2, hydrationOk: true, medsTaken: false, note: 'Morning' },
    });
    expect(c1.status).toBe(201);
    const c2 = await apiReq('/api/checkins', {
      method: 'POST',
      cookie: seniorCookie,
      body: { mood: 5, energy: 4, painLevel: 1, hydrationOk: true, medsTaken: true, note: 'Evening better' },
    });
    expect(c2.status).toBe(200);
    expect((c2.json?.data as { deduplicated: boolean }).deduplicated).toBe(true);
    const listCheckins = await apiReq('/api/checkins', { cookie: seniorCookie });
    expect((listCheckins.json?.data as { checkins: unknown[] }).checkins.length).toBe(1);

    // Lesson progress persistence
    const prog = await apiReq('/api/lessons/never-share-otp-or-pin/progress', {
      method: 'POST',
      cookie: seniorCookie,
      body: { completedSteps: [0, 1, 2], completed: true },
    });
    expect(prog.status).toBe(200);
    const lessonsRes = await apiReq('/api/lessons', { cookie: seniorCookie });
    const otpLesson = (lessonsRes.json?.data as { lessons: Array<{ slug: string; completed: boolean }> }).lessons.find(
      (l) => l.slug === 'never-share-otp-or-pin'
    );
    expect(otpLesson?.completed).toBe(true);

    // Caregiver invite + minimal/balanced/full + revoke
    const inv = await apiReq('/api/permissions/invite', { method: 'POST', cookie: seniorCookie });
    expect(inv.status).toBe(201);
    const inviteCode = (inv.json?.data as { code: string }).code;

    const cgReg = await apiReq('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'cg1@example.com',
        password: 'Password123!',
        displayName: 'Caregiver One',
        role: 'caregiver',
        language: 'en',
      },
    });
    const cgCookie = extractCookieValue(cgReg.setCookie);
    const redeem = await apiReq('/api/permissions/redeem', {
      method: 'POST',
      cookie: cgCookie,
      body: { code: inviteCode, permissionLevel: 'minimal' },
    });
    expect(redeem.status).toBe(201);
    const { linkId, seniorId } = redeem.json?.data as { linkId: string; seniorId: string };

    // Minimal hides latestCheckin
    const minimalSum = await apiReq(`/api/caregiver/seniors/${seniorId}/summary`, { cookie: cgCookie });
    expect((minimalSum.json?.data as { summary: { latestCheckin: unknown } }).summary.latestCheckin).toBeNull();

    // Upgrade to full exposes note
    await apiReq(`/api/permissions/links/${linkId}`, {
      method: 'PATCH',
      cookie: seniorCookie,
      body: { permissionLevel: 'full' },
    });
    const fullSum = await apiReq(`/api/caregiver/seniors/${seniorId}/summary`, { cookie: cgCookie });
    expect(
      (fullSum.json?.data as { summary: { latestCheckin: { note: string } } }).summary.latestCheckin.note
    ).toBe('Evening better');

    // Revoke blocks immediately
    await apiReq(`/api/permissions/links/${linkId}`, {
      method: 'PATCH',
      cookie: seniorCookie,
      body: { status: 'revoked' },
    });
    const revokedSum = await apiReq(`/api/caregiver/seniors/${seniorId}/summary`, { cookie: cgCookie });
    expect(revokedSum.status).toBe(403);
  });

  it('supports reminder fail/retry/ack, senior-owned messaging onboarding, admin passcode flows, export, and account deletion', async () => {
    process.env.ADMIN_PASSCODE = 'admin-secret-2026';

    const seniorReg = await apiReq('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'remuser@example.com',
        password: 'Password123!',
        displayName: 'Rem User',
        role: 'senior',
        language: 'en',
      },
    });
    const seniorCookie = extractCookieValue(seniorReg.setCookie);

    // Reminders lifecycle
    const created = await apiReq('/api/reminders', {
      method: 'POST',
      cookie: seniorCookie,
      body: {
        title: 'Take Calcium',
        category: 'medication',
        dueAt: '2026-12-12T09:00',
        recurrence: 'daily',
        channel: 'app',
      },
    });
    const remId = (created.json?.data as { reminder: { id: string } }).reminder.id;
    await apiReq(`/api/reminders/${remId}/fail`, { method: 'POST', cookie: seniorCookie, body: { reason: 'Offline' } });
    const retried = await apiReq(`/api/reminders/${remId}/retry`, { method: 'POST', cookie: seniorCookie });
    expect((retried.json?.data as { retryCount: number; status: string }).retryCount).toBe(1);
    const acked = await apiReq(`/api/reminders/${remId}/ack`, { method: 'POST', cookie: seniorCookie });
    expect((acked.json?.data as { status: string }).status).toBe('acknowledged');

    // Messaging onboarding requires ownedBySenior: true and stays pending_hello
    const badOnboard = await apiReq('/api/messaging/onboard', {
      method: 'POST',
      cookie: seniorCookie,
      body: { channel: 'whatsapp', phoneE164: '+919876543210', ownedBySenior: false },
    });
    expect(badOnboard.status).toBe(400);

    const onboard = await apiReq('/api/messaging/onboard', {
      method: 'POST',
      cookie: seniorCookie,
      body: { channel: 'whatsapp', phoneE164: '+919876543210', ownedBySenior: true },
    });
    expect(onboard.status).toBe(201);
    const ch = (onboard.json?.data as { channel: { id: string; status: string; helloToken: string } }).channel;
    expect(ch.status).toBe('pending_hello');
    expect(ch.helloToken).toMatch(/^HELLO-/);

    // Caregiver verifies admin passcode -> verifies HELLO -> views users & feedback
    const cgReg = await apiReq('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'adminpass@example.com',
        password: 'Password123!',
        displayName: 'Admin Candidate',
        role: 'caregiver',
        language: 'en',
      },
    });
    const adminCookie = extractCookieValue(cgReg.setCookie);
    const verifyPass = await apiReq('/api/admin/verify-passcode', {
      method: 'POST',
      cookie: adminCookie,
      body: { passcode: 'admin-secret-2026' },
    });
    expect(verifyPass.status).toBe(200);
    const newAdminCookie = extractCookieValue(verifyPass.setCookie) || adminCookie;

    const verifyHello = await apiReq(`/api/admin/messaging/${ch.id}/verify-hello`, {
      method: 'POST',
      cookie: newAdminCookie,
      body: { helloToken: ch.helloToken },
    });
    expect(verifyHello.status).toBe(200);
    expect((verifyHello.json?.data as { status: string }).status).toBe('backend_verified');

    const exp = await apiReq('/api/auth/export', { cookie: seniorCookie });
    expect(exp.status).toBe(200);
    const del = await apiReq('/api/auth/account', { method: 'DELETE', cookie: seniorCookie });
    expect(del.status).toBe(200);
    const afterDel = await apiReq('/api/auth/me', { cookie: seniorCookie });
    expect(afterDel.status).toBe(401);
  });

  it('supports Bearer-only iframe auth (cookies blocked), /api/auth/session refresh, same-origin CORS, and expanded /api/health', async () => {
    const host = new URL(baseUrl).host;
    const health = await apiReq('/api/health', {
      headers: { Origin: `http://${host}` },
    });
    expect(health.status).toBe(200);
    expect(health.headers.get('access-control-allow-origin')).toBe(`http://${host}`);
    expect(health.json?.data).toMatchObject({
      ok: true,
      environment: 'local-or-aistudio',
      database: { engine: 'sqlite', connected: true },
      auth: { cookieMode: 'lax-http' },
    });

    // Register & get Bearer token without sending any Cookie header
    const reg = await apiReq('/api/auth/register', {
      method: 'POST',
      headers: { Origin: `http://${host}` },
      body: {
        email: 'bearer@example.com',
        password: 'Password123!',
        displayName: 'Bearer Senior',
        role: 'senior',
        language: 'en',
      },
    });
    expect(reg.status).toBe(201);
    const token = (reg.json?.data as { token: string }).token;
    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThan(20);

    // Refresh via /api/auth/session using Bearer only (no Cookie header)
    const session = await apiReq('/api/auth/session', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(session.status).toBe(200);
    expect((session.json?.data as { user: { email: string } }).user.email).toBe('bearer@example.com');

    // Scam check using Bearer only
    const scam = await apiReq('/api/scam/check', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: { inputText: 'Share your OTP now to avoid account suspension', channel: 'sms' },
    });
    expect(scam.status).toBe(201);

    // Logout with Bearer revokes server-side session
    const logout = await apiReq('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(logout.status).toBe(200);

    const afterLogout = await apiReq('/api/auth/session', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(afterLogout.status).toBe(401);
  });
});
