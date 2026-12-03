import { AttackKind, Difficulty, MOVE_DATA, MoveType } from './types';

export type AIState =
  | 'approach'
  | 'space_control'
  | 'pressure_combo'
  | 'guard'
  | 'evade_dodge'
  | 'counter_strike'
  | 'whiff_punish'
  | 'special_burst'
  | 'retreat_recover';

export interface AIDecision {
  moveX: number; // strafe left/right (-1..1)
  moveZ: number; // approach/retreat (+1 toward player, -1 away)
  action: 'none' | 'block' | 'dodge' | 'jump' | AttackKind;
  holdBlock: boolean;
  strategyLabel: string;
}

export interface AIContextInput {
  distance: number;
  aiHealthRatio: number;
  aiStamina: number;
  aiMeter: number;
  aiMove: MoveType;
  aiCanCounter: boolean;
  aiBusy: boolean;
  playerMove: MoveType;
  playerMoveTime: number;
  playerHealthRatio: number;
  playerIsAttacking: boolean;
  playerInRecovery: boolean;
  round: number;
  difficulty: Difficulty;
  dt: number;
}

interface DifficultyProfile {
  thinkInterval: number;
  blockChance: number;
  dodgeChance: number;
  counterChance: number;
  comboDepth: number;
  adaptThreshold: number;
  aggressionBase: number;
  whiffPunishChance: number;
}

const PROFILES: Record<Difficulty, DifficultyProfile> = {
  easy: {
    thinkInterval: 0.42,
    blockChance: 0.16,
    dodgeChance: 0.08,
    counterChance: 0.12,
    comboDepth: 1,
    adaptThreshold: 5,
    aggressionBase: 0.42,
    whiffPunishChance: 0.12,
  },
  medium: {
    thinkInterval: 0.24,
    blockChance: 0.38,
    dodgeChance: 0.24,
    counterChance: 0.42,
    comboDepth: 2,
    adaptThreshold: 3,
    aggressionBase: 0.6,
    whiffPunishChance: 0.36,
  },
  hard: {
    thinkInterval: 0.14,
    blockChance: 0.6,
    dodgeChance: 0.45,
    counterChance: 0.72,
    comboDepth: 3,
    adaptThreshold: 2,
    aggressionBase: 0.78,
    whiffPunishChance: 0.65,
  },
  expert: {
    thinkInterval: 0.085,
    blockChance: 0.78,
    dodgeChance: 0.64,
    counterChance: 0.9,
    comboDepth: 4,
    adaptThreshold: 2,
    aggressionBase: 0.92,
    whiffPunishChance: 0.88,
  },
};

export class AdaptiveFighterAI {
  private state: AIState = 'approach';
  private thinkTimer = 0;
  private stateTimer = 0;
  private strafeSign = 1;
  private blockHoldTimer = 0;
  private comboQueue: AttackKind[] = [];
  private lastAttackUsed: AttackKind | null = null;
  private recentPlayerAttacks: AttackKind[] = [];
  private playerAttackCounts: Partial<Record<AttackKind, number>> = {};
  private lastRecordedPlayerMove: MoveType = 'idle';
  private lastRecordedPlayerTime = 0;
  private adaptedAgainst: AttackKind | null = null;

  resetRound() {
    this.state = 'approach';
    this.thinkTimer = 0.25;
    this.stateTimer = 0;
    this.blockHoldTimer = 0;
    this.comboQueue = [];
    this.lastAttackUsed = null;
  }

  resetMatch() {
    this.resetRound();
    this.recentPlayerAttacks = [];
    this.playerAttackCounts = {};
    this.adaptedAgainst = null;
  }

  /**
   * Records every player attack initiation into a sliding behavior memory window
   * so the AI detects spam/repeated patterns and adapts its defense & counters.
   */
  observePlayerMove(move: MoveType, moveTime: number) {
    const isAttack = move in MOVE_DATA;
    if (!isAttack) {
      this.lastRecordedPlayerMove = move;
      return;
    }

    // Detect fresh attack start (new move or restarted timer)
    if (move !== this.lastRecordedPlayerMove || moveTime < this.lastRecordedPlayerTime) {
      const atk = move as AttackKind;
      this.recentPlayerAttacks.push(atk);
      if (this.recentPlayerAttacks.length > 10) {
        const removed = this.recentPlayerAttacks.shift()!;
        this.playerAttackCounts[removed] = Math.max(0, (this.playerAttackCounts[removed] ?? 1) - 1);
      }
      this.playerAttackCounts[atk] = (this.playerAttackCounts[atk] ?? 0) + 1;

      // Identify most repeated player attack
      let topAtk: AttackKind | null = null;
      let topCount = 0;
      for (const [k, v] of Object.entries(this.playerAttackCounts)) {
        if ((v ?? 0) > topCount) {
          topCount = v ?? 0;
          topAtk = k as AttackKind;
        }
      }
      this.adaptedAgainst = topCount >= 3 ? topAtk : null;
    }

    this.lastRecordedPlayerMove = move;
    this.lastRecordedPlayerTime = moveTime;
  }

  private pickVariedOpener(distance: number, lowHealthRage: boolean, round: number): AttackKind {
    const candidates: AttackKind[] = [];
    if (distance <= 2.0) {
      candidates.push('light_punch', 'left_kick', 'heavy_punch');
    } else if (distance <= 2.45) {
      candidates.push('left_kick', 'right_kick', 'heavy_punch', 'light_punch');
    } else {
      candidates.push('right_kick', 'heavy_punch');
    }

    // Never repeat the exact same opener twice in a row
    const filtered = candidates.filter((c) => c !== this.lastAttackUsed);
    const pool = filtered.length > 0 ? filtered : candidates;

    if ((lowHealthRage || round >= 2) && pool.includes('heavy_punch') && Math.random() < 0.35) {
      return 'heavy_punch';
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private buildComboChain(opener: AttackKind, maxDepth: number, round: number): AttackKind[] {
    const chain: AttackKind[] = [opener];
    const effectiveDepth = Math.min(4, maxDepth + (round >= 3 ? 1 : 0));

    let cur = opener;
    while (chain.length < effectiveDepth) {
      const nextList = MOVE_DATA[cur]?.nextCombo;
      if (!nextList || nextList.length === 0) break;
      const pick = nextList[Math.floor(Math.random() * nextList.length)];
      chain.push(pick);
      cur = pick;
    }
    return chain;
  }

  update(ctx: AIContextInput): AIDecision {
    this.observePlayerMove(ctx.playerMove, ctx.playerMoveTime);

    const profile = PROFILES[ctx.difficulty];
    const lowHealthRage = ctx.aiHealthRatio < 0.35;
    const roundAggrBoost = ctx.round === 3 ? 0.18 : ctx.round === 2 ? 0.1 : 0;
    const aggression = Math.min(
      0.98,
      profile.aggressionBase + roundAggrBoost + (lowHealthRage ? 0.2 : 0)
    );

    this.thinkTimer -= ctx.dt;
    this.stateTimer += ctx.dt;
    if (this.blockHoldTimer > 0) {
      this.blockHoldTimer = Math.max(0, this.blockHoldTimer - ctx.dt);
    }

    // Immediate Counterattack opportunity after a successful block or dodge
    if (ctx.aiCanCounter && !ctx.aiBusy && Math.random() < profile.counterChance) {
      this.state = 'counter_strike';
      this.comboQueue = [];
      this.lastAttackUsed = 'counter';
      return {
        moveX: 0,
        moveZ: 1,
        action: 'counter',
        holdBlock: false,
        strategyLabel: 'Counterstrike',
      };
    }

    // Immediate reactive defense when player winds up an attack in range
    if (
      ctx.playerIsAttacking &&
      !ctx.aiBusy &&
      ctx.distance < 2.95 &&
      this.thinkTimer <= profile.thinkInterval * 0.6
    ) {
      const playerAtk = ctx.playerMove as AttackKind;
      const repeatedCount = this.playerAttackCounts[playerAtk] ?? 0;
      const patternAdapted = repeatedCount >= profile.adaptThreshold;

      const effectiveDodge = Math.min(
        0.92,
        profile.dodgeChance + (patternAdapted ? 0.24 : 0) + (ctx.round >= 3 ? 0.1 : 0)
      );
      const effectiveBlock = Math.min(
        0.95,
        profile.blockChance + (patternAdapted ? 0.28 : 0)
      );

      const roll = Math.random();
      if (ctx.aiStamina >= 15 && roll < effectiveDodge * 0.55) {
        this.state = 'evade_dodge';
        this.stateTimer = 0;
        this.strafeSign = Math.random() > 0.5 ? 1 : -1;
        this.thinkTimer = profile.thinkInterval;
        return {
          moveX: this.strafeSign,
          moveZ: -0.5,
          action: 'dodge',
          holdBlock: false,
          strategyLabel: patternAdapted ? 'Pattern Read: Evade' : 'Evasive Sidestep',
        };
      }
      if (roll < effectiveDodge * 0.55 + effectiveBlock) {
        this.state = 'guard';
        this.blockHoldTimer = 0.34;
        this.thinkTimer = profile.thinkInterval;
        return {
          moveX: 0,
          moveZ: 0,
          action: 'block',
          holdBlock: true,
          strategyLabel: patternAdapted ? 'Pattern Read: Guard' : 'Active Guard',
        };
      }
    }

    // Continue executing queued combo when previous strike reaches link window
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

    // Periodic strategic FSM re-evaluation
    if (this.thinkTimer <= 0) {
      this.thinkTimer = profile.thinkInterval * (0.85 + Math.random() * 0.3);

      if (ctx.aiStamina < 14) {
        this.state = 'retreat_recover';
        this.strafeSign = Math.random() > 0.5 ? 1 : -1;
      } else if (
        ctx.playerInRecovery &&
        ctx.distance < 2.75 &&
        Math.random() < profile.whiffPunishChance
      ) {
        this.state = 'whiff_punish';
      } else if (
        ctx.aiMeter >= 100 &&
        ctx.playerHealthRatio <= 0.35 &&
        ctx.distance < 3.0 &&
        Math.random() < (ctx.difficulty === 'easy' ? 0.35 : 0.78)
      ) {
        this.state = 'special_burst';
      } else if (
        ctx.aiMeter >= 65 &&
        ctx.distance < 2.65 &&
        (lowHealthRage || ctx.round >= 2) &&
        Math.random() < 0.42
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
        strategyLabel: this.adaptedAgainst ? 'Reading Pattern' : 'Holding Guard',
      };
    }

    // Execute active FSM state
    switch (this.state) {
      case 'special_burst': {
        if (!ctx.aiBusy) {
          const useFinisher = ctx.aiMeter >= 100 && ctx.playerHealthRatio <= 0.35;
          const move: AttackKind = useFinisher ? 'finisher' : 'special';
          this.lastAttackUsed = move;
          this.state = 'space_control';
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
        if (!ctx.aiBusy && ctx.distance <= 2.5) {
          const punish: AttackKind = ctx.distance > 2.1 ? 'right_kick' : 'heavy_punch';
          this.comboQueue = this.buildComboChain(punish, profile.comboDepth, ctx.round);
          const first = this.comboQueue.shift()!;
          this.lastAttackUsed = first;
          this.state = 'space_control';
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
          const opener = this.pickVariedOpener(ctx.distance, lowHealthRage, ctx.round);
          this.comboQueue = this.buildComboChain(opener, profile.comboDepth, ctx.round);
          const first = this.comboQueue.shift()!;
          this.lastAttackUsed = first;
          this.state = 'space_control';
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
        const desired = lowHealthRage ? 1.75 : 2.15;
        const moveZ = ctx.distance > desired + 0.35 ? 0.7 : ctx.distance < desired - 0.35 ? -0.65 : 0;
        return {
          moveX: this.strafeSign * 0.8,
          moveZ,
          action: 'none',
          holdBlock: false,
          strategyLabel: this.adaptedAgainst ? `Adapting (${MOVE_DATA[this.adaptedAgainst].label})` : 'Footwork & Spacing',
        };
      }

      case 'approach':
      default: {
        return {
          moveX: this.strafeSign * 0.25,
          moveZ: ctx.distance > 1.75 ? 1 : 0,
          action: 'none',
          holdBlock: false,
          strategyLabel: lowHealthRage ? 'Aggressive Rush' : 'Advancing',
        };
      }
    }
  }
}
