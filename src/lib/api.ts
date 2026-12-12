import type {
  AiConversation,
  AiMessage,
  ApiResponse,
  AuditLogEntry,
  CaregiverLinkView,
  CaregiverSeniorSummary,
  DailyCheckin,
  DbHealthStatus,
  EmergencyContactItem,
  FeedbackEntry,
  HealthStatus,
  LessonItem,
  MessagingChannelItem,
  PermissionLevel,
  ReminderItem,
  ScamCheckResult,
  SupportedLanguage,
  TextSize,
  ThemeMode,
  UserProfile,
  UserRole,
} from '../../shared/types';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const SESSION_TOKEN_KEY = 'buddy_bearer_token';
let inMemoryToken: string | null = null;

function getStoredToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  try {
    const saved = window.sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (saved) {
      inMemoryToken = saved;
      return saved;
    }
  } catch {
    // sessionStorage may be blocked in restricted contexts
  }
  return null;
}

function setStoredToken(token: string | null): void {
  inMemoryToken = token;
  try {
    if (token) {
      window.sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors safely
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const method = (init.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  const token = getStoredToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: 'include',
      headers,
    });
  } catch {
    throw new ApiClientError(0, 'NETWORK_ERROR', 'Unable to reach the server. Please check your connection and try again.');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiClientError(
      response.status,
      'INVALID_RESPONSE',
      `Received unexpected response format (${response.status}). Please retry.`
    );
  }

  const payload = (await response.json()) as ApiResponse<T>;
  if (!response.ok || !payload.success) {
    const errPayload = payload as { success: false; code?: string; error?: string };
    if (response.status === 401) {
      setStoredToken(null);
    }
    throw new ApiClientError(
      response.status,
      errPayload.code || 'REQUEST_FAILED',
      errPayload.error || `Request failed with status ${response.status}`
    );
  }
  return payload.data;
}

export const api = {
  health: () => apiFetch<HealthStatus>('/api/health'),
  healthDb: () => apiFetch<DbHealthStatus>('/api/health/db'),

  register: async (body: {
    email: string;
    password: string;
    displayName: string;
    role: 'senior' | 'caregiver';
    language: SupportedLanguage;
  }) => {
    const data = await apiFetch<{ user: UserProfile; token?: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    if (data.token) setStoredToken(data.token);
    return data;
  },

  login: async (body: { email: string; password: string }) => {
    const data = await apiFetch<{ user: UserProfile; token?: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    if (data.token) setStoredToken(data.token);
    return data;
  },

  logout: async () => {
    setStoredToken(null);
    return apiFetch<{ loggedOut: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  me: () => apiFetch<{ user: UserProfile }>('/api/auth/me'),
  session: () => apiFetch<{ user: UserProfile }>('/api/auth/session'),

  updatePreferences: (body: {
    displayName?: string;
    language?: SupportedLanguage;
    textSize?: TextSize;
    highContrast?: boolean;
    theme?: ThemeMode;
    phone?: string | null;
  }) => apiFetch<{ user: UserProfile }>('/api/auth/preferences', { method: 'PATCH', body: JSON.stringify(body) }),

  exportData: () => apiFetch<Record<string, unknown>>('/api/auth/export'),
  deleteAccount: async () => {
    const data = await apiFetch<{ deleted: boolean }>('/api/auth/account', { method: 'DELETE' });
    setStoredToken(null);
    return data;
  },

  listConversations: () => apiFetch<{ conversations: AiConversation[] }>('/api/ai/conversations'),
  getMessages: (conversationId: string) =>
    apiFetch<{ messages: AiMessage[] }>(`/api/ai/conversations/${encodeURIComponent(conversationId)}/messages`),
  chat: (body: { conversationId?: string; message: string; language?: SupportedLanguage }) =>
    apiFetch<{
      conversationId: string;
      model: string;
      userMessage: AiMessage;
      assistantMessage: AiMessage;
    }>('/api/ai/chat', { method: 'POST', body: JSON.stringify(body) }),
  deleteConversation: (conversationId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/ai/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE',
    }),

  checkScam: (body: { inputText: string; channel: string; language?: SupportedLanguage }) =>
    apiFetch<{ result: ScamCheckResult }>('/api/scam/check', { method: 'POST', body: JSON.stringify(body) }),
  scamHistory: () => apiFetch<{ history: ScamCheckResult[] }>('/api/scam/history'),

  listCheckins: () => apiFetch<{ checkins: DailyCheckin[] }>('/api/checkins'),
  submitCheckin: (body: {
    mood: number;
    energy: number;
    painLevel: number;
    hydrationOk: boolean;
    medsTaken: boolean;
    note: string;
  }) => apiFetch<{ checkin: DailyCheckin; deduplicated: boolean }>('/api/checkins', { method: 'POST', body: JSON.stringify(body) }),

  listLessons: () => apiFetch<{ lessons: LessonItem[] }>('/api/lessons'),
  saveLessonProgress: (slug: string, body: { completedSteps: number[]; completed: boolean }) =>
    apiFetch<{ slug: string; completedSteps: number[]; completed: boolean; completedAt: string | null }>(
      `/api/lessons/${encodeURIComponent(slug)}/progress`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  createInvite: () =>
    apiFetch<{ id: string; code: string; expiresAt: string }>('/api/permissions/invite', { method: 'POST' }),
  redeemInvite: (body: { code: string; permissionLevel: PermissionLevel }) =>
    apiFetch<{ linkId: string; seniorId: string; permissionLevel: PermissionLevel }>('/api/permissions/redeem', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  listLinks: () => apiFetch<{ links: CaregiverLinkView[] }>('/api/permissions/links'),
  updateLink: (id: string, body: { permissionLevel?: PermissionLevel; status?: 'active' | 'revoked' }) =>
    apiFetch<{ id: string; permissionLevel: PermissionLevel; status: 'active' | 'revoked'; revokedAt: string | null }>(
      `/api/permissions/links/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(body) }
    ),
  getSeniorSummary: (seniorId: string) =>
    apiFetch<{ summary: CaregiverSeniorSummary }>(`/api/caregiver/seniors/${encodeURIComponent(seniorId)}/summary`),
  resolveAlert: (alertId: string) =>
    apiFetch<{ id: string; resolved: boolean; resolvedAt: string }>(
      `/api/caregiver/alerts/${encodeURIComponent(alertId)}/resolve`,
      { method: 'POST' }
    ),

  listReminders: () => apiFetch<{ reminders: ReminderItem[] }>('/api/reminders'),
  createReminder: (body: {
    title: string;
    category: string;
    dueAt: string;
    recurrence: string;
    channel: string;
    seniorId?: string;
  }) => apiFetch<{ reminder: ReminderItem }>('/api/reminders', { method: 'POST', body: JSON.stringify(body) }),
  failReminder: (id: string, reason?: string) =>
    apiFetch<{ id: string; status: string; lastError: string }>(`/api/reminders/${encodeURIComponent(id)}/fail`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  retryReminder: (id: string) =>
    apiFetch<{ id: string; status: string; retryCount: number }>(`/api/reminders/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
    }),
  ackReminder: (id: string) =>
    apiFetch<{ id: string; status: string; ackAt: string }>(`/api/reminders/${encodeURIComponent(id)}/ack`, {
      method: 'POST',
    }),
  deleteReminder: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/reminders/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listMessagingChannels: () =>
    apiFetch<{ channels: MessagingChannelItem[]; buddyNumber: string | null }>('/api/messaging/channels'),
  onboardMessaging: (body: { channel: 'whatsapp' | 'sms'; phoneE164: string; ownedBySenior: true }) =>
    apiFetch<{ channel: MessagingChannelItem }>('/api/messaging/onboard', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  pauseMessaging: (id: string) =>
    apiFetch<{ id: string; status: string }>(`/api/messaging/channels/${encodeURIComponent(id)}/pause`, {
      method: 'POST',
    }),

  listContacts: () => apiFetch<{ contacts: EmergencyContactItem[] }>('/api/emergency-contacts'),
  addContact: (body: { name: string; relationship: string; phone: string; isPrimary: boolean }) =>
    apiFetch<{ contact: EmergencyContactItem }>('/api/emergency-contacts', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteContact: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/emergency-contacts/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listFeedback: () => apiFetch<{ feedback: FeedbackEntry[] }>('/api/feedback'),
  submitFeedback: (body: { category: string; rating: number; message: string }) =>
    apiFetch<{ entry: FeedbackEntry }>('/api/feedback', { method: 'POST', body: JSON.stringify(body) }),

  adminStatus: () =>
    apiFetch<{ passcodeConfigured: boolean; needsBootstrap: boolean; isAdmin: boolean }>('/api/admin/status'),
  adminBootstrap: (passcode: string) =>
    apiFetch<{ claimed: boolean; role: string }>('/api/admin/bootstrap', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),
  adminVerifyPasscode: async (passcode: string) => {
    const data = await apiFetch<{ verified: boolean; user: UserProfile; token?: string }>('/api/admin/verify-passcode', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
    if (data.token) setStoredToken(data.token);
    return data;
  },
  adminOverview: () =>
    apiFetch<{
      stats: { totalUsers: number; totalScamChecks: number; totalCheckins: number };
      messagingChannels: Array<{
        id: string;
        user_id: string;
        channel: string;
        phone_e164: string;
        hello_token: string;
        status: string;
        created_at: string;
      }>;
      recentFeedback: Array<{
        id: string;
        category: string;
        rating: number;
        message: string;
        created_at: string;
      }>;
    }>('/api/admin/overview'),
  adminUsers: () =>
    apiFetch<{ users: Array<Pick<UserProfile, 'id' | 'email' | 'displayName' | 'role' | 'language' | 'createdAt'>> }>(
      '/api/admin/users'
    ),
  adminChangeRole: (userId: string, role: UserRole) =>
    apiFetch<{ id: string; role: UserRole }>(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  adminAuditLogs: () => apiFetch<{ logs: AuditLogEntry[] }>('/api/admin/audit-logs'),
  adminVerifyHello: (channelId: string, helloToken: string) =>
    apiFetch<{ id: string; status: string; verifiedAt: string }>(
      `/api/admin/messaging/${encodeURIComponent(channelId)}/verify-hello`,
      { method: 'POST', body: JSON.stringify({ helloToken }) }
    ),
};
