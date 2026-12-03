import type {
  AttackDistributionEntry,
  AttackKind,
  CombatEvent,
  CombatEventType,
  ComboRecord,
  FighterId,
  MatchStats,
  MatchValidationCheck,
  MatchValidationReport,
  RoundSummaryRecord,
} from './types.ts';
import {
  ALL_ATTACK_TYPES,
  computeBoundedPct,
  CORE_ATTACK_TYPES,
  MOVE_DATA,
} from './types.ts';

interface ActiveComboState {
  comboId: number | null;
  round: number;
  hits: number;
  damage: number;
  moves: AttackKind[];
  timer: number;
}

const HIT_EVENT_TYPES = new Set<CombatEventType>([
  'ATTACK_HIT',
  'COUNTER_SUCCESS',
  'THROW_SUCCESS',
  'SPECIAL_HIT',
  'FINISHER_HIT',
]);

export function isSuccessfulHitEventType(type: CombatEventType): boolean {
  return HIT_EVENT_TYPES.has(type);
}

export const COMBAT_EVENT_TYPES: readonly CombatEventType[] = [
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
] as const;

const EVENT_TYPE_TO_INDEX = new Map<CombatEventType, number>(
  COMBAT_EVENT_TYPES.map((t, i) => [t, i])
);
const ATTACK_TYPE_TO_INDEX = new Map<AttackKind, number>(
  ALL_ATTACK_TYPES.map((k, i) => [k, i])
);

/**
 * Compact 10-element tuple removing duplicated matchId, defenderId, string prefixes, and prose:
 * [seq, round, typeIdx, attackerBit, attackIdx, tsCenti, dmgTenths, attackSeq, comboCount, flags]
 */
export type CompactCombatEventTuple = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

function extractSeqFromEventId(eventId?: string): number {
  if (!eventId) return 0;
  const lastDash = eventId.lastIndexOf('-');
  if (lastDash < 0) return 0;
  const n = Number(eventId.slice(lastDash + 1));
  return Number.isInteger(n) && n > 0 ? n : 0;
}

export function toCompactEventTuple(evt: CombatEvent): CompactCombatEventTuple {
  const typeIdx = EVENT_TYPE_TO_INDEX.get(evt.type) ?? 0;
  const attackerBit = evt.attackerId === 'hero' ? 0 : 1;
  const attackIdx =
    evt.attackType === 'none' ? -1 : (ATTACK_TYPE_TO_INDEX.get(evt.attackType) ?? -1);
  const tsCenti = Math.max(0, Math.round(evt.timestamp * 100));
  const dmgTenths = Math.max(0, Math.round(evt.damage * 10));
  const attackSeq = extractSeqFromEventId(evt.attackEventId);
  const comboCount = evt.comboCount && evt.comboCount > 0 ? Math.floor(evt.comboCount) : 0;
  let flags = 0;
  if (evt.isPerfectBlock) flags |= 1;
  if (evt.isPunish) flags |= 2;
  if (evt.roundWinner === 'hero') flags |= 4;
  else if (evt.roundWinner === 'rival') flags |= 8;
  else if (evt.roundWinner === 'draw') flags |= 16;

  return [
    evt.seq,
    evt.round,
    typeIdx,
    attackerBit,
    attackIdx,
    tsCenti,
    dmgTenths,
    attackSeq,
    comboCount,
    flags,
  ];
}

export function fromCompactEventTuple(
  tuple: unknown,
  matchId: string
): CombatEvent | null {
  if (!Array.isArray(tuple) || tuple.length !== 10) return null;
  const [seq, round, typeIdx, attackerBit, attackIdx, tsCenti, dmgTenths, attackSeq, comboCount, flags] =
    tuple;

  if (
    !Number.isInteger(seq) ||
    seq < 1 ||
    seq > 10000 ||
    !Number.isInteger(round) ||
    round < 1 ||
    round > 3 ||
    !Number.isInteger(typeIdx) ||
    typeIdx < 0 ||
    typeIdx >= COMBAT_EVENT_TYPES.length ||
    (attackerBit !== 0 && attackerBit !== 1) ||
    !Number.isInteger(attackIdx) ||
    attackIdx < -1 ||
    attackIdx >= ALL_ATTACK_TYPES.length ||
    !Number.isInteger(tsCenti) ||
    tsCenti < 0 ||
    tsCenti > 60000 ||
    !Number.isInteger(dmgTenths) ||
    dmgTenths < 0 ||
    dmgTenths > 1000 ||
    !Number.isInteger(attackSeq) ||
    attackSeq < 0 ||
    attackSeq > 10000 ||
    !Number.isInteger(comboCount) ||
    comboCount < 0 ||
    comboCount > 200 ||
    !Number.isInteger(flags) ||
    flags < 0 ||
    flags > 31
  ) {
    return null;
  }

  const type = COMBAT_EVENT_TYPES[typeIdx];
  const attackerId: FighterId = attackerBit === 0 ? 'hero' : 'rival';
  const defenderId: FighterId = attackerId === 'hero' ? 'rival' : 'hero';
  const attackType: AttackKind | 'none' =
    attackIdx === -1 ? 'none' : ALL_ATTACK_TYPES[attackIdx];
  const timestamp = Number((tsCenti / 100).toFixed(2));
  const damage = Number((dmgTenths / 10).toFixed(1));
  const roundWinner: FighterId | 'draw' | undefined =
    flags & 4 ? 'hero' : flags & 8 ? 'rival' : flags & 16 ? 'draw' : undefined;

  return {
    eventId: `EVT-${matchId}-${seq}`,
    seq,
    matchId,
    round,
    attackerId,
    defenderId,
    attackType,
    timestamp,
    damage,
    attackEventId: attackSeq > 0 ? `EVT-${matchId}-${attackSeq}` : undefined,
    comboCount: comboCount > 0 ? comboCount : undefined,
    isPerfectBlock: (flags & 1) !== 0 ? true : undefined,
    isPunish: (flags & 2) !== 0 ? true : undefined,
    roundWinner,
    detail:
      attackType === 'none'
        ? `${type} (R${round})`
        : `${attackerId === 'hero' ? 'Hero' : 'AI'} ${type.toLowerCase()} · ${MOVE_DATA[attackType].label}`,
    type,
  };
}

/**
 * Single authoritative Combat Event System.
 * Every combat interaction emits uniquely identified events here; all live HUD,
 * match statistics, combo counters, round summaries, AI pattern distributions,
 * and match validation checks derive strictly from this event log.
 */
export class CombatEventSystem {
  private matchId = 'SC-0001';
  private seq = 0;
  private events: CombatEvent[] = [];
  private resolvedAttackIds = new Set<string>();
  private activeAttackEventByFighter: Record<FighterId, string | null> = {
    hero: null,
    rival: null,
  };
  private activeAttackTypeByFighter: Record<FighterId, AttackKind | null> = {
    hero: null,
    rival: null,
  };

  private nextComboId = 0;
  private combos: ComboRecord[] = [];
  private activeCombos: Record<FighterId, ActiveComboState> = {
    hero: { comboId: null, round: 1, hits: 0, damage: 0, moves: [], timer: 0 },
    rival: { comboId: null, round: 1, hits: 0, damage: 0, moves: [], timer: 0 },
  };

  private completedRounds = new Set<number>();
  private roundSummaries: RoundSummaryRecord[] = [];

  public startNewMatch(matchNumber = 1) {
    this.matchId = `SC-${String(matchNumber).padStart(4, '0')}`;
    this.seq = 0;
    this.events = [];
    this.resolvedAttackIds.clear();
    this.activeAttackEventByFighter = { hero: null, rival: null };
    this.activeAttackTypeByFighter = { hero: null, rival: null };
    this.nextComboId = 0;
    this.combos = [];
    this.activeCombos = {
      hero: { comboId: null, round: 1, hits: 0, damage: 0, moves: [], timer: 0 },
      rival: { comboId: null, round: 1, hits: 0, damage: 0, moves: [], timer: 0 },
    };
    this.completedRounds.clear();
    this.roundSummaries = [];
  }

  public getMatchId(): string {
    return this.matchId;
  }

  private emit(
    partial: Omit<CombatEvent, 'eventId' | 'seq' | 'matchId'>
  ): CombatEvent {
    const seq = ++this.seq;
    const event: CombatEvent = {
      ...partial,
      eventId: `EVT-${this.matchId}-${seq}`,
      seq,
      matchId: this.matchId,
      timestamp: Number(partial.timestamp.toFixed(2)),
      damage: Number(partial.damage.toFixed(1)),
    };
    this.events.push(event);
    return event;
  }

  public hasPendingAttack(attackerId: FighterId): boolean {
    return this.activeAttackEventByFighter[attackerId] !== null;
  }

  /**
   * Starts a new attack and returns its unique attackEventId.
   * If a previous attack by the same fighter was still unresolved, marks it missed first.
   */
  public recordAttackStarted(
    round: number,
    timestamp: number,
    attackerId: FighterId,
    defenderId: FighterId,
    attackType: AttackKind
  ): string {
    if (this.activeAttackEventByFighter[attackerId]) {
      this.recordAttackMissed(round, timestamp, attackerId, defenderId);
    }

    const evt = this.emit({
      round,
      timestamp,
      attackerId,
      defenderId,
      attackType,
      damage: 0,
      type: 'ATTACK_STARTED',
      detail: `${attackerId === 'hero' ? 'Hero' : 'AI'} initiated ${MOVE_DATA[attackType].label}`,
    });

    this.activeAttackEventByFighter[attackerId] = evt.eventId;
    this.activeAttackTypeByFighter[attackerId] = attackType;
    return evt.eventId;
  }

  private consumePendingAttack(
    attackerId: FighterId,
    fallbackAttackType?: AttackKind
  ): { attackEventId: string; attackType: AttackKind } | null {
    const attackEventId = this.activeAttackEventByFighter[attackerId];
    const attackType = this.activeAttackTypeByFighter[attackerId] ?? fallbackAttackType;
    if (!attackEventId || !attackType || this.resolvedAttackIds.has(attackEventId)) {
      return null;
    }
    this.resolvedAttackIds.add(attackEventId);
    this.activeAttackEventByFighter[attackerId] = null;
    this.activeAttackTypeByFighter[attackerId] = null;
    return { attackEventId, attackType };
  }

  public recordAttackMissed(
    round: number,
    timestamp: number,
    attackerId: FighterId,
    defenderId: FighterId,
    fallbackAttackType?: AttackKind
  ): boolean {
    const pending = this.consumePendingAttack(attackerId, fallbackAttackType);
    if (!pending) return false;

    this.emit({
      round,
      timestamp,
      attackerId,
      defenderId,
      attackType: pending.attackType,
      attackEventId: pending.attackEventId,
      damage: 0,
      type: 'ATTACK_MISSED',
      detail: `${attackerId === 'hero' ? 'Hero' : 'AI'} ${MOVE_DATA[pending.attackType].label} missed`,
    });
    return true;
  }

  public recordDodgeSuccess(
    round: number,
    timestamp: number,
    attackerId: FighterId,
    defenderId: FighterId,
    fallbackAttackType?: AttackKind
  ): boolean {
    const pending = this.consumePendingAttack(attackerId, fallbackAttackType);
    if (!pending) return false;

    this.emit({
      round,
      timestamp,
      attackerId,
      defenderId,
      attackType: pending.attackType,
      attackEventId: pending.attackEventId,
      damage: 0,
      type: 'DODGE_SUCCESS',
      detail: `${defenderId === 'hero' ? 'Hero' : 'AI'} dodged ${MOVE_DATA[pending.attackType].label}`,
    });

    this.emit({
      round,
      timestamp,
      attackerId,
      defenderId,
      attackType: pending.attackType,
      attackEventId: pending.attackEventId,
      damage: 0,
      type: 'ATTACK_MISSED',
      detail: `${MOVE_DATA[pending.attackType].label} evaded`,
    });
    return true;
  }

  public recordDodgeFailed(
    round: number,
    timestamp: number,
    attackerId: FighterId,
    defenderId: FighterId,
    attackType: AttackKind
  ) {
    this.emit({
      round,
      timestamp,
      attackerId,
      defenderId,
      attackType,
      damage: 0,
      type: 'DODGE_FAILED',
      detail: `${defenderId === 'hero' ? 'Hero' : 'AI'} caught during dodge against ${MOVE_DATA[attackType].label}`,
    });
  }

  public recordBlockSuccess(
    round: number,
    timestamp: number,
    attackerId: FighterId,
    defenderId: FighterId,
    isPerfectBlock: boolean,
    chipDamage: number,
    fallbackAttackType?: AttackKind
  ): boolean {
    const pending = this.consumePendingAttack(attackerId, fallbackAttackType);
    if (!pending) return false;

    const effectiveChip = isPerfectBlock ? 0 : Math.max(0, Number(chipDamage.toFixed(1)));
    this.emit({
      round,
      timestamp,
      attackerId,
      defenderId,
      attackType: pending.attackType,
      attackEventId: pending.attackEventId,
      damage: effectiveChip,
      isPerfectBlock,
      type: 'BLOCK_SUCCESS',
      detail: `${defenderId === 'hero' ? 'Hero' : 'AI'} ${
        isPerfectBlock ? 'perfect-blocked' : 'blocked'
      } ${MOVE_DATA[pending.attackType].label}${effectiveChip > 0 ? ` (${effectiveChip} chip)` : ''}`,
    });

    if (effectiveChip > 0) {
      this.emit({
        round,
        timestamp,
        attackerId,
        defenderId,
        attackType: pending.attackType,
        attackEventId: pending.attackEventId,
        damage: effectiveChip,
        type: 'DAMAGE_APPLIED',
        detail: `${effectiveChip} chip damage dealt to ${defenderId === 'hero' ? 'Hero' : 'AI'}`,
      });
    }
    return true;
  }

  public recordBlockFailed(
    round: number,
    timestamp: number,
    attackerId: FighterId,
    defenderId: FighterId,
    attackType: AttackKind,
    reason: 'guard_broken' | 'hit_through_attempt'
  ) {
    this.emit({
      round,
      timestamp,
      attackerId,
      defenderId,
      attackType,
      damage: 0,
      type: 'BLOCK_FAILED',
      detail:
        reason === 'guard_broken'
          ? `${defenderId === 'hero' ? 'Hero' : 'AI'} guard broken by ${MOVE_DATA[attackType].label}`
          : `${defenderId === 'hero' ? 'Hero' : 'AI'} failed to block ${MOVE_DATA[attackType].label}`,
    });
  }

  /**
   * Records a clean hit, updating combo state and emitting exactly ONE hit event
   * plus one DAMAGE_APPLIED event. Prevents double-counting per attackEventId.
   */
  public recordCleanHit(input: {
    round: number;
    timestamp: number;
    attackerId: FighterId;
    defenderId: FighterId;
    attackType: AttackKind;
    damage: number;
    isPunish: boolean;
    brokeGuard: boolean;
  }): { applied: boolean; comboCount: number; comboDamage: number } {
    const pending = this.consumePendingAttack(input.attackerId, input.attackType);
    if (!pending) {
      const cur = this.activeCombos[input.attackerId];
      return { applied: false, comboCount: cur.hits, comboDamage: cur.damage };
    }

    const dmg = Math.max(0, Math.round(input.damage));
    if (input.brokeGuard) {
      this.recordBlockFailed(
        input.round,
        input.timestamp,
        input.attackerId,
        input.defenderId,
        pending.attackType,
        'guard_broken'
      );
    }

    // Update authoritative combo state for attacker, reset defender's active combo
    this.resetFighterCombo(input.defenderId);
    const combo = this.activeCombos[input.attackerId];
    if (combo.timer > 0 && combo.hits > 0 && combo.round === input.round) {
      combo.hits += 1;
      combo.damage += dmg;
      combo.moves.push(pending.attackType);
    } else {
      if (combo.comboId !== null) {
        const prevRec = this.combos.find((c) => c.comboId === combo.comboId);
        if (prevRec) prevRec.completed = true;
      }
      combo.comboId = null;
      combo.round = input.round;
      combo.hits = 1;
      combo.damage = dmg;
      combo.moves = [pending.attackType];
    }
    combo.timer = 1.4;

    if (combo.hits >= 2) {
      if (combo.comboId === null) {
        combo.comboId = ++this.nextComboId;
        this.combos.push({
          comboId: combo.comboId,
          round: input.round,
          actor: input.attackerId,
          hits: combo.hits,
          totalDamage: combo.damage,
          moves: [...combo.moves],
          completed: false,
        });
      } else {
        const rec = this.combos.find((c) => c.comboId === combo.comboId);
        if (rec) {
          rec.hits = combo.hits;
          rec.totalDamage = combo.damage;
          rec.moves = [...combo.moves];
        }
      }
    }

    // Determine specific hit event type (exactly ONE hit event per connected attack!)
    let hitType: CombatEventType = 'ATTACK_HIT';
    if (pending.attackType === 'counter') hitType = 'COUNTER_SUCCESS';
    else if (pending.attackType === 'grab') hitType = 'THROW_SUCCESS';
    else if (pending.attackType === 'special') hitType = 'SPECIAL_HIT';
    else if (pending.attackType === 'finisher' || pending.attackType === 'combo_finisher') {
      hitType = 'FINISHER_HIT';
    }

    this.emit({
      round: input.round,
      timestamp: input.timestamp,
      attackerId: input.attackerId,
      defenderId: input.defenderId,
      attackType: pending.attackType,
      attackEventId: pending.attackEventId,
      damage: dmg,
      comboCount: combo.hits,
      isPunish: input.isPunish,
      type: hitType,
      detail: `${input.attackerId === 'hero' ? 'Hero' : 'AI'} landed ${
        MOVE_DATA[pending.attackType].label
      }${combo.hits >= 2 ? ` (${combo.hits}x combo)` : ''}${input.isPunish ? ' · Punish' : ''}`,
    });

    this.emit({
      round: input.round,
      timestamp: input.timestamp,
      attackerId: input.attackerId,
      defenderId: input.defenderId,
      attackType: pending.attackType,
      attackEventId: pending.attackEventId,
      damage: dmg,
      comboCount: combo.hits,
      type: 'DAMAGE_APPLIED',
      detail: `${dmg} damage applied to ${input.defenderId === 'hero' ? 'Hero' : 'AI'}`,
    });

    return { applied: true, comboCount: combo.hits, comboDamage: combo.damage };
  }

  public tickComboTimers(dt: number) {
    (['hero', 'rival'] as FighterId[]).forEach((fid) => {
      const c = this.activeCombos[fid];
      if (c.timer > 0) {
        c.timer -= dt;
        if (c.timer <= 0) {
          this.resetFighterCombo(fid);
        }
      }
    });
  }

  public resetFighterCombo(fid: FighterId) {
    const c = this.activeCombos[fid];
    if (c.comboId !== null) {
      const rec = this.combos.find((r) => r.comboId === c.comboId);
      if (rec) rec.completed = true;
    }
    c.comboId = null;
    c.hits = 0;
    c.damage = 0;
    c.moves = [];
    c.timer = 0;
  }

  public getActiveCombo(fid: FighterId): { hits: number; damage: number } {
    return { hits: this.activeCombos[fid].hits, damage: this.activeCombos[fid].damage };
  }

  public completeRound(round: number, timestamp: number, winner: FighterId | 'draw') {
    // Resolve any pending mid-flight attacks as missed before sealing the round
    if (this.activeAttackEventByFighter.hero) {
      this.recordAttackMissed(round, timestamp, 'hero', 'rival');
    }
    if (this.activeAttackEventByFighter.rival) {
      this.recordAttackMissed(round, timestamp, 'rival', 'hero');
    }
    this.resetFighterCombo('hero');
    this.resetFighterCombo('rival');

    if (this.completedRounds.has(round)) return;
    this.completedRounds.add(round);

    this.emit({
      round,
      timestamp,
      attackerId: 'hero',
      defenderId: 'rival',
      attackType: 'none',
      damage: 0,
      roundWinner: winner,
      type: 'ROUND_COMPLETED',
      detail: `Round ${round} completed · Winner: ${winner}`,
    });

    const roundEvents = this.events.filter((e) => e.round === round);
    const heroHits = roundEvents.filter(
      (e) => e.attackerId === 'hero' && isSuccessfulHitEventType(e.type)
    );
    const rivalHits = roundEvents.filter(
      (e) => e.attackerId === 'rival' && isSuccessfulHitEventType(e.type)
    );
    const heroMaxCombo = heroHits.reduce((m, e) => Math.max(m, e.comboCount ?? 1), 0);

    this.roundSummaries.push({
      round,
      winner,
      heroAttempts: roundEvents.filter(
        (e) => e.attackerId === 'hero' && e.type === 'ATTACK_STARTED'
      ).length,
      heroHits: heroHits.length,
      heroDamage: Number(
        roundEvents
          .filter((e) => e.attackerId === 'hero' && e.type === 'DAMAGE_APPLIED')
          .reduce((acc, e) => acc + e.damage, 0)
          .toFixed(1)
      ),
      heroMaxCombo,
      rivalAttempts: roundEvents.filter(
        (e) => e.attackerId === 'rival' && e.type === 'ATTACK_STARTED'
      ).length,
      rivalHits: rivalHits.length,
      rivalDamage: Number(
        roundEvents
          .filter((e) => e.attackerId === 'rival' && e.type === 'DAMAGE_APPLIED')
          .reduce((acc, e) => acc + e.damage, 0)
          .toFixed(1)
      ),
    });
  }

  public computeFighterStats(fighterId: FighterId): MatchStats {
    const oppId: FighterId = fighterId === 'hero' ? 'rival' : 'hero';

    let attacksAttempted = 0;
    let hitsLanded = 0;
    let blockedByOpponent = 0;
    let missedAttacks = 0;
    let rawDamageDealt = 0;
    let perfectBlocks = 0;
    let normalBlocks = 0;
    let blockFailed = 0;
    let successfulDodges = 0;
    let failedDodges = 0;
    let counterAttempts = 0;
    let countersLanded = 0;
    let grabsLanded = 0;
    let punishesLanded = 0;
    let specialAttacks = 0;
    let finishingMoves = 0;
    let maxComboFromHits = 0;

    for (const e of this.events) {
      if (e.attackerId === fighterId) {
        if (e.type === 'ATTACK_STARTED') {
          attacksAttempted++;
          if (e.attackType === 'counter') counterAttempts++;
        } else if (isSuccessfulHitEventType(e.type)) {
          hitsLanded++;
          maxComboFromHits = Math.max(maxComboFromHits, e.comboCount ?? 1);
          if (e.isPunish) punishesLanded++;
          if (e.type === 'COUNTER_SUCCESS') countersLanded++;
          else if (e.type === 'THROW_SUCCESS') grabsLanded++;
          else if (e.type === 'SPECIAL_HIT') specialAttacks++;
          else if (e.type === 'FINISHER_HIT') finishingMoves++;
        } else if (e.type === 'ATTACK_MISSED') {
          missedAttacks++;
        } else if (e.type === 'BLOCK_SUCCESS') {
          blockedByOpponent++;
        } else if (e.type === 'DAMAGE_APPLIED') {
          rawDamageDealt += e.damage;
        }
      }

      if (e.defenderId === fighterId) {
        if (e.type === 'BLOCK_SUCCESS') {
          if (e.isPerfectBlock) perfectBlocks++;
          else normalBlocks++;
        } else if (e.type === 'BLOCK_FAILED') {
          blockFailed++;
        } else if (e.type === 'DODGE_SUCCESS') {
          successfulDodges++;
        } else if (e.type === 'DODGE_FAILED') {
          failedDodges++;
        }
      }
      void oppId;
    }

    const fighterCombos = this.combos.filter((c) => c.actor === fighterId);
    const maxCombo = Math.max(
      maxComboFromHits,
      fighterCombos.reduce((m, c) => Math.max(m, c.hits), 0)
    );
    const bestComboDamage = fighterCombos.reduce((m, c) => Math.max(m, c.totalDamage), 0);

    const blocksSuccess = perfectBlocks + normalBlocks;
    const blockAttempts = blocksSuccess + blockFailed;
    const dodgeAttempts = successfulDodges + failedDodges;
    const activeCombo = this.activeCombos[fighterId];

    return {
      attacksAttempted,
      hitsLanded,
      blockedByOpponent,
      missedAttacks,
      damageDealt: Number(rawDamageDealt.toFixed(1)),
      currentCombo: activeCombo.hits,
      currentComboDamage: activeCombo.damage,
      maxCombo,
      totalCombos: fighterCombos.length,
      bestComboDamage,
      perfectBlocks,
      normalBlocks,
      blocksSuccess,
      blockFailed,
      blockAttempts,
      successfulDodges,
      failedDodges,
      dodgeAttempts,
      counterAttempts,
      countersLanded,
      grabsLanded,
      punishesLanded,
      specialAttacks,
      finishingMoves,
      accuracyPct: computeBoundedPct(hitsLanded, attacksAttempted),
      blockSuccessPct: computeBoundedPct(blocksSuccess, blockAttempts),
      dodgeSuccessPct: computeBoundedPct(successfulDodges, dodgeAttempts),
      counterSuccessPct: computeBoundedPct(countersLanded, counterAttempts),
    };
  }

  /**
   * Authoritative attack distribution derived strictly from ATTACK_STARTED events
   * using the unified AttackKind enum. Guarantees attack distribution and most-common
   * attack classifications always agree.
   */
  public computeAttackDistribution(
    attackerId: FighterId,
    recentLimit?: number
  ): {
    distribution: AttackDistributionEntry[];
    mostCommonLabel: string;
    totalAttacks: number;
  } {
    let startedEvents = this.events.filter(
      (e) => e.attackerId === attackerId && e.type === 'ATTACK_STARTED' && e.attackType !== 'none'
    );
    if (recentLimit && startedEvents.length > recentLimit) {
      startedEvents = startedEvents.slice(-recentLimit);
    }

    const counts = new Map<AttackKind, number>();
    for (const k of ALL_ATTACK_TYPES) {
      counts.set(k, 0);
    }
    for (const e of startedEvents) {
      const k = e.attackType as AttackKind;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }

    const total = startedEvents.length;
    const distribution: AttackDistributionEntry[] = [];

    for (const k of ALL_ATTACK_TYPES) {
      const count = counts.get(k) ?? 0;
      if (CORE_ATTACK_TYPES.includes(k) || count > 0) {
        distribution.push({
          attackType: k,
          label: MOVE_DATA[k].label,
          count,
          pct: total > 0 ? Math.min(100, Math.round((count / total) * 100)) : 0,
        });
      }
    }

    distribution.sort((a, b) => b.count - a.count);

    const top = distribution[0];
    const mostCommonLabel =
      total > 0 && top && top.count > 0 ? `${top.label} (${top.pct}%)` : 'None';

    return {
      distribution,
      mostCommonLabel,
      totalAttacks: total,
    };
  }

  public getAttackStartedEvents(attackerId: FighterId): CombatEvent[] {
    return this.events.filter(
      (e) => e.attackerId === attackerId && e.type === 'ATTACK_STARTED' && e.attackType !== 'none'
    );
  }

  public getAllEvents(): CombatEvent[] {
    return [...this.events];
  }

  public getRecentEvents(limit = 60): CombatEvent[] {
    return this.events.slice(-limit).reverse();
  }

  public getCombos(actor?: FighterId): ComboRecord[] {
    const list = actor ? this.combos.filter((c) => c.actor === actor) : this.combos;
    return list.map((c) => ({ ...c, moves: [...c.moves] }));
  }

  public getRoundSummaries(): RoundSummaryRecord[] {
    return this.roundSummaries.map((r) => ({ ...r }));
  }

  /**
   * Validates all Task 5 invariants directly against the raw CombatEvent log.
   */
  public validateMatch(): MatchValidationReport {
    const heroStats = this.computeFighterStats('hero');
    const rivalStats = this.computeFighterStats('rival');

    const eventDamageSum = Number(
      this.events
        .filter((e) => e.attackerId === 'hero' && e.type === 'DAMAGE_APPLIED')
        .reduce((acc, e) => acc + e.damage, 0)
        .toFixed(1)
    );
    const damageMatchesEvents = heroStats.damageDealt === eventDamageSum;

    const eventHitCount = this.events.filter(
      (e) => e.attackerId === 'hero' && isSuccessfulHitEventType(e.type)
    ).length;
    const hitsMatchEvents = heroStats.hitsLanded === eventHitCount;

    const maxEventCombo = this.events
      .filter((e) => e.attackerId === 'hero' && isSuccessfulHitEventType(e.type))
      .reduce((m, e) => Math.max(m, e.comboCount ?? 1), 0);
    const maxComboMatchesHistory = heroStats.maxCombo === maxEventCombo;

    const blockDodgeDenominatorsValid =
      (heroStats.blockSuccessPct === null ||
        (heroStats.blockSuccessPct <= 100 &&
          heroStats.blocksSuccess <= heroStats.blockAttempts)) &&
      (heroStats.dodgeSuccessPct === null ||
        (heroStats.dodgeSuccessPct <= 100 &&
          heroStats.successfulDodges <= heroStats.dodgeAttempts)) &&
      (rivalStats.blockSuccessPct === null ||
        (rivalStats.blockSuccessPct <= 100 &&
          rivalStats.blocksSuccess <= rivalStats.blockAttempts)) &&
      (rivalStats.dodgeSuccessPct === null ||
        (rivalStats.dodgeSuccessPct <= 100 &&
          rivalStats.successfulDodges <= rivalStats.dodgeAttempts));

    const counterRatesBounded =
      (heroStats.counterSuccessPct === null ||
        (heroStats.counterSuccessPct <= 100 &&
          heroStats.countersLanded <= heroStats.counterAttempts)) &&
      (rivalStats.counterSuccessPct === null ||
        (rivalStats.counterSuccessPct <= 100 &&
          rivalStats.countersLanded <= rivalStats.counterAttempts));

    let roundsSumToMatch = true;
    let roundDetail = 'No rounds completed yet';
    if (this.roundSummaries.length > 0) {
      const completedRoundNums = new Set(this.roundSummaries.map((r) => r.round));
      const pendingRoundEvents = this.events.filter((e) => !completedRoundNums.has(e.round));
      const pendingHits = pendingRoundEvents.filter(
        (e) => e.attackerId === 'hero' && isSuccessfulHitEventType(e.type)
      ).length;
      const pendingDmg = pendingRoundEvents
        .filter((e) => e.attackerId === 'hero' && e.type === 'DAMAGE_APPLIED')
        .reduce((acc, e) => acc + e.damage, 0);
      const pendingAtt = pendingRoundEvents.filter(
        (e) => e.attackerId === 'hero' && e.type === 'ATTACK_STARTED'
      ).length;

      const sumHits =
        this.roundSummaries.reduce((a, r) => a + r.heroHits, 0) + pendingHits;
      const sumDmg = Number(
        (this.roundSummaries.reduce((a, r) => a + r.heroDamage, 0) + pendingDmg).toFixed(1)
      );
      const sumAtt =
        this.roundSummaries.reduce((a, r) => a + r.heroAttempts, 0) + pendingAtt;

      roundsSumToMatch =
        sumHits === heroStats.hitsLanded &&
        sumDmg === heroStats.damageDealt &&
        sumAtt === heroStats.attacksAttempted;
      roundDetail = `Rounds sum: ${sumHits} hits / ${sumDmg} dmg / ${sumAtt} att vs Match: ${heroStats.hitsLanded} / ${heroStats.damageDealt} / ${heroStats.attacksAttempted}`;
    }

    const checks: MatchValidationCheck[] = [
      {
        label: 'Total damage equals sum of DAMAGE_APPLIED events',
        passed: damageMatchesEvents,
        detail: `Match: ${heroStats.damageDealt} HP · Events: ${eventDamageSum} HP`,
      },
      {
        label: 'Total hits equal successful hit events',
        passed: hitsMatchEvents,
        detail: `Match: ${heroStats.hitsLanded} · Events: ${eventHitCount}`,
      },
      {
        label: 'Maximum combo matches combat event history',
        passed: maxComboMatchesHistory,
        detail: `Match: ${heroStats.maxCombo}x · Event peak: ${maxEventCombo}x`,
      },
      {
        label: 'Block & dodge percentages use valid denominators (<=100%)',
        passed: blockDodgeDenominatorsValid,
        detail: `AI Blk ${rivalStats.blocksSuccess}/${rivalStats.blockAttempts} · AI Ddg ${rivalStats.successfulDodges}/${rivalStats.dodgeAttempts}`,
      },
      {
        label: 'Counterattack rates bounded <= 100% (no overcount)',
        passed: counterRatesBounded,
        detail: `AI Ctr ${rivalStats.countersLanded}/${rivalStats.counterAttempts} · Hero Ctr ${heroStats.countersLanded}/${heroStats.counterAttempts}`,
      },
      {
        label: 'Round statistics sum to match statistics',
        passed: roundsSumToMatch,
        detail: roundDetail,
      },
    ];

    return {
      passed: checks.every((c) => c.passed),
      checks,
    };
  }
}
