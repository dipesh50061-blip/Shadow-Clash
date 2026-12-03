import { CombatEventSystem } from './combatEvents.ts';
import type {
  AdaptationBreakdown,
  AIDecisionLogEntry,
  AIProbabilitySnapshot,
  AITestingTelemetry,
  AttackDistributionEntry,
  AttackKind,
  Difficulty,
  MoveType,
  RoundStrategySnapshot,
} from './types.ts';
import {
  ALL_ATTACK_TYPES,
  computeBoundedPct,
  CORE_ATTACK_TYPES,
  MOVE_DATA,
} from './types.ts';

export type AIState =
  | 'approach'
  | 'space_control'
  | 'pressure_combo'
  | 'guard'
  | 'evade_dodge'
  | 'counter_strike'
  | 'interrupt_strike'
  | 'whiff_punish'
  | 'guard_break_grab'
  | 'special_burst'
  | 'retreat_recover';

export type AIDecisionCategory = 'block' | 'dodge' | 'counter' | 'interrupt' | 'grab' | 'attack';

export interface AIDecision {
  moveX: number;
  moveZ: number;
  action: 'none' | 'block' | 'dodge' | 'jump' | AttackKind;
  holdBlock: boolean;
  strategyLabel: string;
}

export interface AIContextInput {
  distance: number;
  aiHealthRatio: number;
  aiStamina: number;
  aiMeter: number;
  aiSpecialCooldown: number;
  aiMove: MoveType;
  aiCanCounter: boolean;
  aiBusy: boolean;
  playerMove: MoveType;
  playerMoveTime: number;
  playerIsBlocking: boolean;
  playerHealthRatio: number;
  playerIsAttacking: boolean;
  playerInRecovery: boolean;
  round: number;
  difficulty: Difficulty;
  elapsed: number;
  dt: number;
}

interface DifficultyProfile {
  thinkInterval: number;
  baseBlock: number;
  baseDodge: number;
  baseCounter: number;
  comboDepth: number;
  aggressionBase: number;
  whiffPunishBase: number;
  adaptAuthority: number;
}

export const AI_DIFFICULTY_PROFILES: Record<Difficulty, DifficultyProfile> = {
  easy: {
    thinkInterval: 0.4,
    baseBlock: 0.14,
    baseDodge: 0.08,
    baseCounter: 0.14,
    comboDepth: 1,
    aggressionBase: 0.42,
    whiffPunishBase: 0.14,
    adaptAuthority: 0.45,
  },
  medium: {
    thinkInterval: 0.24,
    baseBlock: 0.34,
    baseDodge: 0.22,
    baseCounter: 0.44,
    comboDepth: 2,
    aggressionBase: 0.58,
    whiffPunishBase: 0.38,
    adaptAuthority: 0.72,
  },
  hard: {
    thinkInterval: 0.14,
    baseBlock: 0.5,
    baseDodge: 0.38,
    baseCounter: 0.7,
    comboDepth: 3,
    aggressionBase: 0.75,
    whiffPunishBase: 0.64,
    adaptAuthority: 0.9,
  },
  expert: {
    thinkInterval: 0.09,
    baseBlock: 0.62,
    baseDodge: 0.5,
    baseCounter: 0.88,
    comboDepth: 4,
    aggressionBase: 0.88,
    whiffPunishBase: 0.84,
    adaptAuthority: 1.0,
  },
};

interface PlayerAttackRecord {
  kind: AttackKind;
  distance: number;
  timestamp: number;
  outcome: 'pending' | 'hit' | 'blocked' | 'dodged' | 'whiffed';
}

export class AdaptiveFighterAI {
  private rng: () => number;
  private state: AIState = 'approach';
  private thinkTimer = 0;
  private strafeSign = 1;
  private blockHoldTimer = 0;
  private comboQueue: AttackKind[] = [];
  private lastAttackUsed: AttackKind | null = null;
  private lastDefenseUsed: 'block' | 'dodge' = 'block';
  private lastDifficulty: Difficulty = 'medium';

  // Persistent Match Memory (Retained across Round 1 -> Round 2 -> Round 3!)
  private recentAttacks: PlayerAttackRecord[] = [];
  private totalAttackKindCounts = new Map<AttackKind, number>();
  private totalPlayerAttacks = 0;
  private successfulPlayerAttacks = 0;
  private playerBlockSamples = 0;
  private playerObservationSamples = 0;
  private playerDodgeCount = 0;
  private lastRecordedPlayerMove: MoveType = 'idle';
  private lastRecordedPlayerTime = 0;
  private lastAttackTimestamp = -1;
  private attackIntervals: number[] = [];

  // Measurable AI Defense & Counter Metrics (Attempted vs Actual Outcomes)
  private aiIncomingThreats = 0;
  private lastThreatSignature = '';
  private aiBlocksPerformed = 0;
  private aiBlocksSucceeded = 0;
  private aiBlocksFailed = 0;
  private aiDodgesPerformed = 0;
  private aiDodgesSucceeded = 0;
  private aiDodgesFailed = 0;
  private aiInterruptsPerformed = 0;
  private aiCounterOpportunities = 0;
  private aiCountersExecuted = 0;
  private aiCountersLanded = 0;

  // Live computed decision probabilities (for measurable before-vs-after display)
  private lastEffectiveBlockProb = 0.34;
  private lastEffectiveDodgeProb = 0.22;
  private lastEffectiveCounterProb = 0.44;
  private prevLoggedProbs: AIProbabilitySnapshot = { blockPct: 34, dodgePct: 22, counterPct: 44 };
  private roundSnapshots = new Map<number, RoundStrategySnapshot>();

  // Auditable AI Decision Log & Outcome Tracking
  private nextDecisionId = 1;
  private recentDecisions: AIDecisionLogEntry[] = [];
  private decisionCategoryById = new Map<number, AIDecisionCategory>();
  private decisionSuccessCount = 0;
  private decisionFailureCount = 0;
  private lastDecisionTitle = 'Standby';
  private lastLoggedKey = '';

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  /**
   * Resets only transient per-round combat state while PRESERVING accumulated AI memory
   * across Round 1, Round 2, and Round 3!
   */
  resetRound() {
    this.state = 'approach';
    this.thinkTimer = 0.18;
    this.blockHoldTimer = 0;
    this.comboQueue = [];
    this.lastAttackUsed = null;
    this.lastRecordedPlayerMove = 'idle';
    this.lastRecordedPlayerTime = 0;
  }

  /**
   * Full match memory reset (called only when starting a brand new match).
   */
  resetMatch(difficulty: Difficulty = 'medium') {
    this.resetRound();
    this.lastDifficulty = difficulty;
    const p = AI_DIFFICULTY_PROFILES[difficulty];
    this.lastEffectiveBlockProb = p.baseBlock;
    this.lastEffectiveDodgeProb = p.baseDodge;
    this.lastEffectiveCounterProb = p.baseCounter;
    this.prevLoggedProbs = {
      blockPct: Math.round(p.baseBlock * 100),
      dodgePct: Math.round(p.baseDodge * 100),
      counterPct: Math.round(p.baseCounter * 100),
    };

    this.recentAttacks = [];
    this.totalAttackKindCounts.clear();
    this.totalPlayerAttacks = 0;
    this.successfulPlayerAttacks = 0;
    this.playerBlockSamples = 0;
    this.playerObservationSamples = 0;
    this.playerDodgeCount = 0;
    this.lastAttackTimestamp = -1;
    this.attackIntervals = [];

    this.aiIncomingThreats = 0;
    this.lastThreatSignature = '';
    this.aiBlocksPerformed = 0;
    this.aiBlocksSucceeded = 0;
    this.aiBlocksFailed = 0;
    this.aiDodgesPerformed = 0;
    this.aiDodgesSucceeded = 0;
    this.aiDodgesFailed = 0;
    this.aiInterruptsPerformed = 0;
    this.aiCounterOpportunities = 0;
    this.aiCountersExecuted = 0;
    this.aiCountersLanded = 0;

    this.roundSnapshots.clear();
    this.nextDecisionId = 1;
    this.recentDecisions = [];
    this.decisionCategoryById.clear();
    this.decisionSuccessCount = 0;
    this.decisionFailureCount = 0;
    this.lastDecisionTitle = 'Standby';
    this.lastLoggedKey = '';
  }

  private getCurrentProbsSnapshot(): AIProbabilitySnapshot {
    return {
      blockPct: Math.round(this.lastEffectiveBlockProb * 100),
      dodgePct: Math.round(this.lastEffectiveDodgeProb * 100),
      counterPct: Math.round(this.lastEffectiveCounterProb * 100),
    };
  }

  private logDecision(
    elapsed: number,
    round: number,
    playerPattern: string,
    selectedAction: string,
    category: AIDecisionCategory,
    reason: string
  ) {
    const newProbs = this.getCurrentProbsSnapshot();
    const key = `${selectedAction}:${reason}:${newProbs.blockPct}:${newProbs.dodgePct}`;
    if (key === this.lastLoggedKey) return;
    this.lastLoggedKey = key;

    const id = this.nextDecisionId++;
    const previousDecision = this.lastDecisionTitle;
    this.lastDecisionTitle = selectedAction;

    const entry: AIDecisionLogEntry = {
      id,
      timestamp: Number(elapsed.toFixed(1)),
      round,
      playerPattern,
      prevProbs: { ...this.prevLoggedProbs },
      newProbs,
      selectedAction,
      decision: selectedAction,
      previousDecision,
      reason,
      outcome: 'pending',
    };

    this.prevLoggedProbs = { ...newProbs };
    this.decisionCategoryById.set(id, category);
    this.recentDecisions.unshift(entry);
    if (this.recentDecisions.length > 12) {
      const removed = this.recentDecisions.pop();
      if (removed) this.decisionCategoryById.delete(removed.id);
    }
  }

  /**
   * Resolves the most recent pending AI decision matching the given category
   * using real combat collision/outcome events.
   */
  public resolveDecisionOutcome(category: AIDecisionCategory, succeeded: boolean): boolean {
    for (let i = 0; i < this.recentDecisions.length; i++) {
      const entry = this.recentDecisions[i];
      if (
        entry.outcome === 'pending' &&
        this.decisionCategoryById.get(entry.id) === category
      ) {
        entry.outcome = succeeded ? 'success' : 'failed';
        if (succeeded) this.decisionSuccessCount++;
        else this.decisionFailureCount++;
        return true;
      }
    }
    return false;
  }

  /**
   * Records whether a player attack landed, was blocked, dodged, or missed.
   */
  recordPlayerAttackOutcome(outcome: 'hit' | 'blocked' | 'dodged' | 'whiffed') {
    for (let i = this.recentAttacks.length - 1; i >= 0; i--) {
      if (this.recentAttacks[i].outcome === 'pending') {
        this.recentAttacks[i].outcome = outcome;
        break;
      }
    }
    if (outcome === 'hit') {
      this.successfulPlayerAttacks++;
    }
  }

  /**
   * Records real AI defense outcomes from the physics/collision engine.
   */
  recordDefenseOutcome(type: 'block' | 'dodge' | 'guard_broken', succeeded: boolean) {
    if (type === 'block') {
      if (succeeded) this.aiBlocksSucceeded++;
      else this.aiBlocksFailed++;
      this.resolveDecisionOutcome('block', succeeded);
    } else if (type === 'dodge') {
      if (succeeded) this.aiDodgesSucceeded++;
      else this.aiDodgesFailed++;
      this.resolveDecisionOutcome('dodge', succeeded);
    } else if (type === 'guard_broken') {
      this.aiBlocksFailed++;
      this.resolveDecisionOutcome('block', false);
    }
  }

  /**
   * Records when an AI counterattack connects or fails against the player.
   */
  recordCounterOutcome(landed: boolean) {
    if (landed) {
      this.aiCountersLanded = Math.min(this.aiCountersExecuted, this.aiCountersLanded + 1);
    }
    this.resolveDecisionOutcome('counter', landed);
  }

  private observePlayer(ctx: AIContextInput) {
    this.playerObservationSamples++;
    if (ctx.playerIsBlocking) {
      this.playerBlockSamples++;
    }
    if (ctx.playerMove === 'dodge' && this.lastRecordedPlayerMove !== 'dodge') {
      this.playerDodgeCount++;
    }

    const isAtk = ctx.playerMove in MOVE_DATA;
    if (!isAtk) {
      this.lastRecordedPlayerMove = ctx.playerMove;
      return;
    }

    // Detect fresh attack initiation
    if (ctx.playerMove !== this.lastRecordedPlayerMove || ctx.playerMoveTime < this.lastRecordedPlayerTime) {
      const kind = ctx.playerMove as AttackKind;
      this.totalPlayerAttacks++;
      this.totalAttackKindCounts.set(kind, (this.totalAttackKindCounts.get(kind) ?? 0) + 1);

      if (this.lastAttackTimestamp >= 0) {
        const gap = ctx.elapsed - this.lastAttackTimestamp;
        if (gap > 0.08 && gap < 6.0) {
          this.attackIntervals.push(gap);
          if (this.attackIntervals.length > 20) this.attackIntervals.shift();
        }
      }
      this.lastAttackTimestamp = ctx.elapsed;

      this.recentAttacks.push({
        kind,
        distance: ctx.distance,
        timestamp: ctx.elapsed,
        outcome: 'pending',
      });
      if (this.recentAttacks.length > 20) {
        this.recentAttacks.shift();
      }
    }

    this.lastRecordedPlayerMove = ctx.playerMove;
    this.lastRecordedPlayerTime = ctx.playerMoveTime;
  }

  private getPatternStats() {
    const n = this.recentAttacks.length;
    let lightCount = 0;
    let heavyCount = 0;
    let lowKickCount = 0;
    let grabCount = 0;
    let specialCount = 0;
    let distSum = 0;

    // Identify repeated 2-hit attack sequences (bigrams)
    const seqCounts = new Map<string, { count: number; from: AttackKind; to: AttackKind }>();

    for (let i = 0; i < n; i++) {
      const r = this.recentAttacks[i];
      distSum += r.distance;
      if (r.kind === 'light_punch' || r.kind === 'light_punch_2') lightCount++;
      else if (
        r.kind === 'heavy_punch' ||
        r.kind === 'right_kick' ||
        r.kind === 'combo_finisher' ||
        r.kind === 'jump_kick'
      ) {
        heavyCount++;
      } else if (r.kind === 'left_kick') lowKickCount++;
      else if (r.kind === 'grab') grabCount++;
      else if (r.kind === 'special' || r.kind === 'finisher') specialCount++;

      if (i > 0) {
        const prev = this.recentAttacks[i - 1].kind;
        const key = `${prev}->${r.kind}`;
        const existing = seqCounts.get(key);
        if (existing) existing.count++;
        else seqCounts.set(key, { count: 1, from: prev, to: r.kind });
      }
    }

    let topSeq: { count: number; from: AttackKind; to: AttackKind } | null = null;
    for (const entry of seqCounts.values()) {
      if (!topSeq || entry.count > topSeq.count) {
        topSeq = entry;
      }
    }

    const topSequenceLabel =
      topSeq && topSeq.count >= 2
        ? `${MOVE_DATA[topSeq.from].label} → ${MOVE_DATA[topSeq.to].label} (${topSeq.count}×)`
        : 'No repeated chain yet';

    const denom = Math.max(1, n);
    const lightRatio = lightCount / denom;
    const heavyRatio = heavyCount / denom;
    const lowKickRatio = lowKickCount / denom;
    const grabRatio = grabCount / denom;
    const specialRatio = specialCount / denom;

    const preferredDistance = n > 0 ? distSum / n : 2.1;
    const avgAttackInterval =
      this.attackIntervals.length > 0
        ? this.attackIntervals.reduce((a, b) => a + b, 0) / this.attackIntervals.length
        : 1.25;
    const playerBlockRate =
      this.playerObservationSamples > 10
        ? this.playerBlockSamples / this.playerObservationSamples
        : 0;
    const playerSuccessRate =
      this.totalPlayerAttacks > 0 ? this.successfulPlayerAttacks / this.totalPlayerAttacks : 0;

    return {
      sampleSize: n,
      lightCount,
      heavyCount,
      lowKickCount,
      grabCount,
      specialCount,
      lightRatio,
      heavyRatio,
      lowKickRatio,
      grabRatio,
      specialRatio,
      topSeq,
      topSequenceLabel,
      sequenceRepeatCount: topSeq?.count ?? 0,
      preferredDistance,
      avgAttackInterval,
      playerBlockRate,
      playerSuccessRate,
    };
  }

  /**
   * Computes empirical next-attack prediction from observed Markov transitions
   * and frequency ratios (never fabricated).
   */
  private computePrediction(stats: ReturnType<AdaptiveFighterAI['getPatternStats']>): {
    predictedNextAttackLabel: string;
    predictedNextConfidencePct: number;
    predictedIntentLabel: string;
  } {
    const n = this.recentAttacks.length;
    if (n === 0) {
      return {
        predictedNextAttackLabel: 'Insufficient data',
        predictedNextConfidencePct: 0,
        predictedIntentLabel: 'Observing opening stance',
      };
    }

    const lastKind = this.recentAttacks[n - 1].kind;
    const followerCounts = new Map<AttackKind, number>();
    let totalTransitions = 0;

    for (let i = 0; i < n - 1; i++) {
      if (this.recentAttacks[i].kind === lastKind) {
        const nextKind = this.recentAttacks[i + 1].kind;
        followerCounts.set(nextKind, (followerCounts.get(nextKind) ?? 0) + 1);
        totalTransitions++;
      }
    }

    let predictedNextAttackLabel = `${MOVE_DATA[lastKind].label}`;
    let predictedNextConfidencePct = 0;

    if (totalTransitions > 0) {
      let bestKind: AttackKind = lastKind;
      let bestCount = 0;
      for (const [k, cnt] of followerCounts.entries()) {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestKind = k;
        }
      }
      predictedNextConfidencePct = Math.round((bestCount / totalTransitions) * 100);
      predictedNextAttackLabel = `${MOVE_DATA[bestKind].label} (after ${MOVE_DATA[lastKind].label})`;
    } else {
      const freq = new Map<AttackKind, number>();
      for (const rec of this.recentAttacks) {
        freq.set(rec.kind, (freq.get(rec.kind) ?? 0) + 1);
      }
      let topKind: AttackKind = lastKind;
      let topCount = 0;
      for (const [k, cnt] of freq.entries()) {
        if (cnt > topCount) {
          topCount = cnt;
          topKind = k;
        }
      }
      predictedNextConfidencePct = Math.round((topCount / n) * 100);
      predictedNextAttackLabel = `${MOVE_DATA[topKind].label} (overall freq)`;
    }

    let predictedIntentLabel = 'Mixed probing offense';
    if (stats.playerBlockRate >= 0.28) {
      predictedIntentLabel = 'Guard-heavy turtle — throw / low kick bait';
    } else if (stats.lightRatio >= 0.55) {
      predictedIntentLabel = 'Relentless light jab pressure';
    } else if (stats.heavyRatio >= 0.45) {
      predictedIntentLabel = 'High-damage heavy commitments';
    } else if (stats.topSeq && stats.topSeq.count >= 2 && stats.topSeq.from !== stats.topSeq.to) {
      predictedIntentLabel = `Chaining ${MOVE_DATA[stats.topSeq.from].label} → ${MOVE_DATA[stats.topSeq.to].label}`;
    } else if (stats.lowKickRatio >= 0.3) {
      predictedIntentLabel = 'Low-line kick pokes';
    }

    return {
      predictedNextAttackLabel,
      predictedNextConfidencePct,
      predictedIntentLabel,
    };
  }

  /**
   * Computes unfabricated, transparent Adaptation Level (0..100%) from:
   * 35% Sample Coverage (n / 20), 35% Pattern/Sequence Strength, 30% Round Maturity.
   * Strictly 0% when zero attacks have been observed!
   */
  private computeAdaptationMetrics(
    stats: ReturnType<AdaptiveFighterAI['getPatternStats']>,
    round: number
  ): {
    level: number;
    phaseLabel: string;
    patternLabel: string;
    breakdown: AdaptationBreakdown;
  } {
    const sampleCoverage = Math.min(1, stats.sampleSize / 20);
    const seqStrength = Math.min(1, Math.max(0, (stats.sequenceRepeatCount - 1) / 5));
    const maxTrait = Math.max(
      stats.lightRatio,
      stats.heavyRatio,
      stats.lowKickRatio,
      stats.playerBlockRate * 1.25,
      seqStrength
    );
    const patternStrength = stats.sampleSize === 0 ? 0 : Math.min(1, maxTrait);
    const roundMaturity = round === 1 ? 0.35 : round === 2 ? 0.75 : 1.0;

    const sampleCoveragePct = Math.round(sampleCoverage * 100);
    const patternStrengthPct = Math.round(patternStrength * 100);
    const roundMaturityPct = stats.sampleSize === 0 ? 0 : Math.round(roundMaturity * 100);

    const level =
      stats.sampleSize === 0
        ? 0
        : Math.round(
            0.35 * sampleCoveragePct +
              0.35 * patternStrengthPct +
              0.3 * roundMaturityPct
          );

    const phaseLabel =
      round === 1
        ? 'R1 · Observing'
        : round === 2
        ? 'R2 · Adapting'
        : 'R3 · Exploiting';

    let patternLabel = 'Balanced Mix';
    const alternatesPunchKick =
      stats.sampleSize >= 4 &&
      stats.lightRatio >= 0.25 &&
      stats.lowKickRatio + stats.heavyRatio >= 0.35 &&
      stats.topSeq !== null &&
      stats.topSeq.from !== stats.topSeq.to;

    if (stats.sampleSize < 2 && stats.playerBlockRate < 0.22) {
      patternLabel = 'Gathering Data';
    } else if (stats.playerBlockRate >= 0.28) {
      patternLabel = 'High Guard / Turtle';
    } else if (stats.lightRatio >= 0.55) {
      patternLabel = 'Light Punch Spam';
    } else if (stats.heavyRatio >= 0.45) {
      patternLabel = 'Heavy Strike Focus';
    } else if (alternatesPunchKick) {
      patternLabel = 'Punch–Kick Alternation';
    } else if (stats.lowKickRatio >= 0.3) {
      patternLabel = 'Low Kick Pressure';
    } else if (this.playerDodgeCount >= 4) {
      patternLabel = 'Evasive Footwork';
    }

    const calculationText =
      stats.sampleSize === 0
        ? '0% (0 strikes observed)'
        : `0.35×${sampleCoveragePct} + 0.35×${patternStrengthPct} + 0.30×${roundMaturityPct} = ${level}%`;

    return {
      level,
      phaseLabel,
      patternLabel,
      breakdown: {
        sampleCoveragePct,
        patternStrengthPct,
        roundMaturityPct,
        formulaNote:
          '0.35×Samples(n/20) + 0.35×Pattern/Seq + 0.30×RoundPhase (0% until strikes observed)',
        calculationText,
      },
    };
  }

  private updateRoundStrategySnapshot(
    round: number,
    strategy: string,
    stats: ReturnType<AdaptiveFighterAI['getPatternStats']>
  ) {
    const meta = this.computeAdaptationMetrics(stats, round);
    this.roundSnapshots.set(round, {
      round,
      phaseLabel: meta.phaseLabel,
      adaptationPct: meta.level,
      primaryStrategy: strategy,
      detectedPattern: meta.patternLabel,
      blockProbPct: Math.round(this.lastEffectiveBlockProb * 100),
      dodgeProbPct: Math.round(this.lastEffectiveDodgeProb * 100),
      counterProbPct: Math.round(this.lastEffectiveCounterProb * 100),
    });
  }

  private pickVariedOpener(
    distance: number,
    lowHealthRage: boolean,
    stats: ReturnType<AdaptiveFighterAI['getPatternStats']>,
    adaptWeight: number
  ): AttackKind {
    if (stats.playerBlockRate >= 0.26 * (1.15 - adaptWeight * 0.25)) {
      if (distance <= 1.68 && this.lastAttackUsed !== 'grab') return 'grab';
      if (distance <= 2.25 && this.lastAttackUsed !== 'left_kick') return 'left_kick';
    }

    const candidates: AttackKind[] = [];
    if (distance <= 1.62) {
      candidates.push('light_punch', 'left_kick', 'grab', 'heavy_punch');
    } else if (distance <= 2.15) {
      candidates.push('light_punch', 'left_kick', 'heavy_punch');
    } else {
      candidates.push('right_kick', 'heavy_punch', 'left_kick');
    }

    const filtered = candidates.filter((c) => c !== this.lastAttackUsed);
    const pool = filtered.length > 0 ? filtered : candidates;

    if (stats.avgAttackInterval < 0.85 && pool.includes('light_punch') && this.rng() < 0.5) {
      return 'light_punch';
    }
    if (lowHealthRage && pool.includes('heavy_punch') && this.rng() < 0.4) {
      return 'heavy_punch';
    }
    return pool[Math.floor(this.rng() * pool.length)];
  }

  private buildComboChain(opener: AttackKind, maxDepth: number, round: number): AttackKind[] {
    if (opener === 'grab') return ['grab'];
    const chain: AttackKind[] = [opener];
    const effectiveDepth = Math.min(4, maxDepth + (round >= 3 ? 1 : 0));

    let cur: AttackKind = opener;
    while (chain.length < effectiveDepth) {
      const nextList: AttackKind[] | undefined = MOVE_DATA[cur]?.nextCombo;
      if (!nextList || nextList.length === 0) break;
      const finisherOpt = nextList.includes('combo_finisher');
      const pick: AttackKind =
        chain.length >= 2 && finisherOpt && round >= 2
          ? 'combo_finisher'
          : nextList[Math.floor(this.rng() * nextList.length)];
      chain.push(pick);
      cur = pick;
    }
    return chain;
  }

  update(ctx: AIContextInput): AIDecision {
    this.lastDifficulty = ctx.difficulty;
    this.observePlayer(ctx);

    const profile = AI_DIFFICULTY_PROFILES[ctx.difficulty];
    const stats = this.getPatternStats();
    const roundScale = ctx.round === 1 ? 0.35 : ctx.round === 2 ? 0.75 : 1.0;
    const adaptWeight = profile.adaptAuthority * roundScale * Math.min(1, stats.sampleSize / 8);

    // Continuously compute live adapted defensive/counter probabilities from recorded data
    const seqAnticipationBoost =
      stats.sequenceRepeatCount >= 2 ? Math.min(0.18, (stats.sequenceRepeatCount - 1) * 0.04) * adaptWeight : 0;
    const lightBlockBoost = Math.max(0, stats.lightRatio - 0.2) * 0.72 * adaptWeight;
    const heavyDodgeBoost = Math.max(0, stats.heavyRatio - 0.2) * 0.68 * adaptWeight;
    const counterBoost =
      (stats.lightRatio >= 0.4 || stats.heavyRatio >= 0.4 ? 0.24 : 0.1) * adaptWeight;

    this.lastEffectiveBlockProb = Math.min(
      0.94,
      profile.baseBlock + lightBlockBoost + seqAnticipationBoost
    );
    this.lastEffectiveDodgeProb = Math.min(
      0.9,
      profile.baseDodge + heavyDodgeBoost + seqAnticipationBoost * 0.7
    );
    this.lastEffectiveCounterProb = Math.min(0.96, profile.baseCounter + counterBoost);

    const currentPattern = this.computeAdaptationMetrics(stats, ctx.round).patternLabel;
    const lowHealthRage = ctx.aiHealthRatio < 0.35;
    const aggression = Math.min(
      0.96,
      profile.aggressionBase + (ctx.round - 1) * 0.08 + (lowHealthRage ? 0.16 : 0)
    );

    this.thinkTimer -= ctx.dt;
    if (this.blockHoldTimer > 0) {
      this.blockHoldTimer = Math.max(0, this.blockHoldTimer - ctx.dt);
    }

    // 1. Counterattack window opened after AI block / perfect block / dodge
    if (ctx.aiCanCounter && !ctx.aiBusy) {
      this.aiCounterOpportunities++;
      if (this.rng() < this.lastEffectiveCounterProb) {
        this.aiCountersExecuted++;
        this.state = 'counter_strike';
        this.comboQueue = [];
        this.lastAttackUsed = 'counter';
        this.logDecision(
          ctx.elapsed,
          ctx.round,
          currentPattern,
          'Counter Strike',
          'counter',
          stats.lightRatio >= 0.4
            ? `Punishing light spam (${Math.round(stats.lightRatio * 100)}%) after guard`
            : `Countering open frame (${Math.round(this.lastEffectiveCounterProb * 100)}% prob)`
        );
        this.updateRoundStrategySnapshot(ctx.round, 'Counterstrike', stats);
        return {
          moveX: 0,
          moveZ: 1,
          action: 'counter',
          holdBlock: false,
          strategyLabel: 'Counterstrike',
        };
      }
    }

    // 2. Data-driven reactive defense against incoming player attacks
    if (
      ctx.playerIsAttacking &&
      !ctx.aiBusy &&
      ctx.distance < 2.9 &&
      this.thinkTimer <= profile.thinkInterval * 0.65
    ) {
      const threatSig = `${ctx.round}:${this.totalPlayerAttacks}:${ctx.playerMove}`;
      if (threatSig !== this.lastThreatSignature) {
        this.lastThreatSignature = threatSig;
        this.aiIncomingThreats++;
      }
      const playerAtk = ctx.playerMove as AttackKind;
      const isLight = playerAtk === 'light_punch' || playerAtk === 'light_punch_2';
      const isHeavy =
        playerAtk === 'heavy_punch' ||
        playerAtk === 'right_kick' ||
        playerAtk === 'combo_finisher' ||
        playerAtk === 'finisher';
      const isLow = playerAtk === 'left_kick';
      const isGrab = playerAtk === 'grab';

      const prevRecorded =
        this.recentAttacks.length >= 2
          ? this.recentAttacks[this.recentAttacks.length - 2].kind
          : null;
      const sequenceMatched =
        Boolean(stats.topSeq && stats.topSeq.count >= 2 && prevRecorded === stats.topSeq.from);

      // If player winds up a predictable heavy attack: interrupt or evade!
      if (isHeavy && stats.heavyRatio >= 0.28 && adaptWeight > 0.2) {
        if (ctx.distance <= 1.98 && ctx.playerMoveTime < 0.11 && this.rng() < 0.36 * adaptWeight) {
          this.aiInterruptsPerformed++;
          this.state = 'interrupt_strike';
          this.lastAttackUsed = 'light_punch';
          this.thinkTimer = profile.thinkInterval;
          this.logDecision(
            ctx.elapsed,
            ctx.round,
            currentPattern,
            'Interrupt Jab',
            'interrupt',
            `Fast check into heavy startup (${Math.round(stats.heavyRatio * 100)}% heavy rate)`
          );
          this.updateRoundStrategySnapshot(ctx.round, 'Interrupting Heavy', stats);
          return {
            moveX: 0,
            moveZ: 1,
            action: 'light_punch',
            holdBlock: false,
            strategyLabel: 'Interrupting Heavy',
          };
        }

        if (ctx.aiStamina >= 16 && this.rng() < this.lastEffectiveDodgeProb) {
          this.aiDodgesPerformed++;
          this.lastDefenseUsed = 'dodge';
          this.state = 'evade_dodge';
          this.strafeSign = this.rng() > 0.5 ? 1 : -1;
          this.thinkTimer = profile.thinkInterval;
          this.logDecision(
            ctx.elapsed,
            ctx.round,
            currentPattern,
            'Evade Dodge',
            'dodge',
            `Heavy evasion (${Math.round(stats.heavyRatio * 100)}% heavy rate · ${Math.round(this.lastEffectiveDodgeProb * 100)}% prob)`
          );
          this.updateRoundStrategySnapshot(ctx.round, 'Read: Evade Heavy', stats);
          return {
            moveX: this.strafeSign,
            moveZ: -0.5,
            action: 'dodge',
            holdBlock: false,
            strategyLabel: 'Read: Evade Heavy',
          };
        }
      }

      // Against Grabs: Dodge (blocks fail against grabs!)
      if (isGrab && ctx.aiStamina >= 15 && this.rng() < Math.min(0.92, this.lastEffectiveDodgeProb + 0.25)) {
        this.aiDodgesPerformed++;
        this.lastDefenseUsed = 'dodge';
        this.state = 'evade_dodge';
        this.thinkTimer = profile.thinkInterval;
        this.logDecision(
          ctx.elapsed,
          ctx.round,
          currentPattern,
          'Evade Grab',
          'dodge',
          'Dodging close-range throw'
        );
        this.updateRoundStrategySnapshot(ctx.round, 'Evade Grab', stats);
        return {
          moveX: this.rng() > 0.5 ? 1 : -1,
          moveZ: -1,
          action: 'dodge',
          holdBlock: false,
          strategyLabel: 'Evade Grab',
        };
      }

      // Rotate defense for alternating Punch-Kick mixups or heavy light-spam
      const preferDodgeForVariety =
        this.lastDefenseUsed === 'block' &&
        (stats.lightRatio >= 0.45 || (isLow && stats.lowKickRatio >= 0.22)) &&
        ctx.aiStamina >= 18;

      const roll = this.rng();
      if (preferDodgeForVariety && roll < this.lastEffectiveDodgeProb * 0.85) {
        this.aiDodgesPerformed++;
        this.lastDefenseUsed = 'dodge';
        this.state = 'evade_dodge';
        this.strafeSign = this.rng() > 0.5 ? 1 : -1;
        this.thinkTimer = profile.thinkInterval;
        this.logDecision(
          ctx.elapsed,
          ctx.round,
          currentPattern,
          'Varied Sidestep',
          'dodge',
          sequenceMatched
            ? `Predicted follow-up in ${stats.topSequenceLabel}`
            : `Rotating evade (${Math.round(stats.lightRatio * 100)}% light / ${Math.round(stats.lowKickRatio * 100)}% low kick)`
        );
        this.updateRoundStrategySnapshot(ctx.round, 'Varied Evade', stats);
        return {
          moveX: this.strafeSign,
          moveZ: -0.4,
          action: 'dodge',
          holdBlock: false,
          strategyLabel: 'Varied Evade',
        };
      }

      if (roll < this.lastEffectiveBlockProb) {
        this.aiBlocksPerformed++;
        this.lastDefenseUsed = 'block';
        this.state = 'guard';
        this.blockHoldTimer = stats.lightRatio >= 0.42 || sequenceMatched ? 0.42 : 0.3;
        this.thinkTimer = profile.thinkInterval;
        this.logDecision(
          ctx.elapsed,
          ctx.round,
          currentPattern,
          'Adaptive Block',
          'block',
          sequenceMatched
            ? `Anticipating sequence: ${stats.topSequenceLabel}`
            : isLight && stats.lightRatio >= 0.35
            ? `Light rate ${Math.round(stats.lightRatio * 100)}% → Block prob ${Math.round(this.lastEffectiveBlockProb * 100)}%`
            : `Guard raised (${Math.round(this.lastEffectiveBlockProb * 100)}% prob)`
        );
        const label = stats.lightRatio >= 0.4 ? 'Read: Guard Lights' : 'Active Guard';
        this.updateRoundStrategySnapshot(ctx.round, label, stats);
        return {
          moveX: 0,
          moveZ: 0,
          action: 'block',
          holdBlock: true,
          strategyLabel: label,
        };
      } else if (
        ctx.aiStamina >= 16 &&
        roll < this.lastEffectiveBlockProb + this.lastEffectiveDodgeProb * 0.55
      ) {
        this.aiDodgesPerformed++;
        this.lastDefenseUsed = 'dodge';
        this.state = 'evade_dodge';
        this.strafeSign = this.rng() > 0.5 ? 1 : -1;
        this.thinkTimer = profile.thinkInterval;
        this.logDecision(
          ctx.elapsed,
          ctx.round,
          currentPattern,
          'Evade Dodge',
          'dodge',
          'Sidestepping incoming strike'
        );
        this.updateRoundStrategySnapshot(ctx.round, 'Evasive Sidestep', stats);
        return {
          moveX: this.strafeSign,
          moveZ: -0.45,
          action: 'dodge',
          holdBlock: false,
          strategyLabel: 'Evasive Sidestep',
        };
      }
    }

    // 3. Execute queued combo chain
    if (this.comboQueue.length > 0 && ctx.aiStamina >= 8) {
      const nextMove = this.comboQueue[0];
      if (!ctx.aiBusy || ctx.aiMove in MOVE_DATA) {
        this.comboQueue.shift();
        this.lastAttackUsed = nextMove;
        return {
          moveX: 0,
          moveZ: ctx.distance > 1.7 ? 1 : 0,
          action: nextMove,
          holdBlock: false,
          strategyLabel: lowHealthRage ? 'Desperation Combo' : 'Combo Pressure',
        };
      }
    }

    // 4. Periodic FSM strategic evaluation
    if (this.thinkTimer <= 0) {
      this.thinkTimer = profile.thinkInterval * (0.88 + this.rng() * 0.24);

      if (ctx.aiStamina < 15) {
        this.state = 'retreat_recover';
        this.strafeSign = this.rng() > 0.5 ? 1 : -1;
      } else if (
        ctx.playerInRecovery &&
        ctx.distance < 2.75 &&
        this.rng() < Math.min(0.95, profile.whiffPunishBase + 0.22 * adaptWeight)
      ) {
        this.state = 'whiff_punish';
      } else if (
        ctx.playerIsBlocking &&
        ctx.distance <= 1.85 &&
        stats.playerBlockRate >= 0.22 &&
        this.rng() < 0.45 + 0.4 * adaptWeight
      ) {
        this.state = 'guard_break_grab';
      } else if (
        ctx.aiMeter >= 100 &&
        ctx.playerHealthRatio <= 0.35 &&
        ctx.distance < 3.0 &&
        this.rng() < (ctx.difficulty === 'easy' ? 0.35 : 0.82)
      ) {
        this.state = 'special_burst';
      } else if (
        ctx.aiMeter >= 55 &&
        ctx.aiSpecialCooldown <= 0 &&
        ctx.distance < 2.65 &&
        (lowHealthRage || ctx.round >= 2) &&
        this.rng() < 0.44
      ) {
        this.state = 'special_burst';
      } else if (ctx.distance > 2.35) {
        this.state = 'approach';
      } else if (this.rng() < aggression) {
        this.state = 'pressure_combo';
      } else {
        this.state = 'space_control';
        this.strafeSign = this.rng() > 0.5 ? 1 : -1;
      }
    }

    if (this.blockHoldTimer > 0) {
      return {
        moveX: 0,
        moveZ: 0,
        action: 'block',
        holdBlock: true,
        strategyLabel: 'Holding Guard',
      };
    }

    switch (this.state) {
      case 'guard_break_grab': {
        if (!ctx.aiBusy && ctx.distance <= 1.75) {
          this.lastAttackUsed = 'grab';
          this.state = 'space_control';
          this.logDecision(
            ctx.elapsed,
            ctx.round,
            currentPattern,
            'Guard-Break Throw',
            'grab',
            `Player block rate ${Math.round(stats.playerBlockRate * 100)}% — breaking guard`
          );
          this.updateRoundStrategySnapshot(ctx.round, 'Guard Break Throw', stats);
          return {
            moveX: 0,
            moveZ: 1,
            action: 'grab',
            holdBlock: false,
            strategyLabel: 'Guard Break Throw',
          };
        }
        return {
          moveX: 0,
          moveZ: 1,
          action: 'none',
          holdBlock: false,
          strategyLabel: 'Closing for Throw',
        };
      }

      case 'special_burst': {
        if (!ctx.aiBusy) {
          const useFinisher = ctx.aiMeter >= 100 && ctx.playerHealthRatio <= 0.35;
          if (!useFinisher && ctx.aiSpecialCooldown > 0) {
            this.state = 'pressure_combo';
            return { moveX: 0, moveZ: 1, action: 'none', holdBlock: false, strategyLabel: 'Closing' };
          }
          const move: AttackKind = useFinisher ? 'finisher' : 'special';
          this.lastAttackUsed = move;
          this.state = 'space_control';
          this.logDecision(
            ctx.elapsed,
            ctx.round,
            currentPattern,
            useFinisher ? 'Finisher' : 'Special Surge',
            'attack',
            useFinisher ? 'Opponent low HP with full meter' : 'High meter pressure burst'
          );
          this.updateRoundStrategySnapshot(ctx.round, useFinisher ? 'Shadow Finisher' : 'Special Surge', stats);
          return {
            moveX: 0,
            moveZ: 1,
            action: move,
            holdBlock: false,
            strategyLabel: useFinisher ? 'Shadow Finisher' : 'Special Surge',
          };
        }
        return { moveX: 0, moveZ: 1, action: 'none', holdBlock: false, strategyLabel: 'Closing In' };
      }

      case 'whiff_punish': {
        if (!ctx.aiBusy && ctx.distance <= 2.55) {
          const punish: AttackKind = ctx.distance > 2.05 ? 'right_kick' : 'heavy_punch';
          this.comboQueue = this.buildComboChain(punish, profile.comboDepth, ctx.round);
          const first = this.comboQueue.shift()!;
          this.lastAttackUsed = first;
          this.state = 'space_control';
          this.logDecision(
            ctx.elapsed,
            ctx.round,
            currentPattern,
            'Whiff Punish',
            'attack',
            'Punishing player attack recovery frames'
          );
          this.updateRoundStrategySnapshot(ctx.round, 'Whiff Punish', stats);
          return {
            moveX: 0,
            moveZ: 1,
            action: first,
            holdBlock: false,
            strategyLabel: 'Whiff Punish',
          };
        }
        return { moveX: 0, moveZ: 1, action: 'none', holdBlock: false, strategyLabel: 'Whiff Punish' };
      }

      case 'pressure_combo': {
        if (!ctx.aiBusy && ctx.distance <= 2.4) {
          const opener = this.pickVariedOpener(ctx.distance, lowHealthRage, stats, adaptWeight);
          this.comboQueue = this.buildComboChain(opener, profile.comboDepth, ctx.round);
          const first = this.comboQueue.shift()!;
          this.lastAttackUsed = first;
          this.state = 'space_control';
          if (opener === 'left_kick' && stats.playerBlockRate >= 0.25) {
            this.logDecision(
              ctx.elapsed,
              ctx.round,
              currentPattern,
              'Low Kick Mixup',
              'attack',
              `Targeting guard habit (${Math.round(stats.playerBlockRate * 100)}% block rate)`
            );
          } else if (opener === 'grab') {
            this.logDecision(
              ctx.elapsed,
              ctx.round,
              currentPattern,
              'Throw Opener',
              'grab',
              `Breaking frequent guard (${Math.round(stats.playerBlockRate * 100)}%)`
            );
          }
          const strat = lowHealthRage ? 'Fury Assault' : 'Combo Offense';
          this.updateRoundStrategySnapshot(ctx.round, strat, stats);
          return {
            moveX: 0,
            moveZ: 1,
            action: first,
            holdBlock: false,
            strategyLabel: strat,
          };
        }
        return {
          moveX: this.strafeSign * 0.35,
          moveZ: 1,
          action: 'none',
          holdBlock: false,
          strategyLabel: 'Pressuring',
        };
      }

      case 'retreat_recover': {
        return {
          moveX: this.strafeSign * 0.85,
          moveZ: ctx.distance < 3.4 ? -1 : 0,
          action: 'none',
          holdBlock: false,
          strategyLabel: 'Stamina Recovery',
        };
      }

      case 'space_control': {
        const desired =
          stats.preferredDistance < 1.9 && stats.avgAttackInterval < 0.9 && adaptWeight > 0.3
            ? 2.3
            : lowHealthRage
            ? 1.75
            : 2.05;
        const moveZ = ctx.distance > desired + 0.35 ? 0.72 : ctx.distance < desired - 0.35 ? -0.68 : 0;
        const label =
          this.computeAdaptationMetrics(stats, ctx.round).level > 25
            ? `Read: ${currentPattern}`
            : 'Footwork & Spacing';
        this.updateRoundStrategySnapshot(ctx.round, label, stats);
        return {
          moveX: this.strafeSign * 0.82,
          moveZ,
          action: 'none',
          holdBlock: false,
          strategyLabel: label,
        };
      }

      case 'approach':
      default: {
        const label = lowHealthRage ? 'Aggressive Rush' : 'Advancing';
        this.updateRoundStrategySnapshot(ctx.round, label, stats);
        return {
          moveX: this.strafeSign * 0.25,
          moveZ: ctx.distance > 1.72 ? 1 : 0,
          action: 'none',
          holdBlock: false,
          strategyLabel: label,
        };
      }
    }
  }

  public getInterruptCount(): number {
    return this.aiInterruptsPerformed;
  }

  public getMostCommonPlayerAttackLabel(eventSystem?: CombatEventSystem): string {
    if (eventSystem) {
      return eventSystem.computeAttackDistribution('hero').mostCommonLabel;
    }
    if (this.totalPlayerAttacks === 0) return 'None';
    let topKind: AttackKind | null = null;
    let topCount = 0;
    for (const [k, cnt] of this.totalAttackKindCounts.entries()) {
      if (cnt > topCount) {
        topCount = cnt;
        topKind = k;
      }
    }
    if (!topKind) return 'None';
    const pct = Math.min(100, Math.round((topCount / this.totalPlayerAttacks) * 100));
    return `${MOVE_DATA[topKind].label} (${pct}%)`;
  }

  public getStrategyEvolutionSummary(): string {
    const snapshots = Array.from(this.roundSnapshots.values()).sort((a, b) => a.round - b.round);
    if (snapshots.length === 0) return 'Default guard';
    return snapshots
      .map((rs) => `R${rs.round}: ${rs.primaryStrategy} (${rs.blockProbPct}% Blk)`)
      .join(' → ');
  }

  private buildFallbackDistribution(): AttackDistributionEntry[] {
    const total = this.totalPlayerAttacks;
    const dist: AttackDistributionEntry[] = [];
    for (const k of ALL_ATTACK_TYPES) {
      const count = this.totalAttackKindCounts.get(k) ?? 0;
      if (CORE_ATTACK_TYPES.includes(k) || count > 0) {
        dist.push({
          attackType: k,
          label: MOVE_DATA[k].label,
          count,
          pct: total > 0 ? Math.min(100, Math.round((count / total) * 100)) : 0,
        });
      }
    }
    dist.sort((a, b) => b.count - a.count);
    return dist;
  }

  public getTelemetry(round: number, eventSystem?: CombatEventSystem): AITestingTelemetry {
    const stats = this.getPatternStats();
    const meta = this.computeAdaptationMetrics(stats, round);
    const pred = this.computePrediction(stats);
    const profile = AI_DIFFICULTY_PROFILES[this.lastDifficulty];
    const roundStrategies = Array.from(this.roundSnapshots.values()).sort((a, b) => a.round - b.round);

    const resolvedDecisions = this.decisionSuccessCount + this.decisionFailureCount;

    if (eventSystem) {
      const heroStats = eventSystem.computeFighterStats('hero');
      const rivalStats = eventSystem.computeFighterStats('rival');
      const distInfo = eventSystem.computeAttackDistribution('hero');

      const incomingThreats = Math.max(
        this.aiIncomingThreats,
        rivalStats.blockAttempts + rivalStats.dodgeAttempts
      );
      const blocksAttempted = rivalStats.blockAttempts;
      const dodgesAttempted = rivalStats.dodgeAttempts;
      const counterAttempts = rivalStats.counterAttempts;
      const countersLanded = Math.min(counterAttempts, rivalStats.countersLanded);

      const combinedDefenseSuccess = rivalStats.blocksSuccess + rivalStats.successfulDodges;
      const combinedDefenseAttempts = rivalStats.blockAttempts + rivalStats.dodgeAttempts;

      return {
        adaptationLevel: meta.level,
        adaptationPhaseLabel: meta.phaseLabel,
        adaptationBreakdown: meta.breakdown,

        detectedPatternLabel: meta.patternLabel,
        mostCommonPlayerAttack: distInfo.mostCommonLabel,
        strategyEvolutionSummary: this.getStrategyEvolutionSummary(),
        topSequenceLabel: stats.topSequenceLabel,
        sequenceRepeatCount: stats.sequenceRepeatCount,
        preferredDistance: Number(stats.preferredDistance.toFixed(2)),
        avgAttackInterval: Number(stats.avgAttackInterval.toFixed(2)),
        playerBlockRatePct: Math.round(stats.playerBlockRate * 100),
        playerDodgeCount: heroStats.dodgeAttempts,
        playerSuccessRatePct: heroStats.accuracyPct,
        successfulPlayerAttacks: heroStats.hitsLanded,
        totalPlayerAttacks: heroStats.attacksAttempted,
        attackDistribution: distInfo.distribution,

        predictedNextAttackLabel: pred.predictedNextAttackLabel,
        predictedNextConfidencePct: pred.predictedNextConfidencePct,
        predictedIntentLabel: pred.predictedIntentLabel,

        beforeAfter: {
          baselineBlockProbPct: Math.round(profile.baseBlock * 100),
          currentBlockProbPct: Math.round(this.lastEffectiveBlockProb * 100),
          baselineDodgeProbPct: Math.round(profile.baseDodge * 100),
          currentDodgeProbPct: Math.round(this.lastEffectiveDodgeProb * 100),
          baselineCounterProbPct: Math.round(profile.baseCounter * 100),
          currentCounterProbPct: Math.round(this.lastEffectiveCounterProb * 100),
        },
        roundStrategies,

        aiIncomingThreats: incomingThreats,
        aiBlocksPerformed: blocksAttempted,
        aiBlocksSucceeded: rivalStats.blocksSuccess,
        aiBlocksFailed: rivalStats.blockFailed,
        aiBlockAttemptPct: computeBoundedPct(blocksAttempted, incomingThreats),
        aiBlockSuccessPct: rivalStats.blockSuccessPct,

        aiDodgesPerformed: dodgesAttempted,
        aiDodgesSucceeded: rivalStats.successfulDodges,
        aiDodgesFailed: rivalStats.failedDodges,
        aiDodgeAttemptPct: computeBoundedPct(dodgesAttempted, incomingThreats),
        aiDodgeSuccessPct: rivalStats.dodgeSuccessPct,

        aiCountersExecuted: counterAttempts,
        aiCountersLanded: countersLanded,
        aiCounterAttemptPct: computeBoundedPct(
          counterAttempts,
          Math.max(this.aiCounterOpportunities, counterAttempts)
        ),
        aiCounterSuccessPct: rivalStats.counterSuccessPct,

        aiDefenseCombinedPct: computeBoundedPct(combinedDefenseSuccess, combinedDefenseAttempts),
        decisionSuccessCount: this.decisionSuccessCount,
        decisionFailureCount: this.decisionFailureCount,
        decisionSuccessRatePct: computeBoundedPct(this.decisionSuccessCount, resolvedDecisions),
        recentDecisions: this.recentDecisions.map((d) => ({
          ...d,
          prevProbs: { ...d.prevProbs },
          newProbs: { ...d.newProbs },
        })),
      };
    }

    // Fallback when invoked standalone without CombatEventSystem
    const blockAttempts = this.aiBlocksSucceeded + this.aiBlocksFailed;
    const dodgeAttempts = this.aiDodgesSucceeded + this.aiDodgesFailed;
    const boundedCountersLanded = Math.min(this.aiCountersExecuted, this.aiCountersLanded);
    const combinedDefenseDenom = blockAttempts + dodgeAttempts;

    return {
      adaptationLevel: meta.level,
      adaptationPhaseLabel: meta.phaseLabel,
      adaptationBreakdown: meta.breakdown,

      detectedPatternLabel: meta.patternLabel,
      mostCommonPlayerAttack: this.getMostCommonPlayerAttackLabel(),
      strategyEvolutionSummary: this.getStrategyEvolutionSummary(),
      topSequenceLabel: stats.topSequenceLabel,
      sequenceRepeatCount: stats.sequenceRepeatCount,
      preferredDistance: Number(stats.preferredDistance.toFixed(2)),
      avgAttackInterval: Number(stats.avgAttackInterval.toFixed(2)),
      playerBlockRatePct: Math.round(stats.playerBlockRate * 100),
      playerDodgeCount: this.playerDodgeCount,
      playerSuccessRatePct: computeBoundedPct(this.successfulPlayerAttacks, this.totalPlayerAttacks),
      successfulPlayerAttacks: this.successfulPlayerAttacks,
      totalPlayerAttacks: this.totalPlayerAttacks,
      attackDistribution: this.buildFallbackDistribution(),

      predictedNextAttackLabel: pred.predictedNextAttackLabel,
      predictedNextConfidencePct: pred.predictedNextConfidencePct,
      predictedIntentLabel: pred.predictedIntentLabel,

      beforeAfter: {
        baselineBlockProbPct: Math.round(profile.baseBlock * 100),
        currentBlockProbPct: Math.round(this.lastEffectiveBlockProb * 100),
        baselineDodgeProbPct: Math.round(profile.baseDodge * 100),
        currentDodgeProbPct: Math.round(this.lastEffectiveDodgeProb * 100),
        baselineCounterProbPct: Math.round(profile.baseCounter * 100),
        currentCounterProbPct: Math.round(this.lastEffectiveCounterProb * 100),
      },
      roundStrategies,

      aiIncomingThreats: this.aiIncomingThreats,
      aiBlocksPerformed: blockAttempts,
      aiBlocksSucceeded: this.aiBlocksSucceeded,
      aiBlocksFailed: this.aiBlocksFailed,
      aiBlockAttemptPct: computeBoundedPct(
        this.aiBlocksPerformed,
        Math.max(this.aiIncomingThreats, this.aiBlocksPerformed)
      ),
      aiBlockSuccessPct: computeBoundedPct(this.aiBlocksSucceeded, blockAttempts),

      aiDodgesPerformed: dodgeAttempts,
      aiDodgesSucceeded: this.aiDodgesSucceeded,
      aiDodgesFailed: this.aiDodgesFailed,
      aiDodgeAttemptPct: computeBoundedPct(
        this.aiDodgesPerformed,
        Math.max(this.aiIncomingThreats, this.aiDodgesPerformed)
      ),
      aiDodgeSuccessPct: computeBoundedPct(this.aiDodgesSucceeded, dodgeAttempts),

      aiCountersExecuted: this.aiCountersExecuted,
      aiCountersLanded: boundedCountersLanded,
      aiCounterAttemptPct: computeBoundedPct(
        this.aiCountersExecuted,
        Math.max(this.aiCounterOpportunities, this.aiCountersExecuted)
      ),
      aiCounterSuccessPct: computeBoundedPct(boundedCountersLanded, this.aiCountersExecuted),

      aiDefenseCombinedPct: computeBoundedPct(
        this.aiBlocksSucceeded + this.aiDodgesSucceeded,
        combinedDefenseDenom
      ),
      decisionSuccessCount: this.decisionSuccessCount,
      decisionFailureCount: this.decisionFailureCount,
      decisionSuccessRatePct: computeBoundedPct(this.decisionSuccessCount, resolvedDecisions),
      recentDecisions: this.recentDecisions.map((d) => ({
        ...d,
        prevProbs: { ...d.prevProbs },
        newProbs: { ...d.newProbs },
      })),
    };
  }
}
