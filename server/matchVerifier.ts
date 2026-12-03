import type {
  AttackKind,
  CombatEvent,
  CombatEventType,
  Difficulty,
  FighterId,
  RoundSummaryRecord,
} from '../src/game/types.ts';
import { computeBoundedPct, CORE_ATTACK_TYPES, MOVE_DATA } from '../src/game/types.ts';
import { signHmacPayload, verifyHmacPayload } from './auth.ts';
import type { VerifiedMatchRecord } from './securityTypes.ts';

const VALID_DIFFICULTIES = new Set<Difficulty>(['easy', 'medium', 'hard', 'expert']);
const VALID_FIGHTERS = new Set<FighterId>(['hero', 'rival']);
const VALID_EVENT_TYPES = new Set<CombatEventType>([
  'ATTACK_STARTED',
  'ATTACK_HIT',
  'ATTACK_MISSED',
  'BLOCK_SUCCESS',
  'BLOCK_FAILED',
  'DODGE_SUCCESS',
  'DODGE_FAILED',
  'COUNTER_SUCCESS',
  'THROW_SUCCESS',
  'SPECIAL_HIT',
  'FINISHER_HIT',
  'DAMAGE_APPLIED',
  'ROUND_COMPLETED',
]);
const HIT_TYPES = new Set<CombatEventType>([
  'ATTACK_HIT',
  'COUNTER_SUCCESS',
  'THROW_SUCCESS',
  'SPECIAL_HIT',
  'FINISHER_HIT',
]);

interface MatchTokenPayload {
  matchId: string;
  playerId: string;
  difficulty: Difficulty;
  issuedAt: number;
  exp: number;
}

export function signMatchToken(payload: MatchTokenPayload): string {
  return signHmacPayload(payload);
}

export function verifyMatchToken(token: string): MatchTokenPayload | null {
  const parsed = verifyHmacPayload<MatchTokenPayload>(token);
  if (!parsed) return null;
  if (
    typeof parsed.matchId !== 'string' ||
    typeof parsed.playerId !== 'string' ||
    !VALID_DIFFICULTIES.has(parsed.difficulty) ||
    typeof parsed.exp !== 'number' ||
    parsed.exp <= Date.now()
  ) {
    return null;
  }
  return parsed;
}

export interface MatchVerificationResult {
  ok: true;
  record: VerifiedMatchRecord;
}

export interface MatchVerificationFailure {
  ok: false;
  reason: string;
}

/**
 * Recomputes match outcomes, stats, damage, combos, and winner exclusively from
 * the submitted CombatEvent[] stream, rejecting tampered damage, impossible hits,
 * duplicate event IDs, or forged winners.
 */
export function verifyAndComputeMatchRecord(input: {
  matchId: string;
  playerId: string;
  username: string;
  difficulty: Difficulty;
  events: unknown;
  adaptationLevel: unknown;
  aiDefensePct: unknown;
  aiBlockSuccessPct: unknown;
  aiDodgeSuccessPct: unknown;
  aiCounterSuccessPct: unknown;
  strategyChangesSummary: unknown;
}): MatchVerificationResult | MatchVerificationFailure {
  if (!Array.isArray(input.events) || input.events.length === 0 || input.events.length > 2400) {
    return { ok: false, reason: 'Match event log missing or exceeds bounds (1..2400).' };
  }

  const seenEventIds = new Set<string>();
  const pendingAttacks = new Map<string, { attackerId: FighterId; attackType: AttackKind; round: number }>();
  const resolvedAttackIds = new Set<string>();
  const damageAppliedAttackIds = new Set<string>();
  const heroHitTimestamps: number[] = [];
  const roundDamageTaken = new Map<number, { hero: number; rival: number; maxTs: number; minTs: number }>();
  const roundStats = new Map<
    number,
    { heroAttempts: number; heroHits: number; heroDamage: number; heroMaxCombo: number; rivalAttempts: number; rivalHits: number; rivalDamage: number }
  >();
  const roundWinnersFromEvents = new Map<number, FighterId | 'draw'>();

  let prevTs = -1;
  let heroAttempts = 0;
  let heroHits = 0;
  let heroDamage = 0;
  let heroMaxCombo = 0;
  const heroMoveCounts = new Map<AttackKind, number>();
  for (const k of CORE_ATTACK_TYPES) heroMoveCounts.set(k, 0);

  for (let i = 0; i < input.events.length; i++) {
    const raw = input.events[i] as Partial<CombatEvent> | null;
    if (!raw || typeof raw !== 'object') {
      return { ok: false, reason: `Malformed combat event at index ${i}.` };
    }
    if (typeof raw.eventId !== 'string' || raw.eventId.length < 4 || raw.eventId.length > 64) {
      return { ok: false, reason: `Invalid eventId at index ${i}.` };
    }
    if (seenEventIds.has(raw.eventId)) {
      return { ok: false, reason: `Duplicate eventId detected (${raw.eventId}).` };
    }
    seenEventIds.add(raw.eventId);

    if (
      typeof raw.round !== 'number' ||
      !Number.isInteger(raw.round) ||
      raw.round < 1 ||
      raw.round > 3
    ) {
      return { ok: false, reason: `Invalid round number at index ${i}.` };
    }
    if (!VALID_FIGHTERS.has(raw.attackerId as FighterId) || !VALID_FIGHTERS.has(raw.defenderId as FighterId)) {
      return { ok: false, reason: `Invalid fighter ID at index ${i}.` };
    }
    if (!VALID_EVENT_TYPES.has(raw.type as CombatEventType)) {
      return { ok: false, reason: `Invalid event type at index ${i}.` };
    }
    if (
      typeof raw.timestamp !== 'number' ||
      !Number.isFinite(raw.timestamp) ||
      raw.timestamp < 0 ||
      raw.timestamp > 600 ||
      raw.timestamp < prevTs - 0.05
    ) {
      return { ok: false, reason: `Invalid or non-monotonic timestamp at index ${i}.` };
    }
    prevTs = Math.max(prevTs, raw.timestamp);

    if (
      raw.attackType !== 'none' &&
      (typeof raw.attackType !== 'string' || !(raw.attackType in MOVE_DATA))
    ) {
      return { ok: false, reason: `Unknown attack type at index ${i}.` };
    }
    if (typeof raw.damage !== 'number' || !Number.isFinite(raw.damage) || raw.damage < 0 || raw.damage > 100) {
      return { ok: false, reason: `Out-of-bounds damage value at index ${i}.` };
    }

    const r = raw.round;
    if (!roundDamageTaken.has(r)) {
      roundDamageTaken.set(r, { hero: 0, rival: 0, maxTs: raw.timestamp, minTs: raw.timestamp });
    }
    const rdt = roundDamageTaken.get(r)!;
    rdt.maxTs = Math.max(rdt.maxTs, raw.timestamp);
    rdt.minTs = Math.min(rdt.minTs, raw.timestamp);

    if (!roundStats.has(r)) {
      roundStats.set(r, {
        heroAttempts: 0,
        heroHits: 0,
        heroDamage: 0,
        heroMaxCombo: 0,
        rivalAttempts: 0,
        rivalHits: 0,
        rivalDamage: 0,
      });
    }
    const rs = roundStats.get(r)!;

    if (raw.type === 'ATTACK_STARTED') {
      if (raw.attackType === 'none') {
        return { ok: false, reason: 'ATTACK_STARTED cannot have attackType=none.' };
      }
      const atk = raw.attackType as AttackKind;
      pendingAttacks.set(raw.eventId, {
        attackerId: raw.attackerId as FighterId,
        attackType: atk,
        round: r,
      });
      if (raw.attackerId === 'hero') {
        heroAttempts += 1;
        rs.heroAttempts += 1;
        heroMoveCounts.set(atk, (heroMoveCounts.get(atk) ?? 0) + 1);
      } else {
        rs.rivalAttempts += 1;
      }
    } else if (HIT_TYPES.has(raw.type as CombatEventType)) {
      if (raw.attackType === 'none') {
        return { ok: false, reason: 'Hit event missing attackType.' };
      }
      if (!raw.attackEventId || !pendingAttacks.has(raw.attackEventId)) {
        return { ok: false, reason: `Hit event ${raw.eventId} has no matching ATTACK_STARTED.` };
      }
      if (resolvedAttackIds.has(raw.attackEventId)) {
        return { ok: false, reason: `Attack ${raw.attackEventId} resolved multiple times.` };
      }
      resolvedAttackIds.add(raw.attackEventId);

      const frame = MOVE_DATA[raw.attackType as AttackKind];
      const maxAllowed = Math.ceil(frame.damage * 1.35);
      if (raw.damage > maxAllowed) {
        return {
          ok: false,
          reason: `Tampered hit damage ${raw.damage} exceeds max ${maxAllowed} for ${frame.label}.`,
        };
      }

      const comboVal = typeof raw.comboCount === 'number' ? Math.max(1, Math.floor(raw.comboCount)) : 1;
      if (raw.attackerId === 'hero') {
        heroHits += 1;
        heroMaxCombo = Math.max(heroMaxCombo, comboVal);
        rs.heroHits += 1;
        rs.heroMaxCombo = Math.max(rs.heroMaxCombo, comboVal);
        heroHitTimestamps.push(raw.timestamp);
        // Suspicious-score / inhuman hit-rate detection (>8 clean hits inside 1.0s window)
        let recentCount = 0;
        for (let k = heroHitTimestamps.length - 1; k >= 0; k--) {
          if (raw.timestamp - heroHitTimestamps[k] <= 1.0) recentCount++;
          else break;
        }
        if (recentCount > 8) {
          return {
            ok: false,
            reason: `Suspicious hit cadence detected (${recentCount} hits within 1.0s).`,
          };
        }
      } else {
        rs.rivalHits += 1;
      }
    } else if (raw.type === 'DAMAGE_APPLIED') {
      if (raw.attackType === 'none') {
        return { ok: false, reason: 'DAMAGE_APPLIED missing attackType.' };
      }
      if (!raw.attackEventId || !pendingAttacks.has(raw.attackEventId)) {
        return { ok: false, reason: `DAMAGE_APPLIED ${raw.eventId} lacks a valid ATTACK_STARTED reference.` };
      }
      if (damageAppliedAttackIds.has(raw.attackEventId)) {
        return { ok: false, reason: `Duplicate DAMAGE_APPLIED for attack ${raw.attackEventId}.` };
      }
      damageAppliedAttackIds.add(raw.attackEventId);
      const frame = MOVE_DATA[raw.attackType as AttackKind];
      const maxAllowed = Math.ceil(frame.damage * 1.35);
      if (raw.damage > maxAllowed) {
        return {
          ok: false,
          reason: `Tampered DAMAGE_APPLIED ${raw.damage} exceeds max ${maxAllowed}.`,
        };
      }
      if (raw.attackerId === 'hero') {
        heroDamage += raw.damage;
        rs.heroDamage += raw.damage;
        rdt.rival += raw.damage;
      } else {
        rs.rivalDamage += raw.damage;
        rdt.hero += raw.damage;
      }
    } else if (raw.type === 'ROUND_COMPLETED') {
      if (raw.roundWinner !== 'hero' && raw.roundWinner !== 'rival' && raw.roundWinner !== 'draw') {
        return { ok: false, reason: 'ROUND_COMPLETED missing valid roundWinner.' };
      }
      roundWinnersFromEvents.set(r, raw.roundWinner);
    }
  }

  if (roundWinnersFromEvents.size < 2) {
    return { ok: false, reason: 'Match requires at least 2 completed rounds.' };
  }

  let heroRoundsWon = 0;
  let rivalRoundsWon = 0;
  const roundSummaries: RoundSummaryRecord[] = [];

  for (const r of Array.from(roundWinnersFromEvents.keys()).sort((a, b) => a - b)) {
    const rdt = roundDamageTaken.get(r) ?? { hero: 0, rival: 0, maxTs: 0, minTs: 0 };
    const rs = roundStats.get(r)!;
    const claimed = roundWinnersFromEvents.get(r)!;

    // Authoritative winner derivation from server-verified round damage
    let verifiedWinner: FighterId | 'draw';
    if (rdt.rival >= 100 && rdt.hero < 100) {
      verifiedWinner = 'hero';
    } else if (rdt.hero >= 100 && rdt.rival < 100) {
      verifiedWinner = 'rival';
    } else {
      // Time-over requires round duration >= 95s
      if (rdt.maxTs - rdt.minTs < 95) {
        return {
          ok: false,
          reason: `Round ${r} ended without KO (dmg dealt: rival ${rdt.rival}, hero ${rdt.hero}) or full timer.`,
        };
      }
      verifiedWinner = rdt.rival > rdt.hero ? 'hero' : rdt.hero > rdt.rival ? 'rival' : 'draw';
    }

    if (verifiedWinner !== claimed) {
      return {
        ok: false,
        reason: `Round ${r} claimed winner '${claimed}' contradicts verified damage outcome '${verifiedWinner}'.`,
      };
    }

    if (verifiedWinner === 'hero') heroRoundsWon += 1;
    else if (verifiedWinner === 'rival') rivalRoundsWon += 1;

    roundSummaries.push({
      round: r,
      winner: verifiedWinner,
      heroAttempts: rs.heroAttempts,
      heroHits: rs.heroHits,
      heroDamage: Number(rs.heroDamage.toFixed(1)),
      heroMaxCombo: rs.heroMaxCombo,
      rivalAttempts: rs.rivalAttempts,
      rivalHits: rs.rivalHits,
      rivalDamage: Number(rs.rivalDamage.toFixed(1)),
    });
  }

  if (heroRoundsWon < 2 && rivalRoundsWon < 2 && roundSummaries.length < 3) {
    return { ok: false, reason: 'Incomplete match cannot be recorded as finished.' };
  }

  const finalWinner: FighterId | 'draw' =
    heroRoundsWon > rivalRoundsWon
      ? 'hero'
      : rivalRoundsWon > heroRoundsWon
      ? 'rival'
      : 'draw';

  // Most common player attack derived strictly from verified ATTACK_STARTED events
  let topKind: AttackKind | null = null;
  let topCount = 0;
  for (const [k, cnt] of heroMoveCounts.entries()) {
    if (cnt > topCount) {
      topCount = cnt;
      topKind = k;
    }
  }
  const mostCommonPlayerAttack =
    heroAttempts > 0 && topKind && topCount > 0
      ? `${MOVE_DATA[topKind].label} (${Math.min(100, Math.round((topCount / heroAttempts) * 100))}%)`
      : 'None';

  const clampOptPct = (v: unknown): number | null => {
    if (v === null || v === undefined) return null;
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    return Math.min(100, Math.max(0, Math.round(v)));
  };

  const adapt =
    heroAttempts > 0 &&
    typeof input.adaptationLevel === 'number' &&
    Number.isFinite(input.adaptationLevel)
      ? Math.min(100, Math.max(0, Math.round(input.adaptationLevel)))
      : 0;

  const diffMult =
    input.difficulty === 'expert'
      ? 1.5
      : input.difficulty === 'hard'
      ? 1.25
      : input.difficulty === 'medium'
      ? 1.0
      : 0.75;
  const baseXp = finalWinner === 'hero' ? 120 : finalWinner === 'draw' ? 60 : 35;
  const comboBonus = Math.min(40, heroMaxCombo * 5);
  const xpEarned = Math.round((baseXp + comboBonus) * diffMult);

  const safeStrategySummary =
    typeof input.strategyChangesSummary === 'string'
      ? input.strategyChangesSummary.replace(/[<>]/g, '').slice(0, 140)
      : 'Adaptive response';

  return {
    ok: true,
    record: {
      matchId: input.matchId,
      playerId: input.playerId,
      username: input.username,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      submittedAt: Date.now(),
      difficulty: input.difficulty,
      winner: finalWinner,
      score: `${heroRoundsWon} - ${rivalRoundsWon}`,
      damageDealt: Number(heroDamage.toFixed(1)),
      hitsLanded: heroHits,
      attacksAttempted: heroAttempts,
      maxCombo: heroMaxCombo,
      playerAccuracyPct: computeBoundedPct(heroHits, heroAttempts),
      mostCommonPlayerAttack,
      adaptationLevel: adapt,
      aiDefensePct: clampOptPct(input.aiDefensePct),
      aiBlockSuccessPct: clampOptPct(input.aiBlockSuccessPct),
      aiDodgeSuccessPct: clampOptPct(input.aiDodgeSuccessPct),
      aiCounterSuccessPct: clampOptPct(input.aiCounterSuccessPct),
      strategyChangesSummary: safeStrategySummary,
      xpEarned,
      validationPassed: true,
      eventCount: input.events.length,
      roundSummaries,
    },
  };
}
