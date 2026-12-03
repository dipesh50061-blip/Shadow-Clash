export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';

export type GamePhase =
  | 'menu'
  | 'round_intro'
  | 'fighting'
  | 'paused'
  | 'round_over'
  | 'match_over';

export type FighterId = 'hero' | 'rival';

export type MoveType =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'dodge'
  | 'block'
  | 'light_punch'
  | 'light_punch_2'
  | 'heavy_punch'
  | 'left_kick'
  | 'right_kick'
  | 'jump_kick'
  | 'grab'
  | 'combo_finisher'
  | 'counter'
  | 'special'
  | 'finisher'
  | 'hitstun'
  | 'blockstun'
  | 'knockdown'
  | 'getup'
  | 'victory';

export type AttackKind =
  | 'light_punch'
  | 'light_punch_2'
  | 'heavy_punch'
  | 'left_kick'
  | 'right_kick'
  | 'jump_kick'
  | 'grab'
  | 'combo_finisher'
  | 'counter'
  | 'special'
  | 'finisher';

export interface AttackFrameData {
  id: AttackKind;
  label: string;
  startup: number;   // seconds before hit becomes active
  active: number;    // active hit window duration
  recovery: number;  // recovery duration after active
  damage: number;
  chipDamage: number;
  hitstun: number;
  blockstun: number;
  knockback: number;
  range: number;
  hitAngle: number;  // radians half-cone
  height: 'high' | 'mid' | 'low';
  staminaCost: number;
  meterGain: number;
  hitstop: number;   // seconds of simulation freeze on hit
  lungeSpeed: number;
  isHeavy: boolean;
  breaksBlock?: boolean;
  causesKnockdown?: boolean;
  nextCombo?: AttackKind[];
}

export const MOVE_DATA: Record<AttackKind, AttackFrameData> = {
  light_punch: {
    id: 'light_punch',
    label: 'Jab',
    startup: 0.085,
    active: 0.09,
    recovery: 0.16,
    damage: 7,
    chipDamage: 1,
    hitstun: 0.28,
    blockstun: 0.16,
    knockback: 1.4,
    range: 1.95,
    hitAngle: 0.72,
    height: 'high',
    staminaCost: 6,
    meterGain: 7,
    hitstop: 0.032,
    lungeSpeed: 2.5,
    isHeavy: false,
    nextCombo: ['light_punch_2', 'heavy_punch', 'left_kick'],
  },
  light_punch_2: {
    id: 'light_punch_2',
    label: 'Cross',
    startup: 0.085,
    active: 0.1,
    recovery: 0.18,
    damage: 8,
    chipDamage: 1.5,
    hitstun: 0.3,
    blockstun: 0.18,
    knockback: 1.7,
    range: 2.05,
    hitAngle: 0.72,
    height: 'high',
    staminaCost: 7,
    meterGain: 8,
    hitstop: 0.036,
    lungeSpeed: 2.8,
    isHeavy: false,
    nextCombo: ['heavy_punch', 'right_kick', 'combo_finisher'],
  },
  heavy_punch: {
    id: 'heavy_punch',
    label: 'Heavy Hook',
    startup: 0.21,
    active: 0.12,
    recovery: 0.31,
    damage: 16,
    chipDamage: 3.5,
    hitstun: 0.44,
    blockstun: 0.26,
    knockback: 3.6,
    range: 2.15,
    hitAngle: 0.85,
    height: 'mid',
    staminaCost: 14,
    meterGain: 13,
    hitstop: 0.058,
    lungeSpeed: 4.0,
    isHeavy: true,
    nextCombo: ['right_kick', 'combo_finisher'],
  },
  left_kick: {
    id: 'left_kick',
    label: 'Low Snap Kick',
    startup: 0.12,
    active: 0.11,
    recovery: 0.22,
    damage: 10,
    chipDamage: 2.5,
    hitstun: 0.33,
    blockstun: 0.2,
    knockback: 2.0,
    range: 2.25,
    hitAngle: 0.78,
    height: 'low',
    staminaCost: 10,
    meterGain: 9,
    hitstop: 0.04,
    lungeSpeed: 2.5,
    isHeavy: false,
    nextCombo: ['right_kick', 'heavy_punch', 'combo_finisher'],
  },
  right_kick: {
    id: 'right_kick',
    label: 'Roundhouse Kick',
    startup: 0.21,
    active: 0.13,
    recovery: 0.34,
    damage: 18,
    chipDamage: 4,
    hitstun: 0.5,
    blockstun: 0.28,
    knockback: 4.6,
    range: 2.45,
    hitAngle: 0.95,
    height: 'high',
    staminaCost: 16,
    meterGain: 15,
    hitstop: 0.068,
    lungeSpeed: 4.2,
    isHeavy: true,
    nextCombo: ['combo_finisher'],
  },
  jump_kick: {
    id: 'jump_kick',
    label: 'Flying Kick',
    startup: 0.12,
    active: 0.22,
    recovery: 0.2,
    damage: 15,
    chipDamage: 3,
    hitstun: 0.42,
    blockstun: 0.24,
    knockback: 3.4,
    range: 2.35,
    hitAngle: 0.85,
    height: 'high',
    staminaCost: 12,
    meterGain: 12,
    hitstop: 0.055,
    lungeSpeed: 5.0,
    isHeavy: true,
  },
  grab: {
    id: 'grab',
    label: 'Shoulder Throw',
    startup: 0.14,
    active: 0.12,
    recovery: 0.36,
    damage: 15,
    chipDamage: 15,
    hitstun: 0.58,
    blockstun: 0,
    knockback: 5.8,
    range: 1.62,
    hitAngle: 0.88,
    height: 'mid',
    staminaCost: 14,
    meterGain: 12,
    hitstop: 0.065,
    lungeSpeed: 3.6,
    isHeavy: true,
    breaksBlock: true,
    causesKnockdown: true,
  },
  combo_finisher: {
    id: 'combo_finisher',
    label: 'Cyclone Finisher',
    startup: 0.16,
    active: 0.14,
    recovery: 0.38,
    damage: 22,
    chipDamage: 5,
    hitstun: 0.62,
    blockstun: 0.3,
    knockback: 6.2,
    range: 2.55,
    hitAngle: 1.0,
    height: 'mid',
    staminaCost: 16,
    meterGain: 16,
    hitstop: 0.075,
    lungeSpeed: 4.9,
    isHeavy: true,
    causesKnockdown: true,
  },
  counter: {
    id: 'counter',
    label: 'Counter Strike',
    startup: 0.075,
    active: 0.14,
    recovery: 0.24,
    damage: 20,
    chipDamage: 4,
    hitstun: 0.52,
    blockstun: 0.28,
    knockback: 4.8,
    range: 2.35,
    hitAngle: 0.95,
    height: 'mid',
    staminaCost: 10,
    meterGain: 18,
    hitstop: 0.072,
    lungeSpeed: 5.2,
    isHeavy: true,
  },
  special: {
    id: 'special',
    label: 'Tempest Flurry',
    startup: 0.17,
    active: 0.26,
    recovery: 0.36,
    damage: 26,
    chipDamage: 6,
    hitstun: 0.62,
    blockstun: 0.32,
    knockback: 5.6,
    range: 2.75,
    hitAngle: 1.0,
    height: 'mid',
    staminaCost: 22,
    meterGain: 0,
    hitstop: 0.078,
    lungeSpeed: 6.4,
    isHeavy: true,
  },
  finisher: {
    id: 'finisher',
    label: 'Shadow Dragon Finisher',
    startup: 0.3,
    active: 0.24,
    recovery: 0.48,
    damage: 40,
    chipDamage: 10,
    hitstun: 0.85,
    blockstun: 0.4,
    knockback: 7.5,
    range: 3.1,
    hitAngle: 1.1,
    height: 'mid',
    staminaCost: 25,
    meterGain: 0,
    hitstop: 0.095,
    lungeSpeed: 7.6,
    isHeavy: true,
    causesKnockdown: true,
  },
};

export interface FighterHudState {
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  meter: number; // 0..100 special/finisher meter
  specialCooldown: number; // seconds remaining before special can be reused
  comboCount: number;
  lastMoveLabel: string;
  isBlocking: boolean;
  canCounter: boolean;
  move: MoveType;
}

export interface MatchStats {
  hitsLanded: number;
  maxCombo: number;
  countersLanded: number;
  perfectBlocks: number;
  punishesLanded: number;
  grabsLanded: number;
  blocksSuccess: number;
  damageDealt: number;
}

export interface AttackDistributionEntry {
  category: 'Light' | 'Heavy' | 'Low Kick' | 'Grab' | 'Special';
  count: number;
  pct: number;
}

export interface AIDecisionLogEntry {
  timestamp: number;
  round: number;
  decision: string;
  reason: string;
}

export interface AITestingTelemetry {
  adaptationLevel: number; // 0..100
  adaptationPhaseLabel: string;
  detectedPatternLabel: string;
  preferredDistance: number;
  avgAttackInterval: number;
  playerBlockRatePct: number;
  playerDodgeCount: number;
  playerSuccessRatePct: number;
  successfulPlayerAttacks: number;
  totalPlayerAttacks: number;
  aiBlockPct: number;
  aiDodgePct: number;
  aiCounterPct: number;
  attackDistribution: AttackDistributionEntry[];
  recentDecisions: AIDecisionLogEntry[];
}

export interface MatchComparisonRecord {
  matchNumber: number;
  difficulty: Difficulty;
  winner: FighterId | 'draw';
  score: string;
  adaptationLevel: number;
  aiBlockPct: number;
  aiDodgePct: number;
  aiCounterPct: number;
  playerSuccessRatePct: number;
}

export interface GameHudSnapshot {
  phase: GamePhase;
  difficulty: Difficulty;
  round: number;
  maxRounds: number;
  roundTimer: number;
  heroRoundsWon: number;
  rivalRoundsWon: number;
  calloutText: string;
  calloutAccent: 'amber' | 'red' | 'cyan' | 'white';
  winner: FighterId | 'draw' | null;
  hero: FighterHudState;
  rival: FighterHudState;
  aiStrategyLabel: string;
  aiTelemetry: AITestingTelemetry;
  matchHistory: MatchComparisonRecord[];
  stats: MatchStats;
  muted: boolean;
}
