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
  | 'counter'
  | 'special'
  | 'finisher'
  | 'hitstun'
  | 'blockstun'
  | 'knockdown'
  | 'victory';

export type AttackKind =
  | 'light_punch'
  | 'light_punch_2'
  | 'heavy_punch'
  | 'left_kick'
  | 'right_kick'
  | 'jump_kick'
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
  nextCombo?: AttackKind[];
}

export const MOVE_DATA: Record<AttackKind, AttackFrameData> = {
  light_punch: {
    id: 'light_punch',
    label: 'Jab',
    startup: 0.09,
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
    lungeSpeed: 2.4,
    isHeavy: false,
    nextCombo: ['light_punch_2', 'heavy_punch', 'left_kick'],
  },
  light_punch_2: {
    id: 'light_punch_2',
    label: 'Cross',
    startup: 0.09,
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
    nextCombo: ['heavy_punch', 'right_kick'],
  },
  heavy_punch: {
    id: 'heavy_punch',
    label: 'Heavy Hook',
    startup: 0.21,
    active: 0.12,
    recovery: 0.3,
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
    nextCombo: ['right_kick'],
  },
  left_kick: {
    id: 'left_kick',
    label: 'Low Snap Kick',
    startup: 0.13,
    active: 0.11,
    recovery: 0.22,
    damage: 10,
    chipDamage: 2,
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
    nextCombo: ['right_kick', 'heavy_punch'],
  },
  right_kick: {
    id: 'right_kick',
    label: 'Roundhouse Kick',
    startup: 0.22,
    active: 0.13,
    recovery: 0.34,
    damage: 18,
    chipDamage: 4,
    hitstun: 0.5,
    blockstun: 0.28,
    knockback: 4.5,
    range: 2.45,
    hitAngle: 0.95,
    height: 'high',
    staminaCost: 16,
    meterGain: 15,
    hitstop: 0.068,
    lungeSpeed: 4.2,
    isHeavy: true,
    nextCombo: [],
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
  counter: {
    id: 'counter',
    label: 'Counter Strike',
    startup: 0.08,
    active: 0.14,
    recovery: 0.24,
    damage: 20,
    chipDamage: 4,
    hitstun: 0.52,
    blockstun: 0.28,
    knockback: 4.6,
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
    startup: 0.18,
    active: 0.26,
    recovery: 0.36,
    damage: 26,
    chipDamage: 6,
    hitstun: 0.62,
    blockstun: 0.32,
    knockback: 5.5,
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
    startup: 0.32,
    active: 0.22,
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
  },
};

export interface FighterHudState {
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  meter: number; // 0..100 special/finisher meter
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
  blocksSuccess: number;
  damageDealt: number;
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
  stats: MatchStats;
  muted: boolean;
}
