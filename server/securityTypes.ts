import type { Difficulty, FighterId, RoundSummaryRecord } from '../src/game/types.ts';

export type UserRole = 'player' | 'admin';

export interface AuthUser {
  userId: string;
  username: string;
  role: UserRole;
}

export interface ServerUserRecord {
  userId: string;
  username: string;
  normalizedUsername: string;
  role: UserRole;
  passwordHash: string;
  createdAt: number;
}

export interface PendingMatchSession {
  matchId: string;
  playerId: string;
  difficulty: Difficulty;
  issuedAt: number;
  expiresAt: number;
  consumed: boolean;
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
  eventCount: number;
  roundSummaries: RoundSummaryRecord[];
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

export interface LeaderboardEntry {
  username: string;
  rankTier: string;
  xp: number;
  wins: number;
  losses: number;
  draws: number;
  bestCombo: number;
}

export type SecurityAlertSeverity = 'info' | 'warning' | 'critical';

export interface SecurityAlert {
  id: string;
  timestamp: number;
  severity: SecurityAlertSeverity;
  category: 'auth_failure' | 'rate_limit' | 'match_integrity' | 'admin_access' | 'usage_threshold';
  message: string;
  actor: string;
}

export interface AdminAuditLogEntry {
  id: string;
  timestamp: number;
  adminId: string;
  adminUsername: string;
  action: string;
  target: string;
  detail: string;
}

export interface UsageMetrics {
  totalApiRequests: number;
  authSuccessCount: number;
  authFailureCount: number;
  rateLimitHits: number;
  matchSubmissionsVerified: number;
  matchTamperRejected: number;
  adminCalls: number;
  usageAlertTriggered: boolean;
}

export interface DifficultyOverride {
  thinkInterval: number;
  baseBlock: number;
  baseDodge: number;
  baseCounter: number;
  aggressionBase: number;
  adaptAuthority: number;
}

export type AIConfigOverrides = Partial<Record<Difficulty, DifficultyOverride>>;
