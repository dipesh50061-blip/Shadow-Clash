import type { CompactCombatEventTuple } from '../game/combatEvents';
import type {
  AIComparisonTestResult,
  CombatEvent,
  Difficulty,
  FighterId,
  RoundSummaryRecord,
} from '../game/types';

export type UserRole = 'player' | 'admin';

export interface AuthUser {
  userId: string;
  username: string;
  role: UserRole;
}

export interface VerifiedPlayerProfile {
  playerId: string;
  username: string;
  role: UserRole;
  xp: number;
  rankTier: string;
  wins: number;
  losses: number;
  draws: number;
  matchesPlayed: number;
  bestCombo: number;
  totalDamage: number;
  updatedAt: number;
}

export interface VerifiedMatchRecord {
  matchId: string;
  playerId: string;
  username: string;
  timestamp: string;
  submittedAt: number;
  difficulty: Difficulty;
  winner: FighterId | 'draw';
  score: string;
  damageDealt: number;
  hitsLanded: number;
  attacksAttempted: number;
  maxCombo: number;
  playerAccuracyPct: number | null;
  mostCommonPlayerAttack: string;
  adaptationLevel: number;
  aiDefensePct: number | null;
  aiBlockSuccessPct: number | null;
  aiDodgeSuccessPct: number | null;
  aiCounterSuccessPct: number | null;
  strategyChangesSummary: string;
  xpEarned: number;
  validationPassed: boolean;
  eventCount?: number;
  roundSummaries: RoundSummaryRecord[];
}

export interface PaginatedMatchesResponse {
  matches: VerifiedMatchRecord[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface PaginatedMatchEventsResponse {
  events: CombatEvent[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface LeaderboardEntry {
  username: string;
  rankTier: string;
  xp: number;
  wins: number;
  losses: number;
  draws: number;
  bestCombo: number;
}

export interface SecurityAlertDto {
  id: string;
  timestamp: number;
  severity: 'info' | 'warning' | 'critical';
  category: 'auth_failure' | 'rate_limit' | 'match_integrity' | 'admin_access' | 'usage_threshold';
  message: string;
  actor: string;
}

export interface AdminAuditLogDto {
  id: string;
  timestamp: number;
  adminId: string;
  adminUsername: string;
  action: string;
  target: string;
  detail: string;
}

export interface UsageMetricsDto {
  totalApiRequests: number;
  authSuccessCount: number;
  authFailureCount: number;
  rateLimitHits: number;
  matchSubmissionsVerified: number;
  matchTamperRejected: number;
  adminCalls: number;
  usageAlertTriggered: boolean;
}

export interface DifficultyOverrideDto {
  thinkInterval: number;
  baseBlock: number;
  baseDodge: number;
  baseCounter: number;
  aggressionBase: number;
  adaptAuthority: number;
}

export interface AdminOverviewResponse {
  metrics: UsageMetricsDto;
  alerts: SecurityAlertDto[];
  auditLogs: AdminAuditLogDto[];
  players: VerifiedPlayerProfile[];
  aiProfiles: Record<Difficulty, DifficultyOverrideDto & { comboDepth: number; whiffPunishBase: number }>;
  aiOverrides: Partial<Record<Difficulty, DifficultyOverrideDto>>;
}

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

// Strict in-memory session token storage (never persisted to disk or browser storage)
let inMemoryAuthToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function clearAuthToken() {
  inMemoryAuthToken = null;
}

export function setOnUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorizedHandler = handler;
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    auth?: boolean;
  } = {}
): Promise<ApiResult<T>> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.auth && inMemoryAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryAuthToken}`;
  }

  try {
    const res = await fetch(`/api${path}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });

    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }

    if (!res.ok) {
      if (res.status === 401 && options.auth && inMemoryAuthToken) {
        inMemoryAuthToken = null;
        onUnauthorizedHandler?.();
      }
      const errMsg =
        json && typeof json === 'object' && 'error' in json && typeof (json as { error: unknown }).error === 'string'
          ? (json as { error: string }).error
          : `Request failed (${res.status})`;
      return { ok: false, status: res.status, error: errMsg };
    }

    return { ok: true, status: res.status, data: json as T };
  } catch {
    return { ok: false, status: 0, error: 'Unable to reach server API.' };
  }
}

export async function fetchSession(): Promise<ApiResult<{ user: AuthUser }>> {
  return apiRequest('/auth/session', { auth: true });
}

export async function logoutSession(): Promise<ApiResult<{ ok: boolean }>> {
  const res = await apiRequest<{ ok: boolean }>('/auth/logout', { method: 'POST', auth: true });
  clearAuthToken();
  return res;
}

export async function registerPlayer(
  username: string,
  password: string
): Promise<ApiResult<{ token: string; expiresAt: number; user: AuthUser }>> {
  const res = await apiRequest<{ token: string; expiresAt: number; user: AuthUser }>(
    '/auth/register',
    { method: 'POST', body: { username, password } }
  );
  if (res.ok && res.data?.token) {
    setAuthToken(res.data.token);
  }
  return res;
}

export async function loginPlayer(
  username: string,
  password: string
): Promise<ApiResult<{ token: string; expiresAt: number; user: AuthUser }>> {
  const res = await apiRequest<{ token: string; expiresAt: number; user: AuthUser }>(
    '/auth/login',
    { method: 'POST', body: { username, password } }
  );
  if (res.ok && res.data?.token) {
    setAuthToken(res.data.token);
  }
  return res;
}

export async function fetchAdminStatus(): Promise<
  ApiResult<{ adminConfigured: boolean; envPasscodeActive: boolean }>
> {
  return apiRequest('/auth/admin/status');
}

export async function claimAdminAccount(
  password: string
): Promise<ApiResult<{ token: string; expiresAt: number; user: AuthUser }>> {
  const res = await apiRequest<{ token: string; expiresAt: number; user: AuthUser }>(
    '/auth/admin/claim',
    { method: 'POST', body: { password } }
  );
  if (res.ok && res.data?.token) {
    setAuthToken(res.data.token);
  }
  return res;
}

export async function loginAdmin(
  password: string
): Promise<ApiResult<{ token: string; expiresAt: number; user: AuthUser }>> {
  const res = await apiRequest<{ token: string; expiresAt: number; user: AuthUser }>(
    '/auth/admin/login',
    { method: 'POST', body: { password } }
  );
  if (res.ok && res.data?.token) {
    setAuthToken(res.data.token);
  }
  return res;
}

export async function fetchLeaderboard(): Promise<ApiResult<{ leaderboard: LeaderboardEntry[] }>> {
  return apiRequest('/leaderboard');
}

export async function fetchPlayerProfile(): Promise<ApiResult<{ profile: VerifiedPlayerProfile }>> {
  return apiRequest('/player/profile', { auth: true });
}

export async function fetchPlayerMatches(
  page = 1,
  limit = 15
): Promise<ApiResult<PaginatedMatchesResponse>> {
  return apiRequest(`/player/matches?page=${page}&limit=${limit}`, { auth: true });
}

export async function fetchMatchEvents(
  matchId: string,
  page = 1,
  limit = 50
): Promise<ApiResult<PaginatedMatchEventsResponse>> {
  return apiRequest(
    `/player/matches/${encodeURIComponent(matchId)}/events?page=${page}&limit=${limit}`,
    { auth: true }
  );
}

export async function startServerMatch(
  difficulty: Difficulty
): Promise<ApiResult<{ matchId: string; matchToken: string; difficulty: Difficulty; expiresAt: number }>> {
  return apiRequest('/matches/start', {
    method: 'POST',
    auth: true,
    body: { difficulty },
  });
}

export async function uploadMatchEventBatch(
  matchToken: string,
  compactEvents: CompactCombatEventTuple[]
): Promise<ApiResult<{ matchId: string; storedCount: number; maxSeq: number }>> {
  return apiRequest('/matches/events', {
    method: 'POST',
    auth: true,
    body: { matchToken, compactEvents },
  });
}

export interface SubmitMatchPayload {
  matchToken: string;
  adaptationLevel: number;
  aiDefensePct: number | null;
  aiBlockSuccessPct: number | null;
  aiDodgeSuccessPct: number | null;
  aiCounterSuccessPct: number | null;
  strategyChangesSummary: string;
  compactEvents?: CompactCombatEventTuple[];
}

export async function submitServerMatch(
  payload: SubmitMatchPayload
): Promise<ApiResult<{ record: VerifiedMatchRecord; profile: VerifiedPlayerProfile }>> {
  return apiRequest('/matches/submit', {
    method: 'POST',
    auth: true,
    body: payload,
  });
}

export async function fetchAdminOverview(): Promise<ApiResult<AdminOverviewResponse>> {
  return apiRequest('/admin/overview', { auth: true });
}

export async function runAdminAiComparison(
  difficulty: Difficulty
): Promise<ApiResult<{ difficulty: Difficulty; results: AIComparisonTestResult[] }>> {
  return apiRequest('/admin/ai-comparison', {
    method: 'POST',
    auth: true,
    body: { difficulty },
  });
}

export async function updateAdminAiConfig(
  difficulty: Difficulty,
  override: DifficultyOverrideDto
): Promise<ApiResult<{ difficulty: Difficulty; override: DifficultyOverrideDto }>> {
  return apiRequest('/admin/ai-config', {
    method: 'PUT',
    auth: true,
    body: { difficulty, ...override },
  });
}

export async function resetPlayerRecordsAdmin(
  playerId: string
): Promise<ApiResult<{ ok: boolean; playerId: string }>> {
  return apiRequest(`/admin/players/${encodeURIComponent(playerId)}/records`, {
    method: 'DELETE',
    auth: true,
  });
}

export async function clearAdminAlerts(): Promise<ApiResult<{ ok: boolean }>> {
  return apiRequest('/admin/alerts/clear', {
    method: 'POST',
    auth: true,
  });
}
