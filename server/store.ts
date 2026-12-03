import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { CompactCombatEventTuple } from '../src/game/combatEvents.ts';
import { fromCompactEventTuple } from '../src/game/combatEvents.ts';
import type { CombatEvent, Difficulty, FighterId, RoundSummaryRecord } from '../src/game/types.ts';
import type {
  AdminAuditLogEntry,
  AIConfigOverrides,
  DifficultyOverride,
  LeaderboardEntry,
  PendingMatchSession,
  SecurityAlert,
  ServerUserRecord,
  UsageMetrics,
  UserRole,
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

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'shadow_clash.db');

export class ServerSecurityStore {
  private db: DatabaseSync;

  constructor(dbFilePath: string = DEFAULT_DB_PATH) {
    if (dbFilePath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
    }
    this.db = new DatabaseSync(dbFilePath);
    if (dbFilePath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  public close() {
    this.db.close();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        user_id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        normalized_username TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS profiles (
        player_id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        role TEXT NOT NULL,
        xp INTEGER NOT NULL DEFAULT 0,
        rank_tier TEXT NOT NULL DEFAULT 'Initiate',
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        draws INTEGER NOT NULL DEFAULT 0,
        matches_played INTEGER NOT NULL DEFAULT 0,
        best_combo INTEGER NOT NULL DEFAULT 0,
        total_damage REAL NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pending_matches (
        match_id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        issued_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        consumed INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS match_events (
        match_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        round INTEGER NOT NULL,
        type_idx INTEGER NOT NULL,
        attacker_bit INTEGER NOT NULL,
        attack_idx INTEGER NOT NULL,
        ts_centi INTEGER NOT NULL,
        dmg_tenths INTEGER NOT NULL,
        attack_seq INTEGER NOT NULL,
        combo_count INTEGER NOT NULL,
        flags INTEGER NOT NULL,
        PRIMARY KEY (match_id, seq)
      );

      CREATE TABLE IF NOT EXISTS matches (
        match_id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL,
        username TEXT NOT NULL,
        timestamp_label TEXT NOT NULL,
        submitted_at INTEGER NOT NULL,
        difficulty TEXT NOT NULL,
        winner TEXT NOT NULL,
        score TEXT NOT NULL,
        damage_dealt REAL NOT NULL,
        hits_landed INTEGER NOT NULL,
        attacks_attempted INTEGER NOT NULL,
        max_combo INTEGER NOT NULL,
        player_accuracy_pct INTEGER,
        most_common_player_attack TEXT NOT NULL,
        adaptation_level INTEGER NOT NULL,
        ai_defense_pct INTEGER,
        ai_block_success_pct INTEGER,
        ai_dodge_success_pct INTEGER,
        ai_counter_success_pct INTEGER,
        strategy_changes_summary TEXT NOT NULL,
        xp_earned INTEGER NOT NULL,
        validation_passed INTEGER NOT NULL,
        event_count INTEGER NOT NULL,
        round_summaries_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_matches_player_time
        ON matches (player_id, submitted_at DESC);

      CREATE TABLE IF NOT EXISTS revoked_tokens (
        jti TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS security_alerts (
        id TEXT PRIMARY KEY,
        seq INTEGER NOT NULL,
        timestamp INTEGER NOT NULL,
        severity TEXT NOT NULL,
        category TEXT NOT NULL,
        message TEXT NOT NULL,
        actor TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id TEXT PRIMARY KEY,
        seq INTEGER NOT NULL,
        timestamp INTEGER NOT NULL,
        admin_id TEXT NOT NULL,
        admin_username TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        detail TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_config_overrides (
        difficulty TEXT PRIMARY KEY,
        config_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS counters (
        key TEXT PRIMARY KEY,
        value INTEGER NOT NULL
      );
    `);
  }

  private nextCounter(key: string): number {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const row = this.db.prepare('SELECT value FROM counters WHERE key = ?').get(key) as
        | { value: number }
        | undefined;
      const nextVal = (row?.value ?? 0) + 1;
      this.db
        .prepare(
          'INSERT INTO counters (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
        )
        .run(key, nextVal);
      this.db.exec('COMMIT;');
      return nextVal;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  private incrementMetric(key: string, amount = 1): number {
    const row = this.db.prepare('SELECT value FROM counters WHERE key = ?').get(key) as
      | { value: number }
      | undefined;
    const nextVal = (row?.value ?? 0) + amount;
    this.db
      .prepare(
        'INSERT INTO counters (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
      .run(key, nextVal);
    return nextVal;
  }

  private getMetricValue(key: string): number {
    const row = this.db.prepare('SELECT value FROM counters WHERE key = ?').get(key) as
      | { value: number }
      | undefined;
    return row?.value ?? 0;
  }

  private mapUserRow(row: Record<string, unknown> | undefined): ServerUserRecord | undefined {
    if (!row) return undefined;
    return {
      userId: String(row.user_id),
      username: String(row.username),
      normalizedUsername: String(row.normalized_username),
      role: String(row.role) as UserRole,
      passwordHash: String(row.password_hash),
      createdAt: Number(row.created_at),
    };
  }

  private mapProfileRow(row: Record<string, unknown> | undefined): VerifiedPlayerProfile | undefined {
    if (!row) return undefined;
    return {
      playerId: String(row.player_id),
      username: String(row.username),
      role: String(row.role) as UserRole,
      xp: Number(row.xp),
      rankTier: String(row.rank_tier),
      wins: Number(row.wins),
      losses: Number(row.losses),
      draws: Number(row.draws),
      matchesPlayed: Number(row.matches_played),
      bestCombo: Number(row.best_combo),
      totalDamage: Number(row.total_damage),
      updatedAt: Number(row.updated_at),
    };
  }

  private mapMatchRow(row: Record<string, unknown>): VerifiedMatchRecord {
    let roundSummaries: RoundSummaryRecord[] = [];
    try {
      const parsed = JSON.parse(String(row.round_summaries_json));
      if (Array.isArray(parsed)) roundSummaries = parsed as RoundSummaryRecord[];
    } catch {
      roundSummaries = [];
    }

    return {
      matchId: String(row.match_id),
      playerId: String(row.player_id),
      username: String(row.username),
      timestamp: String(row.timestamp_label),
      submittedAt: Number(row.submitted_at),
      difficulty: String(row.difficulty) as Difficulty,
      winner: String(row.winner) as FighterId | 'draw',
      score: String(row.score),
      damageDealt: Number(row.damage_dealt),
      hitsLanded: Number(row.hits_landed),
      attacksAttempted: Number(row.attacks_attempted),
      maxCombo: Number(row.max_combo),
      playerAccuracyPct:
        row.player_accuracy_pct === null || row.player_accuracy_pct === undefined
          ? null
          : Number(row.player_accuracy_pct),
      mostCommonPlayerAttack: String(row.most_common_player_attack),
      adaptationLevel: Number(row.adaptation_level),
      aiDefensePct:
        row.ai_defense_pct === null || row.ai_defense_pct === undefined
          ? null
          : Number(row.ai_defense_pct),
      aiBlockSuccessPct:
        row.ai_block_success_pct === null || row.ai_block_success_pct === undefined
          ? null
          : Number(row.ai_block_success_pct),
      aiDodgeSuccessPct:
        row.ai_dodge_success_pct === null || row.ai_dodge_success_pct === undefined
          ? null
          : Number(row.ai_dodge_success_pct),
      aiCounterSuccessPct:
        row.ai_counter_success_pct === null || row.ai_counter_success_pct === undefined
          ? null
          : Number(row.ai_counter_success_pct),
      strategyChangesSummary: String(row.strategy_changes_summary),
      xpEarned: Number(row.xp_earned),
      validationPassed: Number(row.validation_passed) === 1,
      eventCount: Number(row.event_count),
      roundSummaries,
    };
  }

  public hasAdminAccount(): boolean {
    const row = this.db.prepare("SELECT user_id FROM users WHERE role = 'admin' LIMIT 1").get();
    return Boolean(row);
  }

  public getAdminAccount(): ServerUserRecord | null {
    const row = this.db
      .prepare("SELECT * FROM users WHERE role = 'admin' LIMIT 1")
      .get() as Record<string, unknown> | undefined;
    return this.mapUserRow(row) ?? null;
  }

  public setAdminAccountAtomic(record: ServerUserRecord): boolean {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const existing = this.db.prepare("SELECT user_id FROM users WHERE role = 'admin' LIMIT 1").get();
      if (existing) {
        this.db.exec('ROLLBACK;');
        return false;
      }
      this.db
        .prepare(
          'INSERT INTO users (user_id, username, normalized_username, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(
          record.userId,
          record.username,
          record.normalizedUsername,
          record.role,
          record.passwordHash,
          record.createdAt
        );
      this.db.exec('COMMIT;');
      return true;
    } catch {
      this.db.exec('ROLLBACK;');
      return false;
    }
  }

  public getUserByUsername(username: string): ServerUserRecord | undefined {
    const key = username.trim().toLowerCase();
    const row = this.db
      .prepare('SELECT * FROM users WHERE normalized_username = ?')
      .get(key) as Record<string, unknown> | undefined;
    return this.mapUserRow(row);
  }

  public getUserById(userId: string): ServerUserRecord | undefined {
    const row = this.db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId) as
      | Record<string, unknown>
      | undefined;
    return this.mapUserRow(row);
  }

  public createPlayerAccount(record: ServerUserRecord): boolean {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const existing = this.db
        .prepare('SELECT user_id FROM users WHERE normalized_username = ?')
        .get(record.normalizedUsername);
      if (existing) {
        this.db.exec('ROLLBACK;');
        return false;
      }

      const now = Date.now();
      this.db
        .prepare(
          'INSERT INTO users (user_id, username, normalized_username, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(
          record.userId,
          record.username,
          record.normalizedUsername,
          'player',
          record.passwordHash,
          record.createdAt
        );

      this.db
        .prepare(
          'INSERT INTO profiles (player_id, username, role, xp, rank_tier, wins, losses, draws, matches_played, best_combo, total_damage, updated_at) VALUES (?, ?, ?, 0, ?, 0, 0, 0, 0, 0, 0, ?)'
        )
        .run(record.userId, record.username, 'player', 'Initiate', now);

      this.db.exec('COMMIT;');
      return true;
    } catch {
      this.db.exec('ROLLBACK;');
      return false;
    }
  }

  public revokeToken(jti: string, expiresAtMs: number) {
    const now = Date.now();
    this.db.prepare('DELETE FROM revoked_tokens WHERE expires_at <= ?').run(now);
    this.db
      .prepare(
        'INSERT INTO revoked_tokens (jti, expires_at) VALUES (?, ?) ON CONFLICT(jti) DO UPDATE SET expires_at = excluded.expires_at'
      )
      .run(jti, expiresAtMs);
  }

  public isTokenRevoked(jti: string): boolean {
    const row = this.db
      .prepare('SELECT expires_at FROM revoked_tokens WHERE jti = ?')
      .get(jti) as { expires_at: number } | undefined;
    if (!row) return false;
    if (row.expires_at <= Date.now()) {
      this.db.prepare('DELETE FROM revoked_tokens WHERE jti = ?').run(jti);
      return false;
    }
    return true;
  }

  public createPendingMatch(playerId: string, difficulty: Difficulty): PendingMatchSession {
    const now = Date.now();
    this.db
      .prepare('DELETE FROM pending_matches WHERE expires_at <= ? AND consumed = 0')
      .run(now);

    const active = this.db
      .prepare(
        'SELECT match_id, issued_at FROM pending_matches WHERE player_id = ? AND consumed = 0 ORDER BY issued_at ASC'
      )
      .all(playerId) as Array<{ match_id: string; issued_at: number }>;

    if (active.length >= 3) {
      const oldestId = active[0].match_id;
      this.db.prepare('DELETE FROM match_events WHERE match_id = ?').run(oldestId);
      this.db.prepare('DELETE FROM pending_matches WHERE match_id = ?').run(oldestId);
    }

    const matchNum = this.nextCounter('match_counter');
    const matchId = `SC-${String(matchNum).padStart(4, '0')}`;
    const session: PendingMatchSession = {
      matchId,
      playerId,
      difficulty,
      issuedAt: now,
      expiresAt: now + 30 * 60 * 1000,
      consumed: false,
    };

    this.db
      .prepare(
        'INSERT INTO pending_matches (match_id, player_id, difficulty, issued_at, expires_at, consumed) VALUES (?, ?, ?, ?, ?, 0)'
      )
      .run(matchId, playerId, difficulty, session.issuedAt, session.expiresAt);

    return session;
  }

  public getPendingMatch(matchId: string): PendingMatchSession | undefined {
    const row = this.db
      .prepare('SELECT * FROM pending_matches WHERE match_id = ?')
      .get(matchId) as Record<string, unknown> | undefined;
    if (!row) return undefined;
    return {
      matchId: String(row.match_id),
      playerId: String(row.player_id),
      difficulty: String(row.difficulty) as Difficulty,
      issuedAt: Number(row.issued_at),
      expiresAt: Number(row.expires_at),
      consumed: Number(row.consumed) === 1,
    };
  }

  public consumePendingMatch(matchId: string): boolean {
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const row = this.db
        .prepare('SELECT consumed, expires_at FROM pending_matches WHERE match_id = ?')
        .get(matchId) as { consumed: number; expires_at: number } | undefined;
      if (!row || row.consumed === 1 || row.expires_at <= now) {
        this.db.exec('ROLLBACK;');
        return false;
      }
      this.db.prepare('UPDATE pending_matches SET consumed = 1 WHERE match_id = ?').run(matchId);
      this.db.exec('COMMIT;');
      return true;
    } catch {
      this.db.exec('ROLLBACK;');
      return false;
    }
  }

  public appendMatchEvents(
    matchId: string,
    playerId: string,
    tuples: CompactCombatEventTuple[]
  ): { ok: true; storedCount: number; maxSeq: number } | { ok: false; status: number; reason: string } {
    if (tuples.length === 0) {
      return { ok: false, status: 400, reason: 'Event batch cannot be empty.' };
    }
    if (tuples.length > 250) {
      return { ok: false, status: 400, reason: 'Event batch exceeds 250 events.' };
    }

    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const sess = this.db
        .prepare('SELECT player_id, consumed, expires_at FROM pending_matches WHERE match_id = ?')
        .get(matchId) as { player_id: string; consumed: number; expires_at: number } | undefined;

      if (!sess || sess.expires_at <= now) {
        this.db.exec('ROLLBACK;');
        return { ok: false, status: 400, reason: 'Match session missing or expired.' };
      }
      if (sess.player_id !== playerId) {
        this.db.exec('ROLLBACK;');
        return { ok: false, status: 403, reason: 'Match token does not belong to the signed-in player.' };
      }
      if (sess.consumed === 1) {
        this.db.exec('ROLLBACK;');
        return { ok: false, status: 409, reason: 'Match has already been finalized.' };
      }

      const agg = this.db
        .prepare('SELECT COALESCE(MAX(seq), 0) AS max_seq, COUNT(*) AS cnt FROM match_events WHERE match_id = ?')
        .get(matchId) as { max_seq: number; cnt: number };

      if (agg.cnt + tuples.length > 2400) {
        this.db.exec('ROLLBACK;');
        return { ok: false, status: 422, reason: 'Match event count exceeds maximum allowed bound (2400).' };
      }

      let prevSeq = agg.max_seq;
      const insertStmt = this.db.prepare(
        `INSERT INTO match_events (
          match_id, seq, round, type_idx, attacker_bit, attack_idx,
          ts_centi, dmg_tenths, attack_seq, combo_count, flags
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const tuple of tuples) {
        const decoded = fromCompactEventTuple(tuple, matchId);
        if (!decoded) {
          this.db.exec('ROLLBACK;');
          return { ok: false, status: 422, reason: 'Malformed or out-of-bounds combat event tuple.' };
        }
        if (tuple[0] <= prevSeq) {
          this.db.exec('ROLLBACK;');
          return {
            ok: false,
            status: 422,
            reason: `Non-monotonic or duplicate event sequence #${tuple[0]}.`,
          };
        }
        prevSeq = tuple[0];

        insertStmt.run(
          matchId,
          tuple[0],
          tuple[1],
          tuple[2],
          tuple[3],
          tuple[4],
          tuple[5],
          tuple[6],
          tuple[7],
          tuple[8],
          tuple[9]
        );
      }

      this.db.exec('COMMIT;');
      return { ok: true, storedCount: agg.cnt + tuples.length, maxSeq: prevSeq };
    } catch {
      this.db.exec('ROLLBACK;');
      return { ok: false, status: 500, reason: 'Failed to store combat event batch.' };
    }
  }

  public getStoredMatchEvents(matchId: string): CombatEvent[] {
    const rows = this.db
      .prepare(
        `SELECT seq, round, type_idx, attacker_bit, attack_idx, ts_centi, dmg_tenths, attack_seq, combo_count, flags
         FROM match_events WHERE match_id = ? ORDER BY seq ASC`
      )
      .all(matchId) as Array<Record<string, unknown>>;

    const out: CombatEvent[] = [];
    for (const r of rows) {
      const tuple: CompactCombatEventTuple = [
        Number(r.seq),
        Number(r.round),
        Number(r.type_idx),
        Number(r.attacker_bit),
        Number(r.attack_idx),
        Number(r.ts_centi),
        Number(r.dmg_tenths),
        Number(r.attack_seq),
        Number(r.combo_count),
        Number(r.flags),
      ];
      const evt = fromCompactEventTuple(tuple, matchId);
      if (evt) out.push(evt);
    }
    return out;
  }

  public getPaginatedMatchEvents(
    matchId: string,
    page = 1,
    limit = 50
  ): { events: CombatEvent[]; page: number; limit: number; total: number; hasMore: boolean } {
    const safePage = Math.max(1, Math.floor(page));
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
    const offset = (safePage - 1) * safeLimit;

    const totalRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM match_events WHERE match_id = ?')
      .get(matchId) as { cnt: number };
    const total = Number(totalRow?.cnt ?? 0);

    const rows = this.db
      .prepare(
        `SELECT seq, round, type_idx, attacker_bit, attack_idx, ts_centi, dmg_tenths, attack_seq, combo_count, flags
         FROM match_events WHERE match_id = ? ORDER BY seq ASC LIMIT ? OFFSET ?`
      )
      .all(matchId, safeLimit, offset) as Array<Record<string, unknown>>;

    const events: CombatEvent[] = [];
    for (const r of rows) {
      const tuple: CompactCombatEventTuple = [
        Number(r.seq),
        Number(r.round),
        Number(r.type_idx),
        Number(r.attacker_bit),
        Number(r.attack_idx),
        Number(r.ts_centi),
        Number(r.dmg_tenths),
        Number(r.attack_seq),
        Number(r.combo_count),
        Number(r.flags),
      ];
      const evt = fromCompactEventTuple(tuple, matchId);
      if (evt) events.push(evt);
    }

    return {
      events,
      page: safePage,
      limit: safeLimit,
      total,
      hasMore: offset + events.length < total,
    };
  }

  public getMatchSummaryById(matchId: string): VerifiedMatchRecord | undefined {
    const row = this.db.prepare('SELECT * FROM matches WHERE match_id = ?').get(matchId) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapMatchRow(row) : undefined;
  }

  public getProfile(playerId: string): VerifiedPlayerProfile | undefined {
    const row = this.db.prepare('SELECT * FROM profiles WHERE player_id = ?').get(playerId) as
      | Record<string, unknown>
      | undefined;
    return this.mapProfileRow(row);
  }

  public getPlayerMatches(
    playerId: string,
    page = 1,
    limit = 15
  ): { matches: VerifiedMatchRecord[]; page: number; limit: number; total: number; hasMore: boolean } {
    const safePage = Math.max(1, Math.floor(page));
    const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
    const offset = (safePage - 1) * safeLimit;

    const totalRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM matches WHERE player_id = ?')
      .get(playerId) as { cnt: number };
    const total = Number(totalRow?.cnt ?? 0);

    const rows = this.db
      .prepare(
        'SELECT * FROM matches WHERE player_id = ? ORDER BY submitted_at DESC LIMIT ? OFFSET ?'
      )
      .all(playerId, safeLimit, offset) as Array<Record<string, unknown>>;

    const matches = rows.map((r) => this.mapMatchRow(r));
    return {
      matches,
      page: safePage,
      limit: safeLimit,
      total,
      hasMore: offset + matches.length < total,
    };
  }

  public recordVerifiedMatch(record: VerifiedMatchRecord): VerifiedPlayerProfile | undefined {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const profile = this.getProfile(record.playerId);
      if (!profile) {
        this.db.exec('ROLLBACK;');
        return undefined;
      }

      const nextXp = profile.xp + record.xpEarned;
      const nextRank = computeRankTier(nextXp);
      const nextWins = profile.wins + (record.winner === 'hero' ? 1 : 0);
      const nextLosses = profile.losses + (record.winner === 'rival' ? 1 : 0);
      const nextDraws = profile.draws + (record.winner === 'draw' ? 1 : 0);
      const nextMatches = profile.matchesPlayed + 1;
      const nextBestCombo = Math.max(profile.bestCombo, record.maxCombo);
      const nextTotalDamage = Number((profile.totalDamage + record.damageDealt).toFixed(1));
      const now = Date.now();

      this.db
        .prepare(
          `UPDATE profiles
           SET xp = ?, rank_tier = ?, wins = ?, losses = ?, draws = ?, matches_played = ?,
               best_combo = ?, total_damage = ?, updated_at = ?
           WHERE player_id = ?`
        )
        .run(
          nextXp,
          nextRank,
          nextWins,
          nextLosses,
          nextDraws,
          nextMatches,
          nextBestCombo,
          nextTotalDamage,
          now,
          record.playerId
        );

      this.db
        .prepare(
          `INSERT INTO matches (
            match_id, player_id, username, timestamp_label, submitted_at, difficulty,
            winner, score, damage_dealt, hits_landed, attacks_attempted, max_combo,
            player_accuracy_pct, most_common_player_attack, adaptation_level,
            ai_defense_pct, ai_block_success_pct, ai_dodge_success_pct, ai_counter_success_pct,
            strategy_changes_summary, xp_earned, validation_passed, event_count, round_summaries_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          record.matchId,
          record.playerId,
          record.username,
          record.timestamp,
          record.submittedAt,
          record.difficulty,
          record.winner,
          record.score,
          record.damageDealt,
          record.hitsLanded,
          record.attacksAttempted,
          record.maxCombo,
          record.playerAccuracyPct,
          record.mostCommonPlayerAttack,
          record.adaptationLevel,
          record.aiDefensePct,
          record.aiBlockSuccessPct,
          record.aiDodgeSuccessPct,
          record.aiCounterSuccessPct,
          record.strategyChangesSummary,
          record.xpEarned,
          record.validationPassed ? 1 : 0,
          record.eventCount,
          JSON.stringify(record.roundSummaries)
        );

      this.incrementMetric('match_submissions_verified');
      this.db.exec('COMMIT;');

      return this.getProfile(record.playerId);
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  public getLeaderboard(limit = 20): LeaderboardEntry[] {
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT username, rank_tier, xp, wins, losses, draws, best_combo
         FROM profiles
         WHERE role = 'player'
         ORDER BY xp DESC, wins DESC, best_combo DESC
         LIMIT ?`
      )
      .all(safeLimit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      username: String(r.username),
      rankTier: String(r.rank_tier),
      xp: Number(r.xp),
      wins: Number(r.wins),
      losses: Number(r.losses),
      draws: Number(r.draws),
      bestCombo: Number(r.best_combo),
    }));
  }

  public listPlayerSummariesForAdmin(): VerifiedPlayerProfile[] {
    const rows = this.db
      .prepare("SELECT * FROM profiles WHERE role = 'player' ORDER BY updated_at DESC")
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapProfileRow(r)!).filter(Boolean);
  }

  public resetPlayerRecordsByAdmin(playerId: string): boolean {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const existing = this.db
        .prepare('SELECT player_id FROM profiles WHERE player_id = ?')
        .get(playerId);
      if (!existing) {
        this.db.exec('ROLLBACK;');
        return false;
      }

      this.db
        .prepare(
          `UPDATE profiles
           SET xp = 0, rank_tier = 'Initiate', wins = 0, losses = 0, draws = 0,
               matches_played = 0, best_combo = 0, total_damage = 0, updated_at = ?
           WHERE player_id = ?`
        )
        .run(Date.now(), playerId);

      this.db
        .prepare('DELETE FROM match_events WHERE match_id IN (SELECT match_id FROM matches WHERE player_id = ?)')
        .run(playerId);
      this.db.prepare('DELETE FROM matches WHERE player_id = ?').run(playerId);

      this.db.exec('COMMIT;');
      return true;
    } catch {
      this.db.exec('ROLLBACK;');
      return false;
    }
  }

  public incrementApiRequest() {
    const total = this.incrementMetric('total_api_requests');
    if (total >= 500 && this.getMetricValue('usage_alert_triggered') === 0) {
      this.incrementMetric('usage_alert_triggered');
      this.addAlert(
        'warning',
        'usage_threshold',
        'High API request volume reached (>=500 requests).',
        'system'
      );
    }
  }

  public recordAuthSuccess() {
    this.incrementMetric('auth_success_count');
  }

  public recordAuthFailure(actor: string, detail: string) {
    this.incrementMetric('auth_failure_count');
    this.addAlert('warning', 'auth_failure', detail, actor);
  }

  public recordRateLimitHit(actor: string, pathLabel: string) {
    this.incrementMetric('rate_limit_hits');
    this.addAlert('warning', 'rate_limit', `Rate limit enforced on ${pathLabel}`, actor);
  }

  public recordMatchTamper(actor: string, reason: string) {
    this.incrementMetric('match_tamper_rejected');
    this.addAlert('critical', 'match_integrity', reason, actor);
  }

  public recordAdminAccess(actor: string, action: string, denied = false) {
    if (!denied) {
      this.incrementMetric('admin_calls');
    } else {
      this.addAlert(
        'critical',
        'admin_access',
        `Unauthorized admin access blocked: ${action}`,
        actor
      );
    }
  }

  public recordAdminAuditLog(entry: {
    adminId: string;
    adminUsername: string;
    action: string;
    target: string;
    detail: string;
  }) {
    const seq = this.nextCounter('audit_seq');
    const id = `AUD-${seq}`;
    this.db
      .prepare(
        `INSERT INTO admin_audit_logs (id, seq, timestamp, admin_id, admin_username, action, target, detail)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        seq,
        Date.now(),
        entry.adminId.slice(0, 32),
        entry.adminUsername.slice(0, 32),
        entry.action.slice(0, 64),
        entry.target.slice(0, 64),
        entry.detail.slice(0, 200)
      );

    this.db
      .prepare('DELETE FROM admin_audit_logs WHERE seq <= ?')
      .run(seq - 200);
  }

  public getAdminAuditLogs(page = 1, limit = 25): {
    logs: AdminAuditLogEntry[];
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  } {
    const safePage = Math.max(1, Math.floor(page));
    const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
    const offset = (safePage - 1) * safeLimit;

    const totalRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM admin_audit_logs').get() as {
      cnt: number;
    };
    const total = Number(totalRow?.cnt ?? 0);

    const rows = this.db
      .prepare('SELECT * FROM admin_audit_logs ORDER BY seq DESC LIMIT ? OFFSET ?')
      .all(safeLimit, offset) as Array<Record<string, unknown>>;

    const logs: AdminAuditLogEntry[] = rows.map((r) => ({
      id: String(r.id),
      timestamp: Number(r.timestamp),
      adminId: String(r.admin_id),
      adminUsername: String(r.admin_username),
      action: String(r.action),
      target: String(r.target),
      detail: String(r.detail),
    }));

    return {
      logs,
      page: safePage,
      limit: safeLimit,
      total,
      hasMore: offset + logs.length < total,
    };
  }

  public addAlert(
    severity: SecurityAlert['severity'],
    category: SecurityAlert['category'],
    message: string,
    actor: string
  ) {
    const seq = this.nextCounter('alert_seq');
    const id = `ALT-${seq}`;
    this.db
      .prepare(
        'INSERT INTO security_alerts (id, seq, timestamp, severity, category, message, actor) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(id, seq, Date.now(), severity, category, message.slice(0, 180), actor.slice(0, 48));

    this.db.prepare('DELETE FROM security_alerts WHERE seq <= ?').run(seq - 100);
  }

  public clearAlerts() {
    this.db.exec('DELETE FROM security_alerts;');
  }

  public getAlerts(): SecurityAlert[] {
    const rows = this.db
      .prepare('SELECT * FROM security_alerts ORDER BY seq DESC LIMIT 50')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      timestamp: Number(r.timestamp),
      severity: String(r.severity) as SecurityAlert['severity'],
      category: String(r.category) as SecurityAlert['category'],
      message: String(r.message),
      actor: String(r.actor),
    }));
  }

  public getMetrics(): UsageMetrics {
    return {
      totalApiRequests: this.getMetricValue('total_api_requests'),
      authSuccessCount: this.getMetricValue('auth_success_count'),
      authFailureCount: this.getMetricValue('auth_failure_count'),
      rateLimitHits: this.getMetricValue('rate_limit_hits'),
      matchSubmissionsVerified: this.getMetricValue('match_submissions_verified'),
      matchTamperRejected: this.getMetricValue('match_tamper_rejected'),
      adminCalls: this.getMetricValue('admin_calls'),
      usageAlertTriggered: this.getMetricValue('usage_alert_triggered') > 0,
    };
  }

  public setAiConfigOverride(difficulty: Difficulty, override: DifficultyOverride) {
    this.db
      .prepare(
        `INSERT INTO ai_config_overrides (difficulty, config_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(difficulty) DO UPDATE SET config_json = excluded.config_json, updated_at = excluded.updated_at`
      )
      .run(difficulty, JSON.stringify(override), Date.now());
  }

  public getAiConfigOverrides(): AIConfigOverrides {
    const rows = this.db.prepare('SELECT difficulty, config_json FROM ai_config_overrides').all() as Array<{
      difficulty: string;
      config_json: string;
    }>;
    const out: AIConfigOverrides = {};
    for (const r of rows) {
      try {
        out[r.difficulty as Difficulty] = JSON.parse(r.config_json) as DifficultyOverride;
      } catch {
        // ignore invalid json
      }
    }
    return out;
  }
}

export const securityStore = new ServerSecurityStore();
