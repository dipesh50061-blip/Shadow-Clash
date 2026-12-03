import { AttackKind, CombatEventLogEntry, FighterId, MatchStats } from './types';

export interface HitRecordInput {
  damage: number;
  move: AttackKind;
  isPunish: boolean;
  newComboCount: number;
}

export interface CombatEventInput {
  round: number;
  timestamp: number;
  actor: FighterId;
  eventType: CombatEventLogEntry['eventType'];
  moveLabel: string;
  damage: number;
  detail: string;
}

/**
 * Single authoritative source of truth for player combat statistics and real
 * combat event logs across all rounds of a match. Never resets between rounds.
 */
export class MatchStatisticsTracker {
  private attacksAttempted = 0;
  private hitsLanded = 0;
  private blockedByOpponent = 0;
  private missedAttacks = 0;
  private rawDamageDealt = 0;
  private maxCombo = 0;
  private totalCombos = 0;
  private perfectBlocks = 0;
  private normalBlocks = 0;
  private successfulDodges = 0;
  private failedDodges = 0;
  private countersLanded = 0;
  private grabsLanded = 0;
  private punishesLanded = 0;
  private specialAttacks = 0;
  private finishingMoves = 0;

  private nextEventId = 1;
  private combatEvents: CombatEventLogEntry[] = [];

  public resetMatch() {
    this.attacksAttempted = 0;
    this.hitsLanded = 0;
    this.blockedByOpponent = 0;
    this.missedAttacks = 0;
    this.rawDamageDealt = 0;
    this.maxCombo = 0;
    this.totalCombos = 0;
    this.perfectBlocks = 0;
    this.normalBlocks = 0;
    this.successfulDodges = 0;
    this.failedDodges = 0;
    this.countersLanded = 0;
    this.grabsLanded = 0;
    this.punishesLanded = 0;
    this.specialAttacks = 0;
    this.finishingMoves = 0;
    this.nextEventId = 1;
    this.combatEvents = [];
  }

  public recordCombatEvent(input: CombatEventInput) {
    const entry: CombatEventLogEntry = {
      id: this.nextEventId++,
      round: input.round,
      timestamp: Number(input.timestamp.toFixed(1)),
      actor: input.actor,
      eventType: input.eventType,
      moveLabel: input.moveLabel,
      damage: Number(input.damage.toFixed(1)),
      detail: input.detail,
    };
    this.combatEvents.unshift(entry);
    if (this.combatEvents.length > 60) {
      this.combatEvents.pop();
    }
  }

  public recordAttackStarted(kind: AttackKind) {
    this.attacksAttempted++;
    if (kind === 'special') {
      this.specialAttacks++;
    } else if (kind === 'finisher' || kind === 'combo_finisher') {
      this.finishingMoves++;
    }
  }

  public recordHitLanded(input: HitRecordInput) {
    this.hitsLanded++;
    this.rawDamageDealt += Math.max(0, input.damage);

    if (input.newComboCount > this.maxCombo) {
      this.maxCombo = input.newComboCount;
    }
    if (input.newComboCount === 2) {
      this.totalCombos++;
    }

    if (input.move === 'counter') {
      this.countersLanded++;
    }
    if (input.move === 'grab') {
      this.grabsLanded++;
    }
    if (input.isPunish) {
      this.punishesLanded++;
    }
  }

  public recordAttackBlockedByOpponent(chipDamage: number) {
    this.blockedByOpponent++;
    if (chipDamage > 0) {
      this.rawDamageDealt += chipDamage;
    }
  }

  public recordChipDamage(chipDamage: number) {
    this.recordAttackBlockedByOpponent(chipDamage);
  }

  public recordAttackMissed() {
    this.missedAttacks++;
  }

  public recordBlock(isPerfect: boolean) {
    if (isPerfect) {
      this.perfectBlocks++;
    } else {
      this.normalBlocks++;
    }
  }

  public recordDodgeSuccess() {
    this.successfulDodges++;
  }

  public recordDodgeFailed() {
    this.failedDodges++;
  }

  public getAccuracyPct(): number {
    if (this.attacksAttempted <= 0) return 0;
    return Math.min(100, Math.round((this.hitsLanded / this.attacksAttempted) * 100));
  }

  public getCombatEvents(): CombatEventLogEntry[] {
    return [...this.combatEvents];
  }

  public getSnapshot(): MatchStats {
    return {
      attacksAttempted: this.attacksAttempted,
      hitsLanded: this.hitsLanded,
      blockedByOpponent: this.blockedByOpponent,
      missedAttacks: this.missedAttacks,
      damageDealt: Math.round(this.rawDamageDealt),
      maxCombo: this.maxCombo,
      totalCombos: this.totalCombos,
      perfectBlocks: this.perfectBlocks,
      normalBlocks: this.normalBlocks,
      blocksSuccess: this.perfectBlocks + this.normalBlocks,
      successfulDodges: this.successfulDodges,
      failedDodges: this.failedDodges,
      countersLanded: this.countersLanded,
      grabsLanded: this.grabsLanded,
      punishesLanded: this.punishesLanded,
      specialAttacks: this.specialAttacks,
      finishingMoves: this.finishingMoves,
      accuracyPct: this.getAccuracyPct(),
    };
  }
}
