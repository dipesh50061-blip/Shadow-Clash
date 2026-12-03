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

export const CORE_ATTACK_TYPES: AttackKind[] = [
  'light_punch',
  'light_punch_2',
  'heavy_punch',
  'left_kick',
  'right_kick',
];

export const ALL_ATTACK_TYPES: AttackKind[] = [
  'light_punch',
  'light_punch_2',
  'heavy_punch',
  'left_kick',
  'right_kick',
  'jump_kick',
  'grab',
  'combo_finisher',
  'counter',
  'special',
  'finisher',
];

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
    startup: 0.08,
    active: 0.095,
    recovery: 0.155,
    damage: 7,
    chipDamage: 1,
    hitstun: 0.28,
    blockstun: 0.16,
    knockback: 1.45,
    range: 1.98,
    hitAngle: 0.74,
    height: 'high',
    staminaCost: 6,
    meterGain: 7,
    hitstop: 0.032,
    lungeSpeed: 2.6,
    isHeavy: false,
    nextCombo: ['light_punch_2', 'heavy_punch', 'left_kick'],
  },
  light_punch_2: {
    id: 'light_punch_2',
    label: 'Cross',
    startup: 0.08,
    active: 0.1,
    recovery: 0.175,
    damage: 8,
    chipDamage: 1.5,
    hitstun: 0.3,
    blockstun: 0.18,
    knockback: 1.75,
    range: 2.08,
    hitAngle: 0.74,
    height: 'high',
    staminaCost: 7,
    meterGain: 8,
    hitstop: 0.036,
    lungeSpeed: 2.9,
    isHeavy: false,
    nextCombo: ['heavy_punch', 'right_kick', 'combo_finisher'],
  },
  heavy_punch: {
    id: 'heavy_punch',
    label: 'Heavy Hook',
    startup: 0.2,
    active: 0.125,
    recovery: 0.3,
    damage: 16,
    chipDamage: 3.5,
    hitstun: 0.45,
    blockstun: 0.26,
    knockback: 3.7,
    range: 2.18,
    hitAngle: 0.85,
    height: 'mid',
    staminaCost: 14,
    meterGain: 13,
    hitstop: 0.058,
    lungeSpeed: 4.1,
    isHeavy: true,
    nextCombo: ['right_kick', 'combo_finisher'],
  },
  left_kick: {
    id: 'left_kick',
    label: 'Low Kick',
    startup: 0.115,
    active: 0.115,
    recovery: 0.215,
    damage: 10,
    chipDamage: 2.5,
    hitstun: 0.34,
    blockstun: 0.2,
    knockback: 2.05,
    range: 2.28,
    hitAngle: 0.78,
    height: 'low',
    staminaCost: 10,
    meterGain: 9,
    hitstop: 0.04,
    lungeSpeed: 2.6,
    isHeavy: false,
    nextCombo: ['right_kick', 'heavy_punch', 'combo_finisher'],
  },
  right_kick: {
    id: 'right_kick',
    label: 'Roundhouse',
    startup: 0.2,
    active: 0.135,
    recovery: 0.33,
    damage: 18,
    chipDamage: 4,
    hitstun: 0.52,
    blockstun: 0.28,
    knockback: 4.7,
    range: 2.48,
    hitAngle: 0.96,
    height: 'high',
    staminaCost: 16,
    meterGain: 15,
    hitstop: 0.068,
    lungeSpeed: 4.3,
    isHeavy: true,
    nextCombo: ['combo_finisher'],
  },
  jump_kick: {
    id: 'jump_kick',
    label: 'Flying Kick',
    startup: 0.115,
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
    startup: 0.135,
    active: 0.125,
    recovery: 0.35,
    damage: 15,
    chipDamage: 15,
    hitstun: 0.58,
    blockstun: 0,
    knockback: 5.8,
    range: 1.65,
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
    startup: 0.155,
    active: 0.145,
    recovery: 0.37,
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
    startup: 0.07,
    active: 0.14,
    recovery: 0.23,
    damage: 20,
    chipDamage: 4,
    hitstun: 0.52,
    blockstun: 0.28,
    knockback: 4.8,
    range: 2.38,
    hitAngle: 0.95,
    height: 'mid',
    staminaCost: 10,
    meterGain: 18,
    hitstop: 0.072,
    lungeSpeed: 5.4,
    isHeavy: true,
  },
  special: {
    id: 'special',
    label: 'Tempest Flurry',
    startup: 0.16,
    active: 0.28,
    recovery: 0.34,
    damage: 26,
    chipDamage: 6,
    hitstun: 0.64,
    blockstun: 0.32,
    knockback: 5.8,
    range: 2.8,
    hitAngle: 1.02,
    height: 'mid',
    staminaCost: 22,
    meterGain: 0,
    hitstop: 0.08,
    lungeSpeed: 6.6,
    isHeavy: true,
  },
  finisher: {
    id: 'finisher',
    label: 'Shadow Dragon Finisher',
    startup: 0.28,
    active: 0.26,
    recovery: 0.46,
    damage: 40,
    chipDamage: 10,
    hitstun: 0.86,
    blockstun: 0.4,
    knockback: 7.8,
    range: 3.15,
    hitAngle: 1.12,
    height: 'mid',
    staminaCost: 25,
    meterGain: 0,
    hitstop: 0.095,
    lungeSpeed: 7.8,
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
  comboDamage: number;
  lastMoveLabel: string;
  isBlocking: boolean;
  canCounter: boolean;
  move: MoveType;
}

export type CombatEventType =
  | 'ATTACK_STARTED'
  | 'ATTACK_HIT'
  | 'ATTACK_MISSED'
  | 'BLOCK_SUCCESS'
  | 'BLOCK_FAILED'
  | 'DODGE_SUCCESS'
  | 'DODGE_FAILED'
  | 'COUNTER_SUCCESS'
  | 'THROW_SUCCESS'
  | 'SPECIAL_HIT'
  | 'FINISHER_HIT'
  | 'DAMAGE_APPLIED'
  | 'ROUND_COMPLETED';

export interface CombatEvent {
  eventId: string;
  seq: number;
  matchId: string;
  round: number;
  attackerId: FighterId;
  defenderId: FighterId;
  attackType: AttackKind | 'none';
  timestamp: number;
  damage: number;
  attackEventId?: string;
  comboCount?: number;
  isPerfectBlock?: boolean;
  isPunish?: boolean;
  roundWinner?: FighterId | 'draw';
  detail: string;
  type: CombatEventType;
}

export interface ComboRecord {
  comboId: number;
  round: number;
  actor: FighterId;
  hits: number;
  totalDamage: number;
  moves: AttackKind[];
  completed: boolean;
}

export interface RoundSummaryRecord {
  round: number;
  winner: FighterId | 'draw';
  heroAttempts: number;
  heroHits: number;
  heroDamage: number;
  heroMaxCombo: number;
  rivalAttempts: number;
  rivalHits: number;
  rivalDamage: number;
}

export interface MatchValidationCheck {
  label: string;
  passed: boolean;
  detail: string;
}

export interface MatchValidationReport {
  passed: boolean;
  checks: MatchValidationCheck[];
}

export interface MatchStats {
  attacksAttempted: number;
  hitsLanded: number;
  blockedByOpponent: number;
  missedAttacks: number;
  damageDealt: number;
  currentCombo: number;
  currentComboDamage: number;
  maxCombo: number;
  totalCombos: number;
  bestComboDamage: number;
  perfectBlocks: number;
  normalBlocks: number;
  blocksSuccess: number;
  blockFailed: number;
  blockAttempts: number;
  successfulDodges: number;
  failedDodges: number;
  dodgeAttempts: number;
  counterAttempts: number;
  countersLanded: number;
  grabsLanded: number;
  punishesLanded: number;
  specialAttacks: number;
  finishingMoves: number;
  accuracyPct: number | null;
  blockSuccessPct: number | null;
  dodgeSuccessPct: number | null;
  counterSuccessPct: number | null;
}

export interface AttackDistributionEntry {
  attackType: AttackKind;
  label: string;
  count: number;
  pct: number;
}

export interface AIProbabilitySnapshot {
  blockPct: number;
  dodgePct: number;
  counterPct: number;
}

export type AIDecisionOutcome = 'pending' | 'success' | 'failed';

export interface AIDecisionLogEntry {
  id: number;
  timestamp: number;
  round: number;
  playerPattern: string;
  prevProbs: AIProbabilitySnapshot;
  newProbs: AIProbabilitySnapshot;
  selectedAction: string;
  decision: string;
  previousDecision: string;
  reason: string;
  outcome: AIDecisionOutcome;
}

export interface RoundStrategySnapshot {
  round: number;
  phaseLabel: string;
  adaptationPct: number;
  primaryStrategy: string;
  detectedPattern: string;
  blockProbPct: number;
  dodgeProbPct: number;
  counterProbPct: number;
}

export interface AdaptationBreakdown {
  sampleCoveragePct: number;
  patternStrengthPct: number;
  roundMaturityPct: number;
  formulaNote: string;
  calculationText: string;
}

export interface BeforeAfterMetrics {
  baselineBlockProbPct: number;
  currentBlockProbPct: number;
  baselineDodgeProbPct: number;
  currentDodgeProbPct: number;
  baselineCounterProbPct: number;
  currentCounterProbPct: number;
}

export interface AITestingTelemetry {
  adaptationLevel: number; // 0..100 (never fabricated; 0 when no samples)
  adaptationPhaseLabel: string;
  adaptationBreakdown: AdaptationBreakdown;

  // 1. Observed Player Behavior
  detectedPatternLabel: string;
  mostCommonPlayerAttack: string;
  strategyEvolutionSummary: string;
  topSequenceLabel: string;
  sequenceRepeatCount: number;
  preferredDistance: number;
  avgAttackInterval: number;
  playerBlockRatePct: number;
  playerDodgeCount: number;
  playerSuccessRatePct: number | null;
  successfulPlayerAttacks: number;
  totalPlayerAttacks: number;
  attackDistribution: AttackDistributionEntry[];

  // 2. Predicted Player Behavior
  predictedNextAttackLabel: string;
  predictedNextConfidencePct: number;
  predictedIntentLabel: string;

  // 3. AI Probability Adjustments
  beforeAfter: BeforeAfterMetrics;
  roundStrategies: RoundStrategySnapshot[];

  // 4. Actual Combat Outcomes (strictly bounded <= 100%, null when denominator is 0)
  aiIncomingThreats: number;
  aiBlocksPerformed: number;
  aiBlocksSucceeded: number;
  aiBlocksFailed: number;
  aiBlockAttemptPct: number | null;
  aiBlockSuccessPct: number | null;
  aiDodgesPerformed: number;
  aiDodgesSucceeded: number;
  aiDodgesFailed: number;
  aiDodgeAttemptPct: number | null;
  aiDodgeSuccessPct: number | null;
  aiCountersExecuted: number;
  aiCountersLanded: number;
  aiCounterAttemptPct: number | null;
  aiCounterSuccessPct: number | null;
  aiDefenseCombinedPct: number | null;
  decisionSuccessCount: number;
  decisionFailureCount: number;
  decisionSuccessRatePct: number | null;
  recentDecisions: AIDecisionLogEntry[];
}

export interface AIComparisonTestResult {
  testId: 'A' | 'B' | 'C';
  title: string;
  inputSummary: string;
  difficulty: Difficulty;
  seed: number;
  reproducibleVerified: boolean;
  adaptationLevel: number;
  adaptationCalculation: string;
  detectedPattern: string;
  topSequence: string;
  attacksRecognized: number;
  initialProbs: AIProbabilitySnapshot;
  finalProbs: AIProbabilitySnapshot;
  beforeBlockProbPct: number;
  afterBlockProbPct: number;
  beforeDodgeProbPct: number;
  afterDodgeProbPct: number;
  blocksSucceeded: number;
  dodgesSucceeded: number;
  blockAttemptPct: number | null;
  dodgeAttemptPct: number | null;
  interruptCount: number;
  counterExecCount: number;
  countersLanded: number;
  damagePrevented: number;
  primaryShiftNote: string;
}

export interface MatchComparisonRecord {
  matchId: string;
  matchNumber: number;
  timestamp: string;
  difficulty: Difficulty;
  winner: FighterId | 'draw';
  score: string;
  adaptationLevel: number;
  playerAccuracyPct: number | null;
  playerSuccessRatePct: number | null;
  aiDefensePct: number | null;
  aiBlockSuccessPct: number | null;
  aiDodgeSuccessPct: number | null;
  aiCounterSuccessPct: number | null;
  mostCommonPlayerAttack: string;
  strategyChangesSummary: string;
  damageDealt: number;
  maxCombo: number;
  hitsLanded: number;
  attacksAttempted: number;
  validationPassed: boolean;
  roundSummaries: RoundSummaryRecord[];
}

export interface GameHudSnapshot {
  matchId: string;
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
  combatEvents: CombatEvent[];
  combos: ComboRecord[];
  roundSummaries: RoundSummaryRecord[];
  validation: MatchValidationReport;
  stats: MatchStats;
  muted: boolean;
}

export function formatPct(val: number | null): string {
  return val === null ? 'N/A' : `${val}%`;
}

export function computeBoundedPct(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((numerator / denominator) * 100)));
}
