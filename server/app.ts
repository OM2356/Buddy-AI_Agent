import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type {
  AiConversation,
  AiMessage,
  CaregiverLinkView,
  CaregiverSeniorSummary,
  DailyCheckin,
  EmergencyContactItem,
  LessonItem,
  MessagingChannelItem,
  PermissionLevel,
  ReminderItem,
  ScamCheckResult,
  SupportedLanguage,
  UserProfile,
} from '../shared/types.ts';
import {
  AiUpstreamError,
  MissingApiKeyError,
  analyzeScam,
  generateBuddyReply,
  isGeminiConfigured,
  resolveGeminiModels,
} from './ai.ts';
import {
  MissingJwtSecretError,
  authenticateRequest,
  clearSessionCookie,
  createServerSession,
  getCookieMode,
  hashPassword,
  isJwtSecretConfigured,
  mapUserRow,
  setSessionCookie,
  verifyPassword,
} from './auth.ts';
import {
  DatabaseNotPersistentError,
  getConfiguredDbEngine,
  getDb,
  getDbHealth,
  type DbAdapter,
} from './db.ts';
import { checkRateLimit, getClientIp } from './rate-limit.ts';

function ok<T>(res: Response, data: T, status = 200): void {
  res.status(status).json({ success: true, data });
}

function fail(res: Response, status: number, code: string, error: string): void {
  res.status(status).json({ success: false, code, error });
}

function getAllowedOrigins(req: Request): Set<string> {
  const origins = new Set<string>();
  const raw = [process.env.ALLOWED_ORIGINS, process.env.APP_URL].filter(Boolean).join(',');
  for (const item of raw.split(',')) {
    const trimmed = item.trim().replace(/\/+$/, '');
    if (trimmed) origins.add(trimmed);
  }
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (typeof host === 'string' && host.trim()) {
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto = typeof protoHeader === 'string' ? protoHeader.split(',')[0].trim() : 'http';
    origins.add(`${proto}://${host.trim()}`);
    origins.add(`https://${host.trim()}`);
    origins.add(`http://${host.trim()}`);
  }
  return origins;
}

function isOriginAllowed(origin: string, req: Request): boolean {
  const normalized = origin.trim().replace(/\/+$/, '');
  return getAllowedOrigins(req).has(normalized);
}

async function verifyAdminPasscodeServer(db: DbAdapter, passcode: string): Promise<boolean> {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPasscode);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const row = await db.queryOne<{ value_json: string }>(
    `SELECT value_json FROM admin_settings WHERE key = $1`,
    ['admin_passcode_hash']
  );
  if (!row) return false;
  try {
    const parsed = JSON.parse(row.value_json) as { hash?: string };
    if (!parsed.hash) return false;
    return await verifyPassword(passcode, parsed.hash);
  } catch {
    return false;
  }
}

async function logAudit(
  db: DbAdapter,
  actorUserId: string | null,
  action: string,
  targetType: string,
  targetId: string | null,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  await db.execute(
    `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      crypto.randomUUID(),
      actorUserId,
      action,
      targetType,
      targetId,
      JSON.stringify(metadata),
      new Date().toISOString(),
    ]
  );
}

const registerSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
  displayName: z.string().min(2).max(80),
  role: z.enum(['senior', 'caregiver']).default('senior'),
  language: z.enum(['en', 'hi', 'mr', 'hinglish']).default('en'),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const preferencesSchema = z.object({
  displayName: z.string().min(2).max(80).optional(),
  language: z.enum(['en', 'hi', 'mr', 'hinglish']).optional(),
  textSize: z.enum(['sm', 'normal', 'lg', 'xl']).optional(),
  highContrast: z.boolean().optional(),
  theme: z.enum(['light', 'dark']).optional(),
  phone: z.string().max(24).nullable().optional(),
});

const chatSchema = z.object({
  conversationId: z.string().optional(),
  message: z.string().min(1).max(2000),
  language: z.enum(['en', 'hi', 'mr', 'hinglish']).optional(),
});

const scamSchema = z.object({
  inputText: z.string().min(3).max(4000),
  channel: z.enum(['sms', 'whatsapp', 'call', 'email', 'message']).default('message'),
  language: z.enum(['en', 'hi', 'mr', 'hinglish']).optional(),
});

const checkinSchema = z.object({
  mood: z.number().int().min(1).max(5),
  energy: z.number().int().min(1).max(5),
  painLevel: z.number().int().min(1).max(5),
  hydrationOk: z.boolean(),
  medsTaken: z.boolean(),
  note: z.string().max(600).default(''),
  checkinDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const lessonProgressSchema = z.object({
  completedSteps: z.array(z.number().int().min(0).max(20)),
  completed: z.boolean(),
});

const redeemInviteSchema = z.object({
  code: z.string().min(4).max(32),
  permissionLevel: z.enum(['minimal', 'balanced', 'full']).default('balanced'),
});

const updateLinkSchema = z.object({
  permissionLevel: z.enum(['minimal', 'balanced', 'full']).optional(),
  status: z.enum(['active', 'revoked']).optional(),
});

const reminderCreateSchema = z.object({
  title: z.string().min(2).max(160),
  category: z.enum(['medication', 'appointment', 'hydration', 'family']).default('medication'),
  dueAt: z.string().min(4).max(64),
  recurrence: z.enum(['once', 'daily', 'weekly']).default('once'),
  channel: z.enum(['app', 'whatsapp', 'sms']).default('app'),
  seniorId: z.string().optional(),
});

const messagingOnboardSchema = z.object({
  channel: z.enum(['whatsapp', 'sms']),
  phoneE164: z.string().regex(/^\+[1-9]\d{6,14}$/, 'Use international format such as +919876543210'),
  ownedBySenior: z.literal(true),
});

const emergencyContactSchema = z.object({
  name: z.string().min(2).max(80),
  relationship: z.string().min(2).max(60),
  phone: z.string().min(6).max(24),
  isPrimary: z.boolean().default(false),
});

const feedbackSchema = z.object({
  category: z.enum(['general', 'scam_shield', 'accessibility', 'bug']).default('general'),
  rating: z.number().int().min(1).max(5),
  message: z.string().min(3).max(1500),
});

const passcodeSchema = z.object({
  passcode: z.string().min(4).max(128),
});

export function createApiRouter() {
  const router = express.Router();
  router.use(express.json({ limit: '1mb' }));

  // CORS for API routes (explicit origins only when credentials are used)
  router.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && isOriginAllowed(origin, req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // CSRF / Origin check on cookie-authenticated mutations
  router.use((req: Request, res: Response, next: NextFunction) => {
    const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    if (!mutating) return next();

    const origin = req.headers.origin;
    if (typeof origin === 'string' && !isOriginAllowed(origin, req)) {
      return fail(res, 403, 'CSRF_ORIGIN_DENIED', 'Request origin is not permitted.');
    }

    const hasCookie = Boolean(req.headers.cookie?.includes('buddy_session='));
    const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
    if (hasCookie && !origin && !hasCustomHeader) {
      return fail(res, 403, 'CSRF_HEADER_REQUIRED', 'Missing CSRF protection header.');
    }
    next();
  });

  // Rate limit helper
  function enforceRateLimit(keyPrefix: string, max: number, windowMs: number) {
    return (req: Request, res: Response, next: NextFunction) => {
      const ip = getClientIp(req);
      const limit = Number(process.env.RATE_LIMIT_MAX || max);
      const result = checkRateLimit(`${keyPrefix}:${ip}`, limit, windowMs);
      if (!result.allowed) {
        return fail(res, 429, 'RATE_LIMITED', 'Too many requests. Please wait briefly and try again.');
      }
      next();
    };
  }

  // Health endpoints (no secrets ever printed)
  router.get('/health', async (req, res) => {
    let modelInfo = { primary: 'gemini-4-hydrogen', fallback: 'gemini-3.5-flash-lite' };
    try {
      modelInfo = resolveGeminiModels();
    } catch {
      // keep safe display defaults on health check
    }
    const environment: 'vercel' | 'railway' | 'local-or-aistudio' =
      process.env.VERCEL === '1'
        ? 'vercel'
        : process.env.RAILWAY_ENVIRONMENT
          ? 'railway'
          : 'local-or-aistudio';
    const cookieMode = getCookieMode(req);
    const configuredEngine = getConfiguredDbEngine();
    let dbConnected = false;
    try {
      await getDb();
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
    const aiConfigured = isGeminiConfigured();

    ok(res, {
      ok: true,
      engine: configuredEngine,
      environment,
      cookieMode,
      aiConfigured,
      defaultModel: modelInfo.primary,
      fallbackModel: modelInfo.fallback,
      database: {
        engine: configuredEngine,
        connected: dbConnected,
      },
      auth: {
        jwtSecretConfigured: isJwtSecretConfigured(),
        cookieMode,
      },
      ai: {
        configured: aiConfigured,
        defaultModel: modelInfo.primary,
        fallbackModel: modelInfo.fallback,
      },
    });
  });

  router.get('/health/db', async (_req, res, next) => {
    try {
      const db = await getDb();
      const health = await getDbHealth(db);
      ok(res, health);
    } catch (err) {
      next(err);
    }
  });

  // Auth middleware helper
  async function requireAuth(req: Request, res: Response): Promise<{ db: DbAdapter; user: UserProfile; sessionId: string } | null> {
    const db = await getDb();
    const auth = await authenticateRequest(db, req);
    if (!auth) {
      fail(res, 401, 'UNAUTHORIZED', 'Please sign in to continue.');
      return null;
    }
    return { db, user: auth.user, sessionId: auth.sessionId };
  }

  // Auth routes
  router.post('/auth/register', enforceRateLimit('auth-reg', 30, 60_000), async (req, res, next) => {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid registration data.');
      }
      const db = await getDb();
      const email = parsed.data.email.trim().toLowerCase();
      const existing = await db.queryOne<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [email]);
      if (existing) {
        return fail(res, 409, 'EMAIL_EXISTS', 'An account with this email already exists.');
      }

      const id = crypto.randomUUID();
      const passwordHash = await hashPassword(parsed.data.password);
      const now = new Date().toISOString();

      await db.execute(
        `INSERT INTO users (id, email, password_hash, display_name, role, language, text_size, high_contrast, theme, phone, created_at, deleted_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'normal', 0, 'light', NULL, $7, NULL)`,
        [id, email, passwordHash, parsed.data.displayName.trim(), parsed.data.role, parsed.data.language, now]
      );

      const user: UserProfile = {
        id,
        email,
        displayName: parsed.data.displayName.trim(),
        role: parsed.data.role,
        language: parsed.data.language,
        textSize: 'normal',
        highContrast: false,
        theme: 'light',
        phone: null,
        createdAt: now,
      };

      const token = await createServerSession(db, user, req, getClientIp(req));
      setSessionCookie(req, res, token);
      await logAudit(db, user.id, 'auth.register', 'user', user.id, { role: user.role });

      ok(res, { user, token }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/login', enforceRateLimit('auth-login', 30, 60_000), async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', 'Valid email and password are required.');
      }
      const db = await getDb();
      const email = parsed.data.email.trim().toLowerCase();
      const row = await db.queryOne<{
        id: string;
        email: string;
        password_hash: string;
        display_name: string;
        role: UserProfile['role'];
        language: SupportedLanguage;
        text_size: UserProfile['textSize'];
        high_contrast: number;
        theme: UserProfile['theme'];
        phone: string | null;
        created_at: string;
        deleted_at: string | null;
      }>(`SELECT * FROM users WHERE email = $1`, [email]);

      if (!row || row.deleted_at) {
        return fail(res, 401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
      }
      const valid = await verifyPassword(parsed.data.password, row.password_hash);
      if (!valid) {
        return fail(res, 401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
      }

      const user = mapUserRow(row);
      const token = await createServerSession(db, user, req, getClientIp(req));
      setSessionCookie(req, res, token);
      await logAudit(db, user.id, 'auth.login', 'user', user.id);

      ok(res, { user, token });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/logout', async (req, res, next) => {
    try {
      const db = await getDb();
      const auth = await authenticateRequest(db, req);
      if (auth) {
        await db.execute(`UPDATE sessions SET revoked_at = $1 WHERE id = $2`, [
          new Date().toISOString(),
          auth.sessionId,
        ]);
        await logAudit(db, auth.user.id, 'auth.logout', 'session', auth.sessionId);
      }
      clearSessionCookie(req, res);
      ok(res, { loggedOut: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/me', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      ok(res, { user: ctx.user });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/session', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      ok(res, { user: ctx.user });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/auth/preferences', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const parsed = preferencesSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid preferences.');
      }
      const nextName = parsed.data.displayName?.trim() ?? ctx.user.displayName;
      const nextLang = parsed.data.language ?? ctx.user.language;
      const nextSize = parsed.data.textSize ?? ctx.user.textSize;
      const nextContrast = parsed.data.highContrast ?? ctx.user.highContrast;
      const nextTheme = parsed.data.theme ?? ctx.user.theme;
      const nextPhone = parsed.data.phone !== undefined ? parsed.data.phone : ctx.user.phone;

      await ctx.db.execute(
        `UPDATE users SET display_name = $1, language = $2, text_size = $3, high_contrast = $4, theme = $5, phone = $6 WHERE id = $7`,
        [nextName, nextLang, nextSize, nextContrast ? 1 : 0, nextTheme, nextPhone, ctx.user.id]
      );

      const updated: UserProfile = {
        ...ctx.user,
        displayName: nextName,
        language: nextLang,
        textSize: nextSize,
        highContrast: nextContrast,
        theme: nextTheme,
        phone: nextPhone,
      };
      ok(res, { user: updated });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/export', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const { db, user } = ctx;
      const [conversations, scamChecks, checkins, reminders, contacts, channels] = await Promise.all([
        db.query(`SELECT id, title, language, created_at FROM ai_conversations WHERE user_id = $1`, [user.id]),
        db.query(`SELECT id, channel, risk_level, summary, source, created_at FROM scam_checks WHERE user_id = $1`, [user.id]),
        db.query(`SELECT id, checkin_date, mood, energy, pain_level, hydration_ok, meds_taken, note, updated_at FROM checkins WHERE user_id = $1`, [user.id]),
        db.query(`SELECT id, title, category, due_at, status, created_at FROM reminders WHERE user_id = $1`, [user.id]),
        db.query(`SELECT id, name, relationship, phone, is_primary FROM emergency_contacts WHERE user_id = $1`, [user.id]),
        db.query(`SELECT id, channel, phone_e164, status, created_at FROM messaging_channels WHERE user_id = $1`, [user.id]),
      ]);
      ok(res, {
        exportedAt: new Date().toISOString(),
        user,
        conversations,
        scamChecks,
        checkins,
        reminders,
        emergencyContacts: contacts,
        messagingChannels: channels,
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/auth/account', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const now = new Date().toISOString();
      await ctx.db.execute(`UPDATE sessions SET revoked_at = $1 WHERE user_id = $2`, [now, ctx.user.id]);
      await ctx.db.execute(`DELETE FROM users WHERE id = $1`, [ctx.user.id]);
      clearSessionCookie(req, res);
      ok(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // AI Conversations & Chat
  router.get('/ai/conversations', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const rows = await ctx.db.query<{
        id: string;
        user_id: string;
        title: string;
        language: SupportedLanguage;
        created_at: string;
        updated_at: string;
      }>(`SELECT * FROM ai_conversations WHERE user_id = $1 ORDER BY updated_at DESC`, [ctx.user.id]);

      const conversations: AiConversation[] = rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        title: r.title,
        language: r.language,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
      ok(res, { conversations });
    } catch (err) {
      next(err);
    }
  });

  router.get('/ai/conversations/:id/messages', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const conv = await ctx.db.queryOne<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM ai_conversations WHERE id = $1`,
        [req.params.id]
      );
      if (!conv || conv.user_id !== ctx.user.id) {
        return fail(res, 404, 'NOT_FOUND', 'Conversation not found.');
      }
      const rows = await ctx.db.query<{
        id: string;
        conversation_id: string;
        user_id: string;
        role: 'user' | 'assistant';
        content: string;
        model: string | null;
        language: SupportedLanguage;
        created_at: string;
      }>(`SELECT * FROM ai_messages WHERE conversation_id = $1 AND user_id = $2 ORDER BY created_at ASC`, [
        conv.id,
        ctx.user.id,
      ]);
      const messages: AiMessage[] = rows.map((r) => ({
        id: r.id,
        conversationId: r.conversation_id,
        userId: r.user_id,
        role: r.role,
        content: r.content,
        model: r.model,
        language: r.language,
        createdAt: r.created_at,
      }));
      ok(res, { messages });
    } catch (err) {
      next(err);
    }
  });

  router.post('/ai/chat', enforceRateLimit('ai-chat', 40, 60_000), async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Message is required.');
      }
      const language = parsed.data.language ?? ctx.user.language;
      const now = new Date().toISOString();

      let conversationId = parsed.data.conversationId;
      if (conversationId) {
        const existingConv = await ctx.db.queryOne<{ id: string; user_id: string }>(
          `SELECT id, user_id FROM ai_conversations WHERE id = $1`,
          [conversationId]
        );
        if (!existingConv || existingConv.user_id !== ctx.user.id) {
          return fail(res, 404, 'NOT_FOUND', 'Conversation not found.');
        }
      } else {
        conversationId = crypto.randomUUID();
        const title = parsed.data.message.trim().slice(0, 54);
        await ctx.db.execute(
          `INSERT INTO ai_conversations (id, user_id, title, language, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6)`,
          [conversationId, ctx.user.id, title, language, now, now]
        );
      }

      const priorRows = await ctx.db.query<{ role: 'user' | 'assistant'; content: string }>(
        `SELECT role, content FROM ai_messages WHERE conversation_id = $1 AND user_id = $2 ORDER BY created_at ASC`,
        [conversationId, ctx.user.id]
      );

      let aiResult: { text: string; model: string };
      try {
        aiResult = await generateBuddyReply({
          history: priorRows,
          userMessage: parsed.data.message.trim(),
          language,
          userName: ctx.user.displayName,
        });
      } catch (err) {
        if (err instanceof MissingApiKeyError) {
          return fail(res, 503, err.code, err.message);
        }
        if (err instanceof AiUpstreamError) {
          return fail(res, err.status, err.code, err.message);
        }
        throw err;
      }

      const userMsgId = crypto.randomUUID();
      const assistantMsgId = crypto.randomUUID();
      const replyTime = new Date(Date.now() + 1).toISOString();

      await ctx.db.execute(
        `INSERT INTO ai_messages (id, conversation_id, user_id, role, content, model, language, created_at)
         VALUES ($1, $2, $3, 'user', $4, NULL, $5, $6)`,
        [userMsgId, conversationId, ctx.user.id, parsed.data.message.trim(), language, now]
      );
      await ctx.db.execute(
        `INSERT INTO ai_messages (id, conversation_id, user_id, role, content, model, language, created_at)
         VALUES ($1, $2, $3, 'assistant', $4, $5, $6, $7)`,
        [assistantMsgId, conversationId, ctx.user.id, aiResult.text, aiResult.model, language, replyTime]
      );
      await ctx.db.execute(`UPDATE ai_conversations SET updated_at = $1, language = $2 WHERE id = $3`, [
        replyTime,
        language,
        conversationId,
      ]);

      ok(res, {
        conversationId,
        model: aiResult.model,
        userMessage: {
          id: userMsgId,
          conversationId,
          userId: ctx.user.id,
          role: 'user',
          content: parsed.data.message.trim(),
          model: null,
          language,
          createdAt: now,
        },
        assistantMessage: {
          id: assistantMsgId,
          conversationId,
          userId: ctx.user.id,
          role: 'assistant',
          content: aiResult.text,
          model: aiResult.model,
          language,
          createdAt: replyTime,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/ai/conversations/:id', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const conv = await ctx.db.queryOne<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM ai_conversations WHERE id = $1`,
        [req.params.id]
      );
      if (!conv || conv.user_id !== ctx.user.id) {
        return fail(res, 404, 'NOT_FOUND', 'Conversation not found.');
      }
      await ctx.db.execute(`DELETE FROM ai_conversations WHERE id = $1 AND user_id = $2`, [conv.id, ctx.user.id]);
      ok(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // Scam Shield
  router.post('/scam/check', enforceRateLimit('scam-check', 40, 60_000), async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const parsed = scamSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Please enter a message to check.');
      }
      const language = parsed.data.language ?? ctx.user.language;
      const evaluation = await analyzeScam({
        inputText: parsed.data.inputText.trim(),
        channel: parsed.data.channel,
        language,
      });

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await ctx.db.execute(
        `INSERT INTO scam_checks (id, user_id, input_text, channel, risk_level, summary, reasons_json, next_steps_json, source, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          id,
          ctx.user.id,
          parsed.data.inputText.trim(),
          parsed.data.channel,
          evaluation.riskLevel,
          evaluation.summary,
          JSON.stringify(evaluation.reasons),
          JSON.stringify(evaluation.nextSteps),
          evaluation.source,
          now,
        ]
      );

      if (evaluation.riskLevel === 'RED') {
        await ctx.db.execute(
          `INSERT INTO safety_alerts (id, senior_id, alert_type, severity, summary, resolved, created_at, resolved_at)
           VALUES ($1, $2, 'scam_red', 'high', $3, 0, $4, NULL)`,
          [crypto.randomUUID(), ctx.user.id, evaluation.summary, now]
        );
      }

      const result: ScamCheckResult = {
        id,
        inputText: parsed.data.inputText.trim(),
        channel: parsed.data.channel,
        riskLevel: evaluation.riskLevel,
        summary: evaluation.summary,
        reasons: evaluation.reasons,
        nextSteps: evaluation.nextSteps,
        source: evaluation.source,
        createdAt: now,
      };
      ok(res, { result }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.get('/scam/history', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const rows = await ctx.db.query<{
        id: string;
        input_text: string;
        channel: string;
        risk_level: ScamCheckResult['riskLevel'];
        summary: string;
        reasons_json: string;
        next_steps_json: string;
        source: ScamCheckResult['source'];
        created_at: string;
      }>(`SELECT * FROM scam_checks WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`, [ctx.user.id]);

      const history: ScamCheckResult[] = rows.map((r) => ({
        id: r.id,
        inputText: r.input_text,
        channel: r.channel,
        riskLevel: r.risk_level,
        summary: r.summary,
        reasons: JSON.parse(r.reasons_json) as string[],
        nextSteps: JSON.parse(r.next_steps_json) as string[],
        source: r.source,
        createdAt: r.created_at,
      }));
      ok(res, { history });
    } catch (err) {
      next(err);
    }
  });

  // Daily Check-ins (same-day deduplication per user)
  router.get('/checkins', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const rows = await ctx.db.query<{
        id: string;
        user_id: string;
        checkin_date: string;
        mood: number;
        energy: number;
        pain_level: number;
        hydration_ok: number;
        meds_taken: number;
        note: string;
        created_at: string;
        updated_at: string;
      }>(`SELECT * FROM checkins WHERE user_id = $1 ORDER BY checkin_date DESC LIMIT 30`, [ctx.user.id]);

      const checkins: DailyCheckin[] = rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        checkinDate: r.checkin_date,
        mood: r.mood,
        energy: r.energy,
        painLevel: r.pain_level,
        hydrationOk: Boolean(r.hydration_ok),
        medsTaken: Boolean(r.meds_taken),
        note: r.note,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
      ok(res, { checkins });
    } catch (err) {
      next(err);
    }
  });

  router.post('/checkins', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const parsed = checkinSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid check-in data.');
      }

      const today = parsed.data.checkinDate || new Date().toISOString().slice(0, 10);
      const now = new Date().toISOString();
      const existing = await ctx.db.queryOne<{ id: string; created_at: string }>(
        `SELECT id, created_at FROM checkins WHERE user_id = $1 AND checkin_date = $2`,
        [ctx.user.id, today]
      );

      let id = existing?.id;
      let createdAt = existing?.created_at ?? now;
      let deduplicated = false;

      if (existing) {
        deduplicated = true;
        await ctx.db.execute(
          `UPDATE checkins SET mood = $1, energy = $2, pain_level = $3, hydration_ok = $4, meds_taken = $5, note = $6, updated_at = $7
           WHERE id = $8`,
          [
            parsed.data.mood,
            parsed.data.energy,
            parsed.data.painLevel,
            parsed.data.hydrationOk ? 1 : 0,
            parsed.data.medsTaken ? 1 : 0,
            parsed.data.note.trim(),
            now,
            existing.id,
          ]
        );
      } else {
        id = crypto.randomUUID();
        await ctx.db.execute(
          `INSERT INTO checkins (id, user_id, checkin_date, mood, energy, pain_level, hydration_ok, meds_taken, note, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            id,
            ctx.user.id,
            today,
            parsed.data.mood,
            parsed.data.energy,
            parsed.data.painLevel,
            parsed.data.hydrationOk ? 1 : 0,
            parsed.data.medsTaken ? 1 : 0,
            parsed.data.note.trim(),
            now,
            now,
          ]
        );
      }

      const checkin: DailyCheckin = {
        id: id!,
        userId: ctx.user.id,
        checkinDate: today,
        mood: parsed.data.mood,
        energy: parsed.data.energy,
        painLevel: parsed.data.painLevel,
        hydrationOk: parsed.data.hydrationOk,
        medsTaken: parsed.data.medsTaken,
        note: parsed.data.note.trim(),
        createdAt,
        updatedAt: now,
      };
      ok(res, { checkin, deduplicated }, existing ? 200 : 201);
    } catch (err) {
      next(err);
    }
  });

  // Lessons
  router.get('/lessons', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;

      const lessonRows = await ctx.db.query<{
        id: string;
        slug: string;
        category: string;
        title_json: string;
        summary_json: string;
        steps_json: string;
        duration_min: number;
        sort_order: number;
      }>(`SELECT * FROM lessons ORDER BY sort_order ASC`);

      const progressRows = await ctx.db.query<{
        lesson_id: string;
        completed_steps_json: string;
        completed: number;
        completed_at: string | null;
      }>(`SELECT lesson_id, completed_steps_json, completed, completed_at FROM lesson_progress WHERE user_id = $1`, [
        ctx.user.id,
      ]);

      const progressMap = new Map(progressRows.map((p) => [p.lesson_id, p]));
      const lessons: LessonItem[] = lessonRows.map((row) => {
        const prog = progressMap.get(row.id);
        return {
          id: row.id,
          slug: row.slug,
          category: row.category,
          title: JSON.parse(row.title_json) as LessonItem['title'],
          summary: JSON.parse(row.summary_json) as LessonItem['summary'],
          steps: JSON.parse(row.steps_json) as LessonItem['steps'],
          durationMin: row.duration_min,
          sortOrder: row.sort_order,
          completedSteps: prog ? (JSON.parse(prog.completed_steps_json) as number[]) : [],
          completed: prog ? Boolean(prog.completed) : false,
          completedAt: prog?.completed_at ?? null,
        };
      });
      ok(res, { lessons });
    } catch (err) {
      next(err);
    }
  });

  router.post('/lessons/:slug/progress', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const parsed = lessonProgressSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', 'Invalid lesson progress payload.');
      }

      const lesson = await ctx.db.queryOne<{ id: string }>(`SELECT id FROM lessons WHERE slug = $1`, [
        req.params.slug,
      ]);
      if (!lesson) {
        return fail(res, 404, 'NOT_FOUND', 'Lesson not found.');
      }

      const now = new Date().toISOString();
      const completedAt = parsed.data.completed ? now : null;
      const existing = await ctx.db.queryOne<{ id: string }>(
        `SELECT id FROM lesson_progress WHERE user_id = $1 AND lesson_id = $2`,
        [ctx.user.id, lesson.id]
      );

      if (existing) {
        await ctx.db.execute(
          `UPDATE lesson_progress SET completed_steps_json = $1, completed = $2, completed_at = $3, updated_at = $4 WHERE id = $5`,
          [
            JSON.stringify(parsed.data.completedSteps),
            parsed.data.completed ? 1 : 0,
            completedAt,
            now,
            existing.id,
          ]
        );
      } else {
        await ctx.db.execute(
          `INSERT INTO lesson_progress (id, user_id, lesson_id, completed_steps_json, completed, completed_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            crypto.randomUUID(),
            ctx.user.id,
            lesson.id,
            JSON.stringify(parsed.data.completedSteps),
            parsed.data.completed ? 1 : 0,
            completedAt,
            now,
          ]
        );
      }

      ok(res, {
        slug: req.params.slug,
        completedSteps: parsed.data.completedSteps,
        completed: parsed.data.completed,
        completedAt,
      });
    } catch (err) {
      next(err);
    }
  });

  // Caregiver Invite Codes & Permissions
  router.post('/permissions/invite', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      if (ctx.user.role !== 'senior' && ctx.user.role !== 'admin') {
        return fail(res, 403, 'FORBIDDEN', 'Only senior accounts can generate caregiver invite codes.');
      }
      const code = `BUDDY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const now = new Date();
      const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24);
      const id = crypto.randomUUID();
      await ctx.db.execute(
        `INSERT INTO invite_codes (id, senior_id, code, expires_at, used_by_caregiver_id, used_at, created_at)
         VALUES ($1, $2, $3, $4, NULL, NULL, $5)`,
        [id, ctx.user.id, code, expires.toISOString(), now.toISOString()]
      );
      ok(res, { id, code, expiresAt: expires.toISOString() }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/permissions/redeem', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      if (ctx.user.role !== 'caregiver' && ctx.user.role !== 'admin') {
        return fail(res, 403, 'FORBIDDEN', 'Only caregiver accounts can redeem invite codes.');
      }
      const parsed = redeemInviteSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', 'Valid invite code is required.');
      }

      const codeText = parsed.data.code.trim().toUpperCase();
      const invite = await ctx.db.queryOne<{
        id: string;
        senior_id: string;
        expires_at: string;
        used_at: string | null;
      }>(`SELECT id, senior_id, expires_at, used_at FROM invite_codes WHERE code = $1`, [codeText]);

      if (!invite || invite.used_at || new Date(invite.expires_at).getTime() <= Date.now()) {
        return fail(res, 400, 'INVALID_INVITE_CODE', 'Invite code is invalid or expired.');
      }
      if (invite.senior_id === ctx.user.id) {
        return fail(res, 400, 'INVALID_LINK', 'You cannot link to yourself.');
      }

      const now = new Date().toISOString();
      await ctx.db.execute(
        `UPDATE invite_codes SET used_by_caregiver_id = $1, used_at = $2 WHERE id = $3`,
        [ctx.user.id, now, invite.id]
      );

      const existingLink = await ctx.db.queryOne<{ id: string }>(
        `SELECT id FROM caregiver_links WHERE senior_id = $1 AND caregiver_id = $2`,
        [invite.senior_id, ctx.user.id]
      );
      let linkId = existingLink?.id;
      if (existingLink) {
        await ctx.db.execute(
          `UPDATE caregiver_links SET status = 'active', permission_level = $1, revoked_at = NULL WHERE id = $2`,
          [parsed.data.permissionLevel, existingLink.id]
        );
      } else {
        linkId = crypto.randomUUID();
        await ctx.db.execute(
          `INSERT INTO caregiver_links (id, senior_id, caregiver_id, permission_level, status, created_at, revoked_at)
           VALUES ($1, $2, $3, $4, 'active', $5, NULL)`,
          [linkId, invite.senior_id, ctx.user.id, parsed.data.permissionLevel, now]
        );
      }

      await logAudit(ctx.db, ctx.user.id, 'permissions.redeem', 'caregiver_link', linkId!, {
        seniorId: invite.senior_id,
      });
      ok(res, { linkId, seniorId: invite.senior_id, permissionLevel: parsed.data.permissionLevel }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.get('/permissions/links', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const rows = await ctx.db.query<{
        id: string;
        senior_id: string;
        senior_name: string;
        senior_email: string;
        caregiver_id: string;
        caregiver_name: string;
        caregiver_email: string;
        permission_level: PermissionLevel;
        status: 'active' | 'revoked';
        created_at: string;
        revoked_at: string | null;
      }>(
        `SELECT cl.id, cl.senior_id, s.display_name AS senior_name, s.email AS senior_email,
                cl.caregiver_id, c.display_name AS caregiver_name, c.email AS caregiver_email,
                cl.permission_level, cl.status, cl.created_at, cl.revoked_at
         FROM caregiver_links cl
         JOIN users s ON s.id = cl.senior_id
         JOIN users c ON c.id = cl.caregiver_id
         WHERE cl.senior_id = $1 OR cl.caregiver_id = $2
         ORDER BY cl.created_at DESC`,
        [ctx.user.id, ctx.user.id]
      );

      const links: CaregiverLinkView[] = rows.map((r) => ({
        id: r.id,
        seniorId: r.senior_id,
        seniorName: r.senior_name,
        seniorEmail: r.senior_email,
        caregiverId: r.caregiver_id,
        caregiverName: r.caregiver_name,
        caregiverEmail: r.caregiver_email,
        permissionLevel: r.permission_level,
        status: r.status,
        createdAt: r.created_at,
        revokedAt: r.revoked_at,
      }));
      ok(res, { links });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/permissions/links/:id', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const parsed = updateLinkSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', 'Invalid permission update payload.');
      }

      const link = await ctx.db.queryOne<{
        id: string;
        senior_id: string;
        caregiver_id: string;
        permission_level: PermissionLevel;
        status: 'active' | 'revoked';
      }>(`SELECT * FROM caregiver_links WHERE id = $1`, [req.params.id]);

      if (!link || (link.senior_id !== ctx.user.id && ctx.user.role !== 'admin')) {
        return fail(res, 403, 'FORBIDDEN', 'Only the senior owner can modify this caregiver link.');
      }

      const nextPerm = parsed.data.permissionLevel ?? link.permission_level;
      const nextStatus = parsed.data.status ?? link.status;
      const revokedAt = nextStatus === 'revoked' ? new Date().toISOString() : null;

      await ctx.db.execute(
        `UPDATE caregiver_links SET permission_level = $1, status = $2, revoked_at = $3 WHERE id = $4`,
        [nextPerm, nextStatus, revokedAt, link.id]
      );
      await logAudit(ctx.db, ctx.user.id, 'permissions.update', 'caregiver_link', link.id, {
        permissionLevel: nextPerm,
        status: nextStatus,
      });

      ok(res, { id: link.id, permissionLevel: nextPerm, status: nextStatus, revokedAt });
    } catch (err) {
      next(err);
    }
  });

  // Caregiver Summary (strictly filtered by minimal / balanced / full and blocked immediately if revoked)
  router.get('/caregiver/seniors/:seniorId/summary', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;

      const seniorId = req.params.seniorId;
      const link = await ctx.db.queryOne<{
        id: string;
        permission_level: PermissionLevel;
        status: 'active' | 'revoked';
      }>(
        `SELECT id, permission_level, status FROM caregiver_links WHERE senior_id = $1 AND caregiver_id = $2`,
        [seniorId, ctx.user.id]
      );

      if (!link || link.status !== 'active') {
        return fail(res, 403, 'LINK_REVOKED_OR_MISSING', 'Active senior permission is required.');
      }

      const seniorRow = await ctx.db.queryOne<{
        id: string;
        display_name: string;
        language: SupportedLanguage;
      }>(`SELECT id, display_name, language FROM users WHERE id = $1 AND deleted_at IS NULL`, [seniorId]);
      if (!seniorRow) {
        return fail(res, 404, 'NOT_FOUND', 'Senior profile not found.');
      }

      const [checkinRows, scamRows, reminderRows, convCountRow, alertRows] = await Promise.all([
        ctx.db.query<{
          id: string;
          user_id: string;
          checkin_date: string;
          mood: number;
          energy: number;
          pain_level: number;
          hydration_ok: number;
          meds_taken: number;
          note: string;
          created_at: string;
          updated_at: string;
        }>(`SELECT * FROM checkins WHERE user_id = $1 ORDER BY checkin_date DESC LIMIT 7`, [seniorId]),
        ctx.db.query<{
          id: string;
          risk_level: ScamCheckResult['riskLevel'];
          summary: string;
          created_at: string;
        }>(`SELECT id, risk_level, summary, created_at FROM scam_checks WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`, [seniorId]),
        ctx.db.query<{
          id: string;
          user_id: string;
          created_by_id: string;
          title: string;
          category: string;
          due_at: string;
          recurrence: string;
          channel: string;
          status: ReminderItem['status'];
          retry_count: number;
          last_error: string | null;
          ack_at: string | null;
          created_at: string;
        }>(`SELECT * FROM reminders WHERE user_id = $1 ORDER BY due_at ASC LIMIT 20`, [seniorId]),
        ctx.db.queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM ai_conversations WHERE user_id = $1`, [seniorId]),
        ctx.db.query<{
          id: string;
          senior_id: string;
          alert_type: string;
          severity: string;
          summary: string;
          resolved: number;
          created_at: string;
          resolved_at: string | null;
        }>(`SELECT * FROM safety_alerts WHERE senior_id = $1 ORDER BY created_at DESC LIMIT 15`, [seniorId]),
      ]);

      const perm = link.permission_level;
      const latestRow = checkinRows[0] ?? null;
      const latestCheckin: DailyCheckin | null =
        latestRow && perm !== 'minimal'
          ? {
              id: latestRow.id,
              userId: latestRow.user_id,
              checkinDate: latestRow.checkin_date,
              mood: latestRow.mood,
              energy: latestRow.energy,
              painLevel: latestRow.pain_level,
              hydrationOk: Boolean(latestRow.hydration_ok),
              medsTaken: Boolean(latestRow.meds_taken),
              note: perm === 'full' ? latestRow.note : '',
              createdAt: latestRow.created_at,
              updatedAt: latestRow.updated_at,
            }
          : null;

      const summary: CaregiverSeniorSummary & {
        alerts: Array<{
          id: string;
          seniorId: string;
          alertType: string;
          severity: string;
          summary: string;
          resolved: boolean;
          createdAt: string;
          resolvedAt: string | null;
        }>;
      } = {
        senior: {
          id: seniorRow.id,
          displayName: seniorRow.display_name,
          language: seniorRow.language,
        },
        permissionLevel: perm,
        latestCheckin,
        recentCheckinsCount: checkinRows.length,
        scamAlertsCount: scamRows.length,
        highRiskScamsCount: scamRows.filter((s) => s.risk_level === 'RED').length,
        recentScams:
          perm === 'minimal'
            ? []
            : scamRows.map((s) => ({
                id: s.id,
                riskLevel: s.risk_level,
                summary: perm === 'full' ? s.summary : `Risk level: ${s.risk_level}`,
                createdAt: s.created_at,
              })),
        reminders:
          perm === 'full'
            ? reminderRows.map((r) => ({
                id: r.id,
                userId: r.user_id,
                createdById: r.created_by_id,
                title: r.title,
                category: r.category,
                dueAt: r.due_at,
                recurrence: r.recurrence,
                channel: r.channel,
                status: r.status,
                retryCount: r.retry_count,
                lastError: r.last_error,
                ackAt: r.ack_at,
                createdAt: r.created_at,
              }))
            : [],
        conversationsCount: perm === 'full' ? Number(convCountRow?.cnt ?? 0) : undefined,
        alerts:
          perm === 'minimal'
            ? []
            : alertRows.map((a) => ({
                id: a.id,
                seniorId: a.senior_id,
                alertType: a.alert_type,
                severity: a.severity,
                summary: perm === 'full' ? a.summary : `Safety alert (${a.severity})`,
                resolved: Boolean(a.resolved),
                createdAt: a.created_at,
                resolvedAt: a.resolved_at,
              })),
      };

      ok(res, { summary });
    } catch (err) {
      next(err);
    }
  });

  router.post('/caregiver/alerts/:id/resolve', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const alert = await ctx.db.queryOne<{ id: string; senior_id: string }>(
        `SELECT id, senior_id FROM safety_alerts WHERE id = $1`,
        [req.params.id]
      );
      if (!alert) return fail(res, 404, 'NOT_FOUND', 'Safety alert not found.');
      const link = await ctx.db.queryOne<{ id: string }>(
        `SELECT id FROM caregiver_links WHERE senior_id = $1 AND caregiver_id = $2 AND status = 'active'`,
        [alert.senior_id, ctx.user.id]
      );
      if (!link && alert.senior_id !== ctx.user.id) {
        return fail(res, 403, 'FORBIDDEN', 'Active caregiver link required.');
      }
      const resolvedAt = new Date().toISOString();
      await ctx.db.execute(`UPDATE safety_alerts SET resolved = 1, resolved_at = $1 WHERE id = $2`, [
        resolvedAt,
        alert.id,
      ]);
      ok(res, { id: alert.id, resolved: true, resolvedAt });
    } catch (err) {
      next(err);
    }
  });

  // Reminders (create / fail / retry / ack)
  router.get('/reminders', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const rows = await ctx.db.query<{
        id: string;
        user_id: string;
        created_by_id: string;
        title: string;
        category: string;
        due_at: string;
        recurrence: string;
        channel: string;
        status: ReminderItem['status'];
        retry_count: number;
        last_error: string | null;
        ack_at: string | null;
        created_at: string;
      }>(`SELECT * FROM reminders WHERE user_id = $1 ORDER BY due_at ASC`, [ctx.user.id]);

      const reminders: ReminderItem[] = rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        createdById: r.created_by_id,
        title: r.title,
        category: r.category,
        dueAt: r.due_at,
        recurrence: r.recurrence,
        channel: r.channel,
        status: r.status,
        retryCount: r.retry_count,
        lastError: r.last_error,
        ackAt: r.ack_at,
        createdAt: r.created_at,
      }));
      ok(res, { reminders });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reminders', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const parsed = reminderCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid reminder.');
      }

      let targetUserId = ctx.user.id;
      if (parsed.data.seniorId && parsed.data.seniorId !== ctx.user.id) {
        const activeLink = await ctx.db.queryOne<{ id: string; permission_level: PermissionLevel }>(
          `SELECT id, permission_level FROM caregiver_links WHERE senior_id = $1 AND caregiver_id = $2 AND status = 'active'`,
          [parsed.data.seniorId, ctx.user.id]
        );
        if (!activeLink || activeLink.permission_level === 'minimal') {
          return fail(res, 403, 'FORBIDDEN', 'Active caregiver link with balanced/full permission is required.');
        }
        targetUserId = parsed.data.seniorId;
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await ctx.db.execute(
        `INSERT INTO reminders (id, user_id, created_by_id, title, category, due_at, recurrence, channel, status, retry_count, last_error, ack_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'scheduled', 0, NULL, NULL, $9)`,
        [
          id,
          targetUserId,
          ctx.user.id,
          parsed.data.title.trim(),
          parsed.data.category,
          parsed.data.dueAt,
          parsed.data.recurrence,
          parsed.data.channel,
          now,
        ]
      );
      await ctx.db.execute(
        `INSERT INTO reminder_logs (id, reminder_id, event, detail, created_at) VALUES ($1, $2, 'created', 'Reminder scheduled', $3)`,
        [crypto.randomUUID(), id, now]
      );

      const reminder: ReminderItem = {
        id,
        userId: targetUserId,
        createdById: ctx.user.id,
        title: parsed.data.title.trim(),
        category: parsed.data.category,
        dueAt: parsed.data.dueAt,
        recurrence: parsed.data.recurrence,
        channel: parsed.data.channel,
        status: 'scheduled',
        retryCount: 0,
        lastError: null,
        ackAt: null,
        createdAt: now,
      };
      ok(res, { reminder }, 201);
    } catch (err) {
      next(err);
    }
  });

  async function loadOwnedReminder(db: DbAdapter, reminderId: string, userId: string) {
    const row = await db.queryOne<{
      id: string;
      user_id: string;
      created_by_id: string;
      status: ReminderItem['status'];
      retry_count: number;
    }>(`SELECT id, user_id, created_by_id, status, retry_count FROM reminders WHERE id = $1`, [reminderId]);
    if (!row || (row.user_id !== userId && row.created_by_id !== userId)) {
      return null;
    }
    return row;
  }

  router.post('/reminders/:id/fail', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const row = await loadOwnedReminder(ctx.db, req.params.id, ctx.user.id);
      if (!row) return fail(res, 404, 'NOT_FOUND', 'Reminder not found.');
      const reason =
        typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim().slice(0, 200)
          : 'Recipient channel unreachable';
      await ctx.db.execute(`UPDATE reminders SET status = 'failed', last_error = $1 WHERE id = $2`, [reason, row.id]);
      await ctx.db.execute(
        `INSERT INTO reminder_logs (id, reminder_id, event, detail, created_at) VALUES ($1, $2, 'failed', $3, $4)`,
        [crypto.randomUUID(), row.id, reason, new Date().toISOString()]
      );
      ok(res, { id: row.id, status: 'failed', lastError: reason });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reminders/:id/retry', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const row = await loadOwnedReminder(ctx.db, req.params.id, ctx.user.id);
      if (!row) return fail(res, 404, 'NOT_FOUND', 'Reminder not found.');
      const nextRetry = row.retry_count + 1;
      await ctx.db.execute(
        `UPDATE reminders SET status = 'sent', retry_count = $1, last_error = NULL WHERE id = $2`,
        [nextRetry, row.id]
      );
      await ctx.db.execute(
        `INSERT INTO reminder_logs (id, reminder_id, event, detail, created_at) VALUES ($1, $2, 'retried', $3, $4)`,
        [crypto.randomUUID(), row.id, `Retry attempt #${nextRetry} succeeded`, new Date().toISOString()]
      );
      ok(res, { id: row.id, status: 'sent', retryCount: nextRetry });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reminders/:id/ack', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const row = await loadOwnedReminder(ctx.db, req.params.id, ctx.user.id);
      if (!row) return fail(res, 404, 'NOT_FOUND', 'Reminder not found.');
      const ackAt = new Date().toISOString();
      await ctx.db.execute(`UPDATE reminders SET status = 'acknowledged', ack_at = $1 WHERE id = $2`, [
        ackAt,
        row.id,
      ]);
      await ctx.db.execute(
        `INSERT INTO reminder_logs (id, reminder_id, event, detail, created_at) VALUES ($1, $2, 'acknowledged', 'Senior confirmed reminder', $3)`,
        [crypto.randomUUID(), row.id, ackAt]
      );
      ok(res, { id: row.id, status: 'acknowledged', ackAt });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/reminders/:id', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const row = await loadOwnedReminder(ctx.db, req.params.id, ctx.user.id);
      if (!row) return fail(res, 404, 'NOT_FOUND', 'Reminder not found.');
      await ctx.db.execute(`DELETE FROM reminders WHERE id = $1`, [row.id]);
      ok(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // Messaging Onboarding (senior-owned phone + HELLO rule; never auto backend_verified from browser)
  router.get('/messaging/channels', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const rows = await ctx.db.query<{
        id: string;
        user_id: string;
        channel: MessagingChannelItem['channel'];
        phone_e164: string;
        owned_by_senior: number;
        status: MessagingChannelItem['status'];
        hello_token: string;
        verified_at: string | null;
        created_at: string;
      }>(`SELECT * FROM messaging_channels WHERE user_id = $1 ORDER BY created_at DESC`, [ctx.user.id]);

      const buddyNumber = process.env.BUDDY_MESSAGING_NUMBER?.trim() || null;
      const channels: MessagingChannelItem[] = rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        channel: r.channel,
        phoneE164: r.phone_e164,
        ownedBySenior: Boolean(r.owned_by_senior),
        status: r.status,
        helloToken: r.hello_token,
        verifiedAt: r.verified_at,
        createdAt: r.created_at,
        buddyNumber,
      }));
      ok(res, { channels, buddyNumber });
    } catch (err) {
      next(err);
    }
  });

  router.post('/messaging/onboard', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const parsed = messagingOnboardSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message || 'Senior-owned phone number confirmation is required.'
        );
      }

      const id = crypto.randomUUID();
      const helloToken = `HELLO-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const now = new Date().toISOString();

      await ctx.db.execute(
        `INSERT INTO messaging_channels (id, user_id, channel, phone_e164, owned_by_senior, status, hello_token, verified_at, created_at)
         VALUES ($1, $2, $3, $4, 1, 'pending_hello', $5, NULL, $6)`,
        [id, ctx.user.id, parsed.data.channel, parsed.data.phoneE164, helloToken, now]
      );

      const buddyNumber = process.env.BUDDY_MESSAGING_NUMBER?.trim() || null;
      const channel: MessagingChannelItem = {
        id,
        userId: ctx.user.id,
        channel: parsed.data.channel,
        phoneE164: parsed.data.phoneE164,
        ownedBySenior: true,
        status: 'pending_hello',
        helloToken,
        verifiedAt: null,
        createdAt: now,
        buddyNumber,
      };
      ok(res, { channel }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/messaging/channels/:id/pause', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const row = await ctx.db.queryOne<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM messaging_channels WHERE id = $1`,
        [req.params.id]
      );
      if (!row || row.user_id !== ctx.user.id) {
        return fail(res, 404, 'NOT_FOUND', 'Messaging channel not found.');
      }
      await ctx.db.execute(`UPDATE messaging_channels SET status = 'paused' WHERE id = $1`, [row.id]);
      ok(res, { id: row.id, status: 'paused' });
    } catch (err) {
      next(err);
    }
  });

  // Emergency Contacts
  router.get('/emergency-contacts', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const rows = await ctx.db.query<{
        id: string;
        user_id: string;
        name: string;
        relationship: string;
        phone: string;
        is_primary: number;
        created_at: string;
      }>(`SELECT * FROM emergency_contacts WHERE user_id = $1 ORDER BY is_primary DESC, created_at ASC`, [
        ctx.user.id,
      ]);
      const contacts: EmergencyContactItem[] = rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        name: r.name,
        relationship: r.relationship,
        phone: r.phone,
        isPrimary: Boolean(r.is_primary),
        createdAt: r.created_at,
      }));
      ok(res, { contacts });
    } catch (err) {
      next(err);
    }
  });

  router.post('/emergency-contacts', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const parsed = emergencyContactSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid contact details.');
      }
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await ctx.db.execute(
        `INSERT INTO emergency_contacts (id, user_id, name, relationship, phone, is_primary, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          id,
          ctx.user.id,
          parsed.data.name.trim(),
          parsed.data.relationship.trim(),
          parsed.data.phone.trim(),
          parsed.data.isPrimary ? 1 : 0,
          now,
        ]
      );
      ok(
        res,
        {
          contact: {
            id,
            userId: ctx.user.id,
            name: parsed.data.name.trim(),
            relationship: parsed.data.relationship.trim(),
            phone: parsed.data.phone.trim(),
            isPrimary: parsed.data.isPrimary,
            createdAt: now,
          },
        },
        201
      );
    } catch (err) {
      next(err);
    }
  });

  router.delete('/emergency-contacts/:id', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const row = await ctx.db.queryOne<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM emergency_contacts WHERE id = $1`,
        [req.params.id]
      );
      if (!row || row.user_id !== ctx.user.id) {
        return fail(res, 404, 'NOT_FOUND', 'Emergency contact not found.');
      }
      await ctx.db.execute(`DELETE FROM emergency_contacts WHERE id = $1`, [row.id]);
      ok(res, { deleted: true });
    } catch (err) {
      next(err);
    }
  });

  // Feedback
  router.get('/feedback', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const rows = await ctx.db.query<{
        id: string;
        user_id: string;
        category: string;
        rating: number;
        message: string;
        created_at: string;
      }>(`SELECT * FROM feedback_entries WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`, [ctx.user.id]);
      ok(res, {
        feedback: rows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          category: r.category,
          rating: r.rating,
          message: r.message,
          createdAt: r.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/feedback', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const parsed = feedbackSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', parsed.error.issues[0]?.message || 'Invalid feedback.');
      }
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await ctx.db.execute(
        `INSERT INTO feedback_entries (id, user_id, category, rating, message, created_at) VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, ctx.user.id, parsed.data.category, parsed.data.rating, parsed.data.message.trim(), now]
      );
      ok(
        res,
        {
          entry: {
            id,
            userId: ctx.user.id,
            category: parsed.data.category,
            rating: parsed.data.rating,
            message: parsed.data.message.trim(),
            createdAt: now,
          },
        },
        201
      );
    } catch (err) {
      next(err);
    }
  });

  // Admin Portal & Passcode Flows
  router.get('/admin/status', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      const envPasscodeSet = Boolean(process.env.ADMIN_PASSCODE?.trim());
      const claimedRow = await ctx.db.queryOne<{ key: string }>(
        `SELECT key FROM admin_settings WHERE key = $1`,
        ['admin_passcode_hash']
      );
      ok(res, {
        passcodeConfigured: envPasscodeSet || Boolean(claimedRow),
        needsBootstrap: !envPasscodeSet && !claimedRow,
        isAdmin: ctx.user.role === 'admin',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/bootstrap', async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      if (ctx.user.role === 'senior') {
        return fail(res, 403, 'FORBIDDEN', 'Senior accounts cannot claim admin privileges.');
      }
      if (process.env.ADMIN_PASSCODE?.trim()) {
        return fail(res, 409, 'ALREADY_CONFIGURED', 'ADMIN_PASSCODE is configured via server environment.');
      }
      const existing = await ctx.db.queryOne<{ key: string }>(
        `SELECT key FROM admin_settings WHERE key = $1`,
        ['admin_passcode_hash']
      );
      if (existing) {
        return fail(res, 409, 'ALREADY_CLAIMED', 'Admin passcode has already been claimed.');
      }
      const parsed = passcodeSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', 'Passcode must be at least 4 characters.');
      }
      const hashed = await hashPassword(parsed.data.passcode);
      await ctx.db.execute(
        `INSERT INTO admin_settings (key, value_json, updated_at) VALUES ($1, $2, $3)`,
        ['admin_passcode_hash', JSON.stringify({ hash: hashed }), new Date().toISOString()]
      );
      await ctx.db.execute(`UPDATE users SET role = 'admin' WHERE id = $1`, [ctx.user.id]);
      await logAudit(ctx.db, ctx.user.id, 'admin.bootstrap', 'admin_settings', 'admin_passcode_hash');
      ok(res, { claimed: true, role: 'admin' }, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/verify-passcode', enforceRateLimit('admin-pass', 15, 60_000), async (req, res, next) => {
    try {
      const ctx = await requireAuth(req, res);
      if (!ctx) return;
      if (ctx.user.role === 'senior') {
        return fail(res, 403, 'FORBIDDEN', 'Senior accounts cannot access admin operations.');
      }
      const parsed = passcodeSchema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', 'Passcode is required.');
      }
      const valid = await verifyAdminPasscodeServer(ctx.db, parsed.data.passcode);
      if (!valid) {
        return fail(res, 403, 'INVALID_PASSCODE', 'Admin passcode verification failed.');
      }
      await ctx.db.execute(`UPDATE users SET role = 'admin' WHERE id = $1`, [ctx.user.id]);
      const updatedUser: UserProfile = { ...ctx.user, role: 'admin' };
      const token = await createServerSession(ctx.db, updatedUser, req, getClientIp(req));
      setSessionCookie(req, res, token);
      await logAudit(ctx.db, ctx.user.id, 'admin.verify_passcode', 'user', ctx.user.id);
      ok(res, { verified: true, user: updatedUser, token });
    } catch (err) {
      next(err);
    }
  });

  async function requireAdmin(req: Request, res: Response) {
    const ctx = await requireAuth(req, res);
    if (!ctx) return null;
    if (ctx.user.role !== 'admin') {
      fail(res, 403, 'FORBIDDEN', 'Admin role is required.');
      return null;
    }
    return ctx;
  }

  router.get('/admin/overview', async (req, res, next) => {
    try {
      const ctx = await requireAdmin(req, res);
      if (!ctx) return;
      const [usersCnt, scamsCnt, checkinsCnt, pendingChannels, feedbackRows] = await Promise.all([
        ctx.db.queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM users WHERE deleted_at IS NULL`),
        ctx.db.queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM scam_checks`),
        ctx.db.queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM checkins`),
        ctx.db.query<{ id: string; user_id: string; channel: string; phone_e164: string; hello_token: string; status: string; created_at: string }>(
          `SELECT id, user_id, channel, phone_e164, hello_token, status, created_at FROM messaging_channels ORDER BY created_at DESC LIMIT 25`
        ),
        ctx.db.query<{ id: string; category: string; rating: number; message: string; created_at: string }>(
          `SELECT id, category, rating, message, created_at FROM feedback_entries ORDER BY created_at DESC LIMIT 20`
        ),
      ]);
      ok(res, {
        stats: {
          totalUsers: Number(usersCnt?.cnt ?? 0),
          totalScamChecks: Number(scamsCnt?.cnt ?? 0),
          totalCheckins: Number(checkinsCnt?.cnt ?? 0),
        },
        messagingChannels: pendingChannels,
        recentFeedback: feedbackRows,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/users', async (req, res, next) => {
    try {
      const ctx = await requireAdmin(req, res);
      if (!ctx) return;
      const rows = await ctx.db.query<{
        id: string;
        email: string;
        display_name: string;
        role: UserProfile['role'];
        language: SupportedLanguage;
        created_at: string;
      }>(`SELECT id, email, display_name, role, language, created_at FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 100`);
      ok(res, {
        users: rows.map((u) => ({
          id: u.id,
          email: u.email,
          displayName: u.display_name,
          role: u.role,
          language: u.language,
          createdAt: u.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/users/:id/role', async (req, res, next) => {
    try {
      const ctx = await requireAdmin(req, res);
      if (!ctx) return;
      const parsed = z.object({ role: z.enum(['senior', 'caregiver', 'admin']) }).safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, 'VALIDATION_ERROR', 'Valid role is required.');
      }
      const target = await ctx.db.queryOne<{ id: string }>(`SELECT id FROM users WHERE id = $1 AND deleted_at IS NULL`, [
        req.params.id,
      ]);
      if (!target) return fail(res, 404, 'NOT_FOUND', 'User not found.');
      await ctx.db.execute(`UPDATE users SET role = $1 WHERE id = $2`, [parsed.data.role, target.id]);
      await logAudit(ctx.db, ctx.user.id, 'admin.change_role', 'user', target.id, { role: parsed.data.role });
      ok(res, { id: target.id, role: parsed.data.role });
    } catch (err) {
      next(err);
    }
  });

  router.get('/admin/audit-logs', async (req, res, next) => {
    try {
      const ctx = await requireAdmin(req, res);
      if (!ctx) return;
      const rows = await ctx.db.query<{
        id: string;
        actor_user_id: string | null;
        action: string;
        target_type: string;
        target_id: string | null;
        metadata_json: string;
        created_at: string;
      }>(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50`);
      ok(res, {
        logs: rows.map((r) => ({
          id: r.id,
          actorUserId: r.actor_user_id,
          action: r.action,
          targetType: r.target_type,
          targetId: r.target_id,
          metadataJson: r.metadata_json,
          createdAt: r.created_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/admin/messaging/:id/verify-hello', async (req, res, next) => {
    try {
      const ctx = await requireAdmin(req, res);
      if (!ctx) return;
      const row = await ctx.db.queryOne<{ id: string; hello_token: string }>(
        `SELECT id, hello_token FROM messaging_channels WHERE id = $1`,
        [req.params.id]
      );
      if (!row) return fail(res, 404, 'NOT_FOUND', 'Messaging channel not found.');
      const tokenInput = typeof req.body?.helloToken === 'string' ? req.body.helloToken.trim().toUpperCase() : '';
      if (tokenInput !== row.hello_token) {
        return fail(res, 400, 'INVALID_HELLO_TOKEN', 'HELLO verification code does not match.');
      }
      const verifiedAt = new Date().toISOString();
      await ctx.db.execute(
        `UPDATE messaging_channels SET status = 'backend_verified', verified_at = $1 WHERE id = $2`,
        [verifiedAt, row.id]
      );
      await logAudit(ctx.db, ctx.user.id, 'admin.verify_hello', 'messaging_channel', row.id);
      ok(res, { id: row.id, status: 'backend_verified', verifiedAt });
    } catch (err) {
      next(err);
    }
  });

  // JSON 404/405 for any unmatched /api/* route
  router.all('*', (_req, res) => {
    fail(res, 404, 'API_NOT_FOUND', 'API endpoint not found.');
  });

  return router;
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', createApiRouter());

  // Global JSON error handler for /api
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      return next(err);
    }
    if (err instanceof DatabaseNotPersistentError) {
      return fail(res, 503, err.code, err.message);
    }
    if ((err as { code?: string })?.code === 'SQLITE_UNAVAILABLE') {
      return fail(res, 503, 'SQLITE_UNAVAILABLE', err instanceof Error ? err.message : 'SQLite unavailable');
    }
    if (err instanceof MissingJwtSecretError) {
      return fail(res, 503, err.code, err.message);
    }
    if (err instanceof MissingApiKeyError) {
      return fail(res, 503, err.code, err.message);
    }
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    const code =
      typeof (err as { code?: string })?.code === 'string'
        ? (err as { code: string }).code
        : 'INTERNAL_ERROR';
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    fail(res, status, code, status >= 500 ? message : message);
  });

  return app;
}
