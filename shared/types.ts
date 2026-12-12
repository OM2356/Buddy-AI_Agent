export type UserRole = 'senior' | 'caregiver' | 'admin';
export type SupportedLanguage = 'en' | 'hi' | 'mr' | 'hinglish';
export type TextSize = 'sm' | 'normal' | 'lg' | 'xl';
export type ThemeMode = 'light' | 'dark';
export type PermissionLevel = 'minimal' | 'balanced' | 'full';
export type LinkStatus = 'active' | 'revoked';
export type ScamRiskLevel = 'RED' | 'YELLOW' | 'GREEN';
export type ScamSource = 'gemini' | 'heuristic_fallback';
export type ReminderStatus = 'scheduled' | 'sent' | 'failed' | 'acknowledged';
export type MessagingChannelType = 'whatsapp' | 'sms';
export type MessagingStatus = 'pending_hello' | 'backend_verified' | 'paused';

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiError {
  success: false;
  code: string;
  error: string;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError;

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  language: SupportedLanguage;
  textSize: TextSize;
  highContrast: boolean;
  theme: ThemeMode;
  phone: string | null;
  createdAt: string;
}

export interface AiConversation {
  id: string;
  userId: string;
  title: string;
  language: SupportedLanguage;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  model: string | null;
  language: SupportedLanguage;
  createdAt: string;
}

export interface ScamCheckResult {
  id: string;
  inputText: string;
  channel: string;
  riskLevel: ScamRiskLevel;
  summary: string;
  reasons: string[];
  nextSteps: string[];
  source: ScamSource;
  createdAt: string;
}

export interface DailyCheckin {
  id: string;
  userId: string;
  checkinDate: string;
  mood: number;
  energy: number;
  painLevel: number;
  hydrationOk: boolean;
  medsTaken: boolean;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface LessonLocalizedContent {
  en: string;
  hi: string;
  mr: string;
  hinglish: string;
}

export interface LessonItem {
  id: string;
  slug: string;
  category: string;
  title: LessonLocalizedContent;
  summary: LessonLocalizedContent;
  steps: {
    en: string[];
    hi: string[];
    mr: string[];
    hinglish: string[];
  };
  durationMin: number;
  sortOrder: number;
  completedSteps: number[];
  completed: boolean;
  completedAt: string | null;
}

export interface CaregiverLinkView {
  id: string;
  seniorId: string;
  seniorName: string;
  seniorEmail: string;
  caregiverId: string;
  caregiverName: string;
  caregiverEmail: string;
  permissionLevel: PermissionLevel;
  status: LinkStatus;
  createdAt: string;
  revokedAt: string | null;
}

export interface CaregiverSeniorSummary {
  senior: {
    id: string;
    displayName: string;
    language: SupportedLanguage;
  };
  permissionLevel: PermissionLevel;
  latestCheckin: DailyCheckin | null;
  recentCheckinsCount: number;
  scamAlertsCount: number;
  highRiskScamsCount: number;
  recentScams: Array<{
    id: string;
    riskLevel: ScamRiskLevel;
    summary: string;
    createdAt: string;
  }>;
  reminders: ReminderItem[];
  conversationsCount?: number;
  alerts?: SafetyAlertItem[];
}

export interface ReminderItem {
  id: string;
  userId: string;
  createdById: string;
  title: string;
  category: string;
  dueAt: string;
  recurrence: string;
  channel: string;
  status: ReminderStatus;
  retryCount: number;
  lastError: string | null;
  ackAt: string | null;
  createdAt: string;
}

export interface MessagingChannelItem {
  id: string;
  userId: string;
  channel: MessagingChannelType;
  phoneE164: string;
  ownedBySenior: boolean;
  status: MessagingStatus;
  helloToken: string;
  verifiedAt: string | null;
  createdAt: string;
  buddyNumber: string | null;
}

export interface EmergencyContactItem {
  id: string;
  userId: string;
  name: string;
  relationship: string;
  phone: string;
  isPrimary: boolean;
  createdAt: string;
}

export interface FeedbackEntry {
  id: string;
  userId: string;
  category: string;
  rating: number;
  message: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  metadataJson: string;
  createdAt: string;
}

export interface HealthStatus {
  ok: boolean;
  engine: 'postgres' | 'sqlite';
  environment: 'vercel' | 'railway' | 'local-or-aistudio';
  cookieMode: 'none-secure-partitioned' | 'lax-http';
  aiConfigured: boolean;
  defaultModel: string;
  fallbackModel: string;
  database: {
    engine: 'postgres' | 'sqlite';
    connected: boolean;
  };
  auth: {
    jwtSecretConfigured: boolean;
    cookieMode: 'none-secure-partitioned' | 'lax-http';
  };
  ai: {
    configured: boolean;
    defaultModel: string;
    fallbackModel: string;
  };
}

export interface SafetyAlertItem {
  id: string;
  seniorId: string;
  alertType: string;
  severity: string;
  summary: string;
  resolved: boolean;
  createdAt: string;
  resolvedAt: string | null;
}

export interface DbHealthStatus {
  ok: boolean;
  connected: boolean;
  engine: 'postgres' | 'sqlite';
  schemaReady: boolean;
  tableCount: number;
  expectedTableCount: number;
  missingTables: string[];
  migrationCount: number;
}
