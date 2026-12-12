import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { UserProfile, UserRole } from '../shared/types.ts';
import type { DbAdapter } from './db.ts';

export const SESSION_COOKIE_NAME = 'buddy_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

let ephemeralDevSecret: string | null = null;

export class MissingJwtSecretError extends Error {
  readonly code = 'JWT_SECRET_MISSING';
  readonly status = 503;
  constructor() {
    super('JWT_SECRET (>= 16 characters) is required in production.');
  }
}

export function isJwtSecretConfigured(): boolean {
  const configured = process.env.JWT_SECRET?.trim();
  return Boolean(configured && configured.length >= 16);
}

export function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  const isProd = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

  if (configured && configured.length >= 16) {
    return configured;
  }

  if (isProd) {
    throw new MissingJwtSecretError();
  }

  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralDevSecret;
}

export function getCookieMode(req?: Request): 'none-secure-partitioned' | 'lax-http' {
  if (req) {
    const proto = req.headers['x-forwarded-proto'];
    const https =
      (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') ||
      req.secure ||
      process.env.VERCEL === '1';
    return https ? 'none-secure-partitioned' : 'lax-http';
  }
  return process.env.VERCEL === '1' || process.env.NODE_ENV === 'production'
    ? 'none-secure-partitioned'
    : 'lax-http';
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const expected = Buffer.from(hexKey, 'hex');
  const actual = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function base64UrlDecode(input: string): string {
  const padLen = (4 - (input.length % 4)) % 4;
  const padded = input.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat(padLen);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export interface SessionJwtPayload {
  sub: string;
  role: UserRole;
  jti: string;
  iat: number;
  exp: number;
}

export function signSessionJwt(payload: Omit<SessionJwtPayload, 'iat' | 'exp'>, ttlSeconds = SESSION_TTL_SECONDS): string {
  const secret = getJwtSecret();
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: SessionJwtPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds,
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload));
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto.createHmac('sha256', secret).update(signingInput).digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

export function verifySessionJwt(token: string): SessionJwtPayload | null {
  const secret = getJwtSecret();
  const segments = token.split('.');
  if (segments.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = segments;
  const signingInput = `${headerB64}.${payloadB64}`;
  const expectedSig = base64UrlEncode(crypto.createHmac('sha256', secret).update(signingInput).digest());
  const expectedBuf = Buffer.from(expectedSig);
  const actualBuf = Buffer.from(sigB64);
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64)) as SessionJwtPayload;
    if (!payload.sub || !payload.jti || !payload.exp) return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function extractTokenFromRequest(req: Request): { token: string | null; viaCookie: boolean } {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  return { token: null, viaCookie: false };
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') {
    return true;
  }
  return req.secure || process.env.VERCEL === '1';
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

interface DbUserRow {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  language: UserProfile['language'];
  text_size: UserProfile['textSize'];
  high_contrast: number;
  theme: UserProfile['theme'];
  phone: string | null;
  created_at: string;
  deleted_at: string | null;
}

export function mapUserRow(row: DbUserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    language: row.language,
    textSize: row.text_size,
    highContrast: Boolean(row.high_contrast),
    theme: row.theme,
    phone: row.phone,
    createdAt: row.created_at,
  };
}

export async function createServerSession(
  db: DbAdapter,
  user: UserProfile,
  req: Request,
  ipAddress: string
): Promise<string> {
  const jti = crypto.randomUUID();
  const token = signSessionJwt({ sub: user.id, role: user.role, jti });
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 240) : null;

  await db.execute(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, revoked_at, created_at, user_agent, ip_address)
     VALUES ($1, $2, $3, $4, NULL, $5, $6, $7)`,
    [jti, user.id, sha256Hex(token), expires.toISOString(), now.toISOString(), ua, ipAddress]
  );

  return token;
}

export async function authenticateRequest(
  db: DbAdapter,
  req: Request
): Promise<{ user: UserProfile; sessionId: string; viaCookie: boolean } | null> {
  const { token, viaCookie } = extractTokenFromRequest(req);
  if (!token) return null;

  const payload = verifySessionJwt(token);
  if (!payload) return null;

  const session = await db.queryOne<{
    id: string;
    user_id: string;
    token_hash: string;
    expires_at: string;
    revoked_at: string | null;
  }>(
    `SELECT id, user_id, token_hash, expires_at, revoked_at FROM sessions WHERE id = $1 AND user_id = $2`,
    [payload.jti, payload.sub]
  );

  if (!session || session.revoked_at) return null;
  if (session.token_hash !== sha256Hex(token)) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) return null;

  const userRow = await db.queryOne<DbUserRow>(
    `SELECT id, email, display_name, role, language, text_size, high_contrast, theme, phone, created_at, deleted_at
     FROM users WHERE id = $1`,
    [payload.sub]
  );
  if (!userRow || userRow.deleted_at) return null;

  return {
    user: mapUserRow(userRow),
    sessionId: session.id,
    viaCookie,
  };
}
