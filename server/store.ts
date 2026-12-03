import type { Difficulty } from '../src/game/types.ts';
import type {
  AIConfigOverrides,
  DifficultyOverride,
  LeaderboardEntry,
  PendingMatchSession,
  SecurityAlert,
  ServerUserRecord,
  UsageMetrics,
  VerifiedMatchRecord,
  VerifiedPlayerProfile,
} from './securityTypes.ts';

export function computeRankTier(xp: number): string {
  if (xp >= 2500) return 'Grandmaster';
  if (xp >= 1200) return 'Master';
  if (xp >= 550) return 'Warrior';
  if (xp >= 200) return 'Contender';
  return 'Initiate';
}

export class ServerSecurityStore {
  private usersById = new Map<string, ServerUserRecord>();
  private userIdByNormalizedName = new Map<string, string>();
  private adminAccount: ServerUserRecord | null = null;
  private revokedTokenIds = new Map<string, number>();

  private profiles = new Map<string, VerifiedPlayerProfile>();
  private matchesByPlayer = new Map<string, VerifiedMatchRecord[]>();
  private pendingMatches = new Map<string, PendingMatchSession>();
  private matchCounter = 0;

  private alerts: SecurityAlert[] = [];
  private alertSeq = 0;
  private metrics: UsageMetrics = {
    totalApiRequests: 0,
    authSuccessCount: 0,
    authFailureCount: 0,
    rateLimitHits: 0,
    matchSubmissionsVerified: 0,
    matchTamperRejected: 0,
    adminCalls: 0,
    usageAlertTriggered: false,
  };

  private aiConfigOverrides: AIConfigOverrides = {};

  public hasAdminAccount(): boolean {
    return this.adminAccount !== null;
  }

  public getAdminAccount(): ServerUserRecord | null {
    return this.adminAccount;
  }

  public setAdminAccountAtomic(record: ServerUserRecord): boolean {
    if (this.adminAccount !== null) {
      return false;
    }
    this.adminAccount = record;
    this.usersById.set(record.userId, record);
    return true;
  }

  public getUserByUsername(username: string): ServerUserRecord | undefined {
    const key = username.trim().toLowerCase();
    const id = this.userIdByNormalizedName.get(key);
    return id ? this.usersById.get(id) : undefined;
  }

  public getUserById(userId: string): ServerUserRecord | undefined {
    return this.usersById.get(userId);
  }

  public createPlayerAccount(record: ServerUserRecord): boolean {
    if (this.userIdByNormalizedName.has(record.normalizedUsername)) {
      return false;
    }
    this.userIdByNormalizedName.set(record.normalizedUsername, record.userId);
    this.usersById.set(record.userId, record);
    this.profiles.set(record.userId, {
      playerId: record.userId,
      username: record.username,
      role: 'player',
      xp: 0,
      rankTier: 'Initiate',
      wins: 0,
      losses: 0,
      draws: 0,
      matchesPlayed: 0,
      bestCombo: 0,
      totalDamage: 0,
      updatedAt: Date.now(),
    });
    this.matchesByPlayer.set(record.userId, []);
    return true;
  }

  public revokeToken(jti: string, expiresAtMs: number) {
    this.revokedTokenIds.set(jti, expiresAtMs);
    if (this.revokedTokenIds.size > 2000) {
      const now = Date.now();
      for (const [id, exp] of this.revokedTokenIds.entries()) {
        if (exp <= now) this.revokedTokenIds.delete(id);
      }
    }
  }

  public isTokenRevoked(jti: string): boolean {
    const exp = this.revokedTokenIds.get(jti);
    if (exp === undefined) return false;
    if (exp <= Date.now()) {
      this.revokedTokenIds.delete(jti);
      return false;
    }
    return true;
  }

  public createPendingMatch(playerId: string, difficulty: Difficulty): PendingMatchSession {
    // Prune stale pending matches for this user (keep max 3 active)
    const now = Date.now();
    const userPending: PendingMatchSession[] = [];
    for (const [id, sess] of this.pendingMatches.entries()) {
      if (sess.expiresAt <= now || sess.consumed) {
        this.pendingMatches.delete(id);
      } else if (sess.playerId === playerId) {
        userPending.push(sess);
      }
    }
    if (userPending.length >= 3) {
      userPending.sort((a, b) => a.issuedAt - b.issuedAt);
      this.pendingMatches.delete(userPending[0].matchId);
    }

    this.matchCounter += 1;
    const matchId = `SC-${String(this.matchCounter).padStart(4, '0')}`;
    const session: PendingMatchSession = {
      matchId,
      playerId,
      difficulty,
      issuedAt: now,
      expiresAt: now + 30 * 60 * 1000,
      consumed: false,
    };
    this.pendingMatches.set(matchId, session);
    return session;
  }

  public getPendingMatch(matchId: string): PendingMatchSession | undefined {
    return this.pendingMatches.get(matchId);
  }

  public consumePendingMatch(matchId: string): boolean {
    const sess = this.pendingMatches.get(matchId);
    if (!sess || sess.consumed || sess.expiresAt <= Date.now()) {
      return false;
    }
    sess.consumed = true;
    return true;
  }

  public getProfile(playerId: string): VerifiedPlayerProfile | undefined {
    const p = this.profiles.get(playerId);
    return p ? { ...p } : undefined;
  }

  public getPlayerMatches(playerId: string): VerifiedMatchRecord[] {
    return [...(this.matchesByPlayer.get(playerId) ?? [])];
  }

  public recordVerifiedMatch(record: VerifiedMatchRecord): VerifiedPlayerProfile | undefined {
    const profile = this.profiles.get(record.playerId);
    if (!profile) return undefined;

    profile.matchesPlayed += 1;
    if (record.winner === 'hero') profile.wins += 1;
    else if (record.winner === 'rival') profile.losses += 1;
    else profile.draws += 1;

    profile.xp += record.xpEarned;
    profile.rankTier = computeRankTier(profile.xp);
    profile.bestCombo = Math.max(profile.bestCombo, record.maxCombo);
    profile.totalDamage = Number((profile.totalDamage + record.damageDealt).toFixed(1));
    profile.updatedAt = Date.now();

    const existing = this.matchesByPlayer.get(record.playerId) ?? [];
    this.matchesByPlayer.set(record.playerId, [record, ...existing].slice(0, 25));
    this.metrics.matchSubmissionsVerified += 1;
    return { ...profile };
  }

  public getLeaderboard(limit = 20): LeaderboardEntry[] {
    const entries: LeaderboardEntry[] = [];
    for (const p of this.profiles.values()) {
      if (p.role !== 'player') continue;
      entries.push({
        username: p.username,
        rankTier: p.rankTier,
        xp: p.xp,
        wins: p.wins,
        losses: p.losses,
        draws: p.draws,
        bestCombo: p.bestCombo,
      });
    }
    entries.sort((a, b) => b.xp - a.xp || b.wins - a.wins);
    return entries.slice(0, limit);
  }

  public listPlayerSummariesForAdmin(): VerifiedPlayerProfile[] {
    return Array.from(this.profiles.values())
      .map((p) => ({ ...p }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  public resetPlayerRecordsByAdmin(playerId: string): boolean {
    const profile = this.profiles.get(playerId);
    if (!profile) return false;
    profile.xp = 0;
    profile.rankTier = 'Initiate';
    profile.wins = 0;
    profile.losses = 0;
    profile.draws = 0;
    profile.matchesPlayed = 0;
    profile.bestCombo = 0;
    profile.totalDamage = 0;
    profile.updatedAt = Date.now();
    this.matchesByPlayer.set(playerId, []);
    return true;
  }

  public incrementApiRequest() {
    this.metrics.totalApiRequests += 1;
    if (this.metrics.totalApiRequests >= 500 && !this.metrics.usageAlertTriggered) {
      this.metrics.usageAlertTriggered = true;
      this.addAlert(
        'warning',
        'usage_threshold',
        'High API request volume reached (>500 requests in current window).',
        'system'
      );
    }
  }

  public recordAuthSuccess() {
    this.metrics.authSuccessCount += 1;
  }

  public recordAuthFailure(actor: string, detail: string) {
    this.metrics.authFailureCount += 1;
    this.addAlert('warning', 'auth_failure', detail, actor);
  }

  public recordRateLimitHit(actor: string, path: string) {
    this.metrics.rateLimitHits += 1;
    this.addAlert('warning', 'rate_limit', `Rate limit enforced on ${path}`, actor);
  }

  public recordMatchTamper(actor: string, reason: string) {
    this.metrics.matchTamperRejected += 1;
    this.addAlert('critical', 'match_integrity', reason, actor);
  }

  public recordAdminAccess(actor: string, action: string, denied = false) {
    if (!denied) {
      this.metrics.adminCalls += 1;
    } else {
      this.addAlert('critical', 'admin_access', `Unauthorized admin access blocked: ${action}`, actor);
    }
  }

  public addAlert(
    severity: SecurityAlert['severity'],
    category: SecurityAlert['category'],
    message: string,
    actor: string
  ) {
    const alert: SecurityAlert = {
      id: `ALT-${++this.alertSeq}`,
      timestamp: Date.now(),
      severity,
      category,
      message: message.slice(0, 180),
      actor: actor.slice(0, 48),
    };
    this.alerts.unshift(alert);
    if (this.alerts.length > 50) {
      this.alerts.pop();
    }
  }

  public clearAlerts() {
    this.alerts = [];
  }

  public getAlerts(): SecurityAlert[] {
    return [...this.alerts];
  }

  public getMetrics(): UsageMetrics {
    return { ...this.metrics };
  }

  public setAiConfigOverride(difficulty: Difficulty, override: DifficultyOverride) {
    this.aiConfigOverrides[difficulty] = { ...override };
  }

  public getAiConfigOverrides(): AIConfigOverrides {
    return { ...this.aiConfigOverrides };
  }
}

export const securityStore = new ServerSecurityStore();
