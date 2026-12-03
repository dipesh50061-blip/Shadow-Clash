import {
  AIDecisionLogEntry,
  AITestingTelemetry,
  AttackDistributionEntry,
  AttackKind,
  Difficulty,
  MOVE_DATA,
  MoveType,
} from './types';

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
  adaptAuthority: number; // How strongly data shifts decisions
}

const PROFILES: Record<Difficulty, DifficultyProfile> = {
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
  private state: AIState = 'approach';
  private thinkTimer = 0;
  private strafeSign = 1;
  private blockHoldTimer = 0;
  private comboQueue: AttackKind[] = [];
  private lastAttackUsed: AttackKind | null = null;
  private lastDefenseUsed: 'block' | 'dodge' = 'block';

  // Persistent Match Memory (Retained across Round 1 -> Round 2 -> Round 3!)
  private recentAttacks: PlayerAttackRecord[] = [];
  private totalPlayerAttacks = 0;
  private successfulPlayerAttacks = 0;
  private playerBlockSamples = 0;
  private playerObservationSamples = 0;
  private playerDodgeCount = 0;
  private lastRecordedPlayerMove: MoveType = 'idle';
  private lastRecordedPlayerTime = 0;
  private lastAttackTimestamp = -1;
  private attackIntervals: number[] = [];

  // AI Performance Metrics
  private aiIncomingThreats = 0;
  private aiBlocksPerformed = 0;
  private aiDodgesPerformed = 0;
  private aiCounterOpportunities = 0;
  private aiCountersExecuted = 0;

  private recentDecisions: AIDecisionLogEntry[] = [];
  private lastLoggedReason = '';

  /**
   * Resets only transient per-round combat state while PRESERVING accumulated AI memory
   * across Round 1, Round 2, and Round 3!
   */
  resetRound() {
    this.state = 'approach';
    this.thinkTimer = 0.22;
    this.blockHoldTimer = 0;
    this.comboQueue = [];
    this.lastAttackUsed = null;
    this.lastRecordedPlayerMove = 'idle';
    this.lastRecordedPlayerTime = 0;
  }

  /**
   * Full match memory reset (called only when starting a brand new match).
   */
  resetMatch() {
    this.resetRound();
    this.recentAttacks = [];
    this.totalPlayerAttacks = 0;
    this.successfulPlayerAttacks = 0;
    this.playerBlockSamples = 0;
    this.playerObservationSamples = 0;
    this.playerDodgeCount = 0;
    this.lastAttackTimestamp = -1;
    this.attackIntervals = [];
    this.aiIncomingThreats = 0;
    this.aiBlocksPerformed = 0;
    this.aiDodgesPerformed = 0;
    this.aiCounterOpportunities = 0;
    this.aiCountersExecuted = 0;
    this.recentDecisions = [];
    this.lastLoggedReason = '';
  }

  private logDecision(elapsed: number, round: number, decision: string, reason: string) {
    const key = `${decision}:${reason}`;
    if (key === this.lastLoggedReason) return;
    this.lastLoggedReason = key;
    this.recentDecisions.unshift({
      timestamp: Number(elapsed.toFixed(1)),
      round,
      decision,
      reason,
    });
    if (this.recentDecisions.length > 6) {
      this.recentDecisions.pop();
    }
  }

  /**
   * Called by the combat engine whenever a player attack resolves (hit, blocked, dodged, or missed).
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

  private observePlayer(ctx: AIContextInput) {
    // Sample player blocking & dodging frequency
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

    for (const r of this.recentAttacks) {
      distSum += r.distance;
      if (r.kind === 'light_punch' || r.kind === 'light_punch_2') lightCount++;
      else if (r.kind === 'heavy_punch' || r.kind === 'right_kick' || r.kind === 'combo_finisher' || r.kind === 'jump_kick') heavyCount++;
      else if (r.kind === 'left_kick') lowKickCount++;
      else if (r.kind === 'grab') grabCount++;
      else if (r.kind === 'special' || r.kind === 'finisher') specialCount++;
    }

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
      preferredDistance,
      avgAttackInterval,
      playerBlockRate,
      playerSuccessRate,
    };
  }

  /**
   * Computes genuine Adaptation Level (0..100%) from recorded sample volume,
   * pattern clarity, and round progression (R1 observe -> R2 adapt -> R3 exploit).
   */
  private computeAdaptationMetrics(
    stats: ReturnType<AdaptiveFighterAI['getPatternStats']>,
    round: number
  ): { level: number; phaseLabel: string; patternLabel: string } {
    const sampleCoverage = Math.min(1, stats.sampleSize / 12);
    const roundCap = round === 1 ? 0.42 : round === 2 ? 0.78 : 1.0;
    const maxTrait = Math.max(
      stats.lightRatio,
      stats.heavyRatio,
      stats.lowKickRatio,
      stats.playerBlockRate * 1.4
    );
    const traitClarity = Math.min(1, Math.max(0.2, maxTrait * 1.5));
    const level = Math.round(sampleCoverage * roundCap * traitClarity * 100);

    const phaseLabel =
      round === 1
        ? 'R1 · Observing'
        : round === 2
        ? 'R2 · Adapting'
        : 'R3 · Exploiting';

    let patternLabel = 'Balanced';
    if (stats.sampleSize < 3 && stats.playerBlockRate < 0.25) {
      patternLabel = 'Gathering Data';
    } else if (stats.playerBlockRate >= 0.28) {
      patternLabel = 'Defensive / High Guard';
    } else if (stats.lightRatio >= 0.42) {
      patternLabel = 'Light Punch Rush';
    } else if (stats.heavyRatio >= 0.35) {
      patternLabel = 'Heavy Strike Focus';
    } else if (stats.lowKickRatio >= 0.3) {
      patternLabel = 'Low Kick Pressure';
    } else if (this.playerDodgeCount >= 4) {
      patternLabel = 'Evasive Footwork';
    }

    return { level, phaseLabel, patternLabel };
  }

  private pickVariedOpener(
    distance: number,
    lowHealthRage: boolean,
    stats: ReturnType<AdaptiveFighterAI['getPatternStats']>,
    adaptWeight: number
  ): AttackKind {
    // If player blocks frequently, prioritize guard-breaking Grab or Low Snap Kick!
    if (stats.playerBlockRate >= 0.26 * (1.15 - adaptWeight * 0.25)) {
      if (distance <= 1.68 && this.lastAttackUsed !== 'grab') {
        return 'grab';
      }
      if (distance <= 2.25 && this.lastAttackUsed !== 'left_kick') {
        return 'left_kick';
      }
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

    // Against heavy rushdown/spam, prefer fast checks
    if (stats.avgAttackInterval < 0.85 && pool.includes('light_punch') && Math.random() < 0.5) {
      return 'light_punch';
    }
    if (lowHealthRage && pool.includes('heavy_punch') && Math.random() < 0.4) {
      return 'heavy_punch';
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private buildComboChain(opener: AttackKind, maxDepth: number, round: number): AttackKind[] {
    if (opener === 'grab') return ['grab'];
    const chain: AttackKind[] = [opener];
    const effectiveDepth = Math.min(4, maxDepth + (round >= 3 ? 1 : 0));

    let cur: AttackKind = opener;
    while (chain.length < effectiveDepth) {
      const nextList: AttackKind[] | undefined = MOVE_DATA[cur]?.nextCombo;
      if (!nextList || nextList.length === 0) break;
      // In Round 2+, prefer combo_finisher at the end of 3+ hit chains
      const finisherOpt = nextList.includes('combo_finisher');
      const pick: AttackKind =
        chain.length >= 2 && finisherOpt && round >= 2
          ? 'combo_finisher'
          : nextList[Math.floor(Math.random() * nextList.length)];
      chain.push(pick);
      cur = pick;
    }
    return chain;
  }

  update(ctx: AIContextInput): AIDecision {
    this.observePlayer(ctx);

    const profile = PROFILES[ctx.difficulty];
    const stats = this.getPatternStats();
    const roundScale = ctx.round === 1 ? 0.35 : ctx.round === 2 ? 0.72 : 1.0;
    const adaptWeight = profile.adaptAuthority * roundScale * Math.min(1, stats.sampleSize / 8);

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
      const counterProb = Math.min(
        0.95,
        profile.baseCounter + (stats.lightRatio >= 0.4 ? 0.22 * adaptWeight : 0)
      );
      if (Math.random() < counterProb) {
        this.aiCountersExecuted++;
        this.state = 'counter_strike';
        this.comboQueue = [];
        this.lastAttackUsed = 'counter';
        this.logDecision(
          ctx.elapsed,
          ctx.round,
          'Counter Strike',
          stats.lightRatio >= 0.4
            ? `Punishing light spam (${Math.round(stats.lightRatio * 100)}%) after guard`
            : 'Open counter window after defense'
        );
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
      this.aiIncomingThreats++;
      const playerAtk = ctx.playerMove as AttackKind;
      const isLight = playerAtk === 'light_punch' || playerAtk === 'light_punch_2';
      const isHeavy =
        playerAtk === 'heavy_punch' ||
        playerAtk === 'right_kick' ||
        playerAtk === 'combo_finisher' ||
        playerAtk === 'finisher';
      const isGrab = playerAtk === 'grab';

      // If player winds up a predictable heavy attack and AI has fast startup ready, interrupt or dodge!
      if (isHeavy && stats.heavyRatio >= 0.3 && adaptWeight > 0.25) {
        const dodgeBoost = Math.min(0.92, profile.baseDodge + 0.36 * adaptWeight);
        // Fast jab interrupt if very close and player is early in heavy startup
        if (ctx.distance <= 1.95 && ctx.playerMoveTime < 0.1 && Math.random() < 0.35 * adaptWeight) {
          this.state = 'interrupt_strike';
          this.lastAttackUsed = 'light_punch';
          this.thinkTimer = profile.thinkInterval;
          this.logDecision(
            ctx.elapsed,
            ctx.round,
            'Interrupt Jab',
            `Interrupting predictable heavy (${Math.round(stats.heavyRatio * 100)}% heavy rate)`
          );
          return {
            moveX: 0,
            moveZ: 1,
            action: 'light_punch',
            holdBlock: false,
            strategyLabel: 'Interrupting Heavy',
          };
        }

        if (ctx.aiStamina >= 16 && Math.random() < dodgeBoost) {
          this.aiDodgesPerformed++;
          this.lastDefenseUsed = 'dodge';
          this.state = 'evade_dodge';
          this.strafeSign = Math.random() > 0.5 ? 1 : -1;
          this.thinkTimer = profile.thinkInterval;
          this.logDecision(
            ctx.elapsed,
            ctx.round,
            'Evade Dodge',
            `Evading heavy strike (${Math.round(stats.heavyRatio * 100)}% heavy rate)`
          );
          return {
            moveX: this.strafeSign,
            moveZ: -0.5,
            action: 'dodge',
            holdBlock: false,
            strategyLabel: 'Read: Evade Heavy',
          };
        }
      }

      // Against Grabs: Dodge or Jump (blocks fail against grabs!)
      if (isGrab && ctx.aiStamina >= 15 && Math.random() < profile.baseDodge + 0.35 * adaptWeight) {
        this.aiDodgesPerformed++;
        this.state = 'evade_dodge';
        this.thinkTimer = profile.thinkInterval;
        this.logDecision(ctx.elapsed, ctx.round, 'Evade Grab', 'Dodging close-range grab attempt');
        return {
          moveX: Math.random() > 0.5 ? 1 : -1,
          moveZ: -1,
          action: 'dodge',
          holdBlock: false,
          strategyLabel: 'Evade Grab',
        };
      }

      // Against Light Punch frequency: raise block probability & rotate defenses
      const lightBlockBoost = isLight ? Math.max(0, stats.lightRatio - 0.25) * 0.85 * adaptWeight : 0;
      const effectiveBlock = Math.min(0.92, profile.baseBlock + lightBlockBoost);
      const effectiveDodge = Math.min(0.86, profile.baseDodge + (isHeavy ? 0.22 * adaptWeight : 0));

      // Rotate defense if AI blocked consecutively while light spam continues (encourages varied defense)
      const preferDodgeForVariety =
        this.lastDefenseUsed === 'block' && stats.lightRatio >= 0.45 && ctx.aiStamina >= 18;

      const roll = Math.random();
      if (preferDodgeForVariety && roll < effectiveDodge * 0.85) {
        this.aiDodgesPerformed++;
        this.lastDefenseUsed = 'dodge';
        this.state = 'evade_dodge';
        this.strafeSign = Math.random() > 0.5 ? 1 : -1;
        this.thinkTimer = profile.thinkInterval;
        this.logDecision(
          ctx.elapsed,
          ctx.round,
          'Varied Sidestep',
          `Rotating evade against ${Math.round(stats.lightRatio * 100)}% light pressure`
        );
        return {
          moveX: this.strafeSign,
          moveZ: -0.4,
          action: 'dodge',
          holdBlock: false,
          strategyLabel: 'Varied Evade',
        };
      }

      if (roll < effectiveBlock) {
        this.aiBlocksPerformed++;
        this.lastDefenseUsed = 'block';
        this.state = 'guard';
        // Hold slightly longer if player frequently chains Jab -> Cross
        this.blockHoldTimer = stats.lightRatio >= 0.42 ? 0.42 : 0.3;
        this.thinkTimer = profile.thinkInterval;
        this.logDecision(
          ctx.elapsed,
          ctx.round,
          'Adaptive Block',
          isLight && stats.lightRatio >= 0.38
            ? `Light punch frequency ${Math.round(stats.lightRatio * 100)}% (${stats.lightCount}/${stats.sampleSize})`
            : 'Defensive guard on incoming strike'
        );
        return {
          moveX: 0,
          moveZ: 0,
          action: 'block',
          holdBlock: true,
          strategyLabel: stats.lightRatio >= 0.4 ? 'Read: Guard Lights' : 'Active Guard',
        };
      } else if (ctx.aiStamina >= 16 && roll < effectiveBlock + effectiveDodge * 0.55) {
        this.aiDodgesPerformed++;
        this.lastDefenseUsed = 'dodge';
        this.state = 'evade_dodge';
        this.strafeSign = Math.random() > 0.5 ? 1 : -1;
        this.thinkTimer = profile.thinkInterval;
        this.logDecision(ctx.elapsed, ctx.round, 'Evade Dodge', 'Sidestepping attack trajectory');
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

    // 4. Periodic FSM strategic evaluation driven by memory
    if (this.thinkTimer <= 0) {
      this.thinkTimer = profile.thinkInterval * (0.88 + Math.random() * 0.24);

      if (ctx.aiStamina < 15) {
        this.state = 'retreat_recover';
        this.strafeSign = Math.random() > 0.5 ? 1 : -1;
      } else if (
        ctx.playerInRecovery &&
        ctx.distance < 2.75 &&
        Math.random() < Math.min(0.95, profile.whiffPunishBase + 0.2 * adaptWeight)
      ) {
        this.state = 'whiff_punish';
      } else if (
        ctx.playerIsBlocking &&
        ctx.distance <= 1.85 &&
        stats.playerBlockRate >= 0.22 &&
        Math.random() < 0.45 + 0.4 * adaptWeight
      ) {
        this.state = 'guard_break_grab';
      } else if (
        ctx.aiMeter >= 100 &&
        ctx.playerHealthRatio <= 0.35 &&
        ctx.distance < 3.0 &&
        Math.random() < (ctx.difficulty === 'easy' ? 0.35 : 0.82)
      ) {
        this.state = 'special_burst';
      } else if (
        ctx.aiMeter >= 55 &&
        ctx.aiSpecialCooldown <= 0 &&
        ctx.distance < 2.65 &&
        (lowHealthRage || ctx.round >= 2) &&
        Math.random() < 0.44
      ) {
        this.state = 'special_burst';
      } else if (ctx.distance > 2.35) {
        this.state = 'approach';
      } else if (Math.random() < aggression) {
        this.state = 'pressure_combo';
      } else {
        this.state = 'space_control';
        this.strafeSign = Math.random() > 0.5 ? 1 : -1;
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
            'Guard-Break Throw',
            `Player block rate ${Math.round(stats.playerBlockRate * 100)}% — breaking guard`
          );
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
            useFinisher ? 'Finisher' : 'Special Surge',
            useFinisher ? 'Opponent low HP with full meter' : 'High meter pressure burst'
          );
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
            'Whiff Punish',
            'Punishing player attack recovery frames'
          );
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
              'Low Kick Mixup',
              `Targeting guard habit (${Math.round(stats.playerBlockRate * 100)}% block rate)`
            );
          } else if (opener === 'grab') {
            this.logDecision(
              ctx.elapsed,
              ctx.round,
              'Throw Opener',
              `Breaking frequent guard (${Math.round(stats.playerBlockRate * 100)}%)`
            );
          }
          return {
            moveX: 0,
            moveZ: 1,
            action: first,
            holdBlock: false,
            strategyLabel: lowHealthRage ? 'Fury Assault' : 'Combo Offense',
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
        // Adapt ideal spacing based on player's preferred distance & rushdown timing
        const desired =
          stats.preferredDistance < 1.9 && stats.avgAttackInterval < 0.9 && adaptWeight > 0.3
            ? 2.3
            : lowHealthRage
            ? 1.75
            : 2.05;
        const moveZ = ctx.distance > desired + 0.35 ? 0.72 : ctx.distance < desired - 0.35 ? -0.68 : 0;
        const meta = this.computeAdaptationMetrics(stats, ctx.round);
        return {
          moveX: this.strafeSign * 0.82,
          moveZ,
          action: 'none',
          holdBlock: false,
          strategyLabel: meta.level > 25 ? `Read: ${meta.patternLabel}` : 'Footwork & Spacing',
        };
      }

      case 'approach':
      default: {
        return {
          moveX: this.strafeSign * 0.25,
          moveZ: ctx.distance > 1.72 ? 1 : 0,
          action: 'none',
          holdBlock: false,
          strategyLabel: lowHealthRage ? 'Aggressive Rush' : 'Advancing',
        };
      }
    }
  }

  public getTelemetry(round: number): AITestingTelemetry {
    const stats = this.getPatternStats();
    const meta = this.computeAdaptationMetrics(stats, round);
    const totalDist = Math.max(1, stats.sampleSize);

    const attackDistribution: AttackDistributionEntry[] = [
      { category: 'Light', count: stats.lightCount, pct: Math.round((stats.lightCount / totalDist) * 100) },
      { category: 'Heavy', count: stats.heavyCount, pct: Math.round((stats.heavyCount / totalDist) * 100) },
      { category: 'Low Kick', count: stats.lowKickCount, pct: Math.round((stats.lowKickCount / totalDist) * 100) },
      { category: 'Grab', count: stats.grabCount, pct: Math.round((stats.grabCount / totalDist) * 100) },
      { category: 'Special', count: stats.specialCount, pct: Math.round((stats.specialCount / totalDist) * 100) },
    ];

    const threats = Math.max(1, this.aiIncomingThreats);
    return {
      adaptationLevel: meta.level,
      adaptationPhaseLabel: meta.phaseLabel,
      detectedPatternLabel: meta.patternLabel,
      preferredDistance: Number(stats.preferredDistance.toFixed(2)),
      avgAttackInterval: Number(stats.avgAttackInterval.toFixed(2)),
      playerBlockRatePct: Math.round(stats.playerBlockRate * 100),
      playerDodgeCount: this.playerDodgeCount,
      playerSuccessRatePct: Math.round(stats.playerSuccessRate * 100),
      successfulPlayerAttacks: this.successfulPlayerAttacks,
      totalPlayerAttacks: this.totalPlayerAttacks,
      aiBlockPct: Math.round((this.aiBlocksPerformed / threats) * 100),
      aiDodgePct: Math.round((this.aiDodgesPerformed / threats) * 100),
      aiCounterPct: Math.round(
        (this.aiCountersExecuted / Math.max(1, this.aiCounterOpportunities)) * 100
      ),
      attackDistribution,
      recentDecisions: [...this.recentDecisions],
    };
  }
}
