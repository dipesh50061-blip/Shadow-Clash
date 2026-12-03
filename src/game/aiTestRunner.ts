import { AdaptiveFighterAI, AI_DIFFICULTY_PROFILES } from './ai.ts';
import { CombatEventSystem } from './combatEvents.ts';
import type {
  AIComparisonTestResult,
  AIProbabilitySnapshot,
  AttackKind,
  Difficulty,
} from './types.ts';
import { MOVE_DATA } from './types.ts';

interface TestSpec {
  id: 'A' | 'B' | 'C';
  seed: number;
  title: string;
  inputSummary: string;
  sequence: AttackKind[];
  distance: number;
}

const TEST_SPECS: TestSpec[] = [
  {
    id: 'A',
    seed: 0x10a10001,
    title: 'Test A · 20 Light Punches',
    inputSummary: '20× Consecutive Jab (1.85m, fast cadence)',
    sequence: Array.from({ length: 20 }, () => 'light_punch' as AttackKind),
    distance: 1.85,
  },
  {
    id: 'B',
    seed: 0x20b20002,
    title: 'Test B · Alternating Punches & Kicks',
    inputSummary: '20× Jab → Low Kick → Cross → Roundhouse',
    sequence: Array.from({ length: 20 }, (_, i) => {
      const cycle: AttackKind[] = ['light_punch', 'left_kick', 'light_punch_2', 'right_kick'];
      return cycle[i % cycle.length];
    }),
    distance: 2.02,
  },
  {
    id: 'C',
    seed: 0x30c30003,
    title: 'Test C · Repeated Heavy Attacks',
    inputSummary: '20× Heavy Hook / Roundhouse Strikes',
    sequence: Array.from({ length: 20 }, (_, i) =>
      i % 2 === 0 ? ('heavy_punch' as AttackKind) : ('right_kick' as AttackKind)
    ),
    distance: 1.9,
  },
];

/**
 * Deterministic Mulberry32 PRNG so automated comparison runs are 100% reproducible.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function executeSeededScenario(
  spec: TestSpec,
  difficulty: Difficulty
): Omit<AIComparisonTestResult, 'reproducibleVerified'> {
  const rng = createSeededRng(spec.seed);
  const ai = new AdaptiveFighterAI(rng);
  const eventSystem = new CombatEventSystem();
  ai.resetMatch(difficulty);
  eventSystem.startNewMatch(spec.seed % 10000);

  const profile = AI_DIFFICULTY_PROFILES[difficulty];
  const initialProbs: AIProbabilitySnapshot = {
    blockPct: Math.round(profile.baseBlock * 100),
    dodgePct: Math.round(profile.baseDodge * 100),
    counterPct: Math.round(profile.baseCounter * 100),
  };

  let elapsed = 0;
  let currentRound = 1;
  let damagePrevented = 0;

  spec.sequence.forEach((atk, index) => {
    // Advance across Round 1 (0..6), Round 2 (7..13), Round 3 (14..19) preserving AI memory
    const targetRound = index < 7 ? 1 : index < 14 ? 2 : 3;
    if (targetRound !== currentRound) {
      eventSystem.completeRound(currentRound, elapsed, 'draw');
      currentRound = targetRound;
      ai.resetRound();
    }

    const frame = MOVE_DATA[atk];
    let aiCanCounter = false;

    // Neutral spacing ticks before the player swings
    for (let step = 0; step < 6; step++) {
      elapsed += 0.08;
      ai.update({
        distance: spec.distance,
        aiHealthRatio: 0.78,
        aiStamina: 90,
        aiMeter: 40,
        aiSpecialCooldown: 2,
        aiMove: 'idle',
        aiCanCounter: false,
        aiBusy: false,
        playerMove: 'idle',
        playerMoveTime: 0.2,
        playerIsBlocking: false,
        playerHealthRatio: 0.82,
        playerIsAttacking: false,
        playerInRecovery: false,
        round: currentRound,
        difficulty,
        elapsed,
        dt: 0.08,
      });
    }

    // Player attack initiation recorded once in the authoritative CombatEventSystem
    eventSystem.recordAttackStarted(currentRound, elapsed, 'hero', 'rival', atk);

    // Player attack startup & active frames
    let decidedDefense: 'block' | 'dodge' | 'interrupt' | 'none' = 'none';
    const attackSteps = 3;
    for (let s = 0; s < attackSteps; s++) {
      const moveTime = s * 0.045;
      elapsed += 0.045;
      const decision = ai.update({
        distance: spec.distance,
        aiHealthRatio: 0.78,
        aiStamina: 88,
        aiMeter: 42,
        aiSpecialCooldown: 2,
        aiMove: decidedDefense === 'block' ? 'block' : 'idle',
        aiCanCounter,
        aiBusy: decidedDefense !== 'none',
        playerMove: atk,
        playerMoveTime: moveTime,
        playerIsBlocking: false,
        playerHealthRatio: 0.82,
        playerIsAttacking: moveTime < frame.startup + 0.12,
        playerInRecovery: false,
        round: currentRound,
        difficulty,
        elapsed,
        dt: 0.045,
      });

      if (decidedDefense === 'none') {
        if (decision.action === 'block' || decision.holdBlock) {
          decidedDefense = 'block';
          aiCanCounter = true;
          damagePrevented += frame.damage - frame.chipDamage;
          eventSystem.recordBlockSuccess(
            currentRound,
            elapsed,
            'hero',
            'rival',
            false,
            frame.chipDamage,
            atk
          );
          ai.recordDefenseOutcome('block', true);
          ai.recordPlayerAttackOutcome('blocked');
        } else if (decision.action === 'dodge') {
          decidedDefense = 'dodge';
          aiCanCounter = true;
          damagePrevented += frame.damage;
          eventSystem.recordDodgeSuccess(currentRound, elapsed, 'hero', 'rival', atk);
          ai.recordDefenseOutcome('dodge', true);
          ai.recordPlayerAttackOutcome('dodged');
        } else if (decision.action === 'light_punch') {
          decidedDefense = 'interrupt';
          damagePrevented += frame.damage;
          eventSystem.recordAttackStarted(currentRound, elapsed, 'rival', 'hero', 'light_punch');
          eventSystem.recordCleanHit({
            round: currentRound,
            timestamp: elapsed,
            attackerId: 'rival',
            defenderId: 'hero',
            attackType: 'light_punch',
            damage: MOVE_DATA.light_punch.damage,
            isPunish: false,
            brokeGuard: false,
          });
          eventSystem.recordAttackMissed(currentRound, elapsed, 'hero', 'rival', atk);
          ai.resolveDecisionOutcome('interrupt', true);
          ai.recordPlayerAttackOutcome('whiffed');
        }
      }
    }

    if (decidedDefense === 'none') {
      eventSystem.recordCleanHit({
        round: currentRound,
        timestamp: elapsed,
        attackerId: 'hero',
        defenderId: 'rival',
        attackType: atk,
        damage: frame.damage,
        isPunish: false,
        brokeGuard: false,
      });
      ai.recordPlayerAttackOutcome('hit');
    }

    // Counter window check right after successful block/dodge
    if (aiCanCounter) {
      elapsed += 0.05;
      const counterDecision = ai.update({
        distance: spec.distance,
        aiHealthRatio: 0.78,
        aiStamina: 85,
        aiMeter: 48,
        aiSpecialCooldown: 2,
        aiMove: 'idle',
        aiCanCounter: true,
        aiBusy: false,
        playerMove: atk,
        playerMoveTime: frame.startup + frame.active + 0.04,
        playerIsBlocking: false,
        playerHealthRatio: 0.82,
        playerIsAttacking: false,
        playerInRecovery: true,
        round: currentRound,
        difficulty,
        elapsed,
        dt: 0.05,
      });
      if (counterDecision.action === 'counter') {
        eventSystem.recordAttackStarted(currentRound, elapsed, 'rival', 'hero', 'counter');
        eventSystem.recordCleanHit({
          round: currentRound,
          timestamp: elapsed,
          attackerId: 'rival',
          defenderId: 'hero',
          attackType: 'counter',
          damage: MOVE_DATA.counter.damage,
          isPunish: true,
          brokeGuard: false,
        });
        ai.recordCounterOutcome(true);
      }
    }
  });

  eventSystem.completeRound(currentRound, elapsed, 'draw');

  const finalTelemetry = ai.getTelemetry(3, eventSystem);
  const finalProbs: AIProbabilitySnapshot = {
    blockPct: finalTelemetry.beforeAfter.currentBlockProbPct,
    dodgePct: finalTelemetry.beforeAfter.currentDodgeProbPct,
    counterPct: finalTelemetry.beforeAfter.currentCounterProbPct,
  };
  const deltaBlock = finalProbs.blockPct - initialProbs.blockPct;
  const deltaDodge = finalProbs.dodgePct - initialProbs.dodgePct;

  let primaryShiftNote = 'Balanced response';
  if (spec.id === 'A') {
    primaryShiftNote = `Block prob +${deltaBlock}% (${initialProbs.blockPct}% → ${finalProbs.blockPct}%), ${Math.round(damagePrevented)} dmg prevented`;
  } else if (spec.id === 'B') {
    primaryShiftNote = `Sequence tracked (${finalTelemetry.topSequenceLabel}); ${finalTelemetry.aiBlocksSucceeded} blk / ${finalTelemetry.aiDodgesSucceeded} ddg`;
  } else {
    primaryShiftNote = `Dodge prob +${deltaDodge}% (${initialProbs.dodgePct}% → ${finalProbs.dodgePct}%) + ${ai.getInterruptCount()} heavy interrupts`;
  }

  return {
    testId: spec.id,
    title: spec.title,
    inputSummary: spec.inputSummary,
    difficulty,
    seed: spec.seed,
    adaptationLevel: finalTelemetry.adaptationLevel,
    adaptationCalculation: finalTelemetry.adaptationBreakdown.calculationText,
    detectedPattern: finalTelemetry.detectedPatternLabel,
    topSequence: finalTelemetry.topSequenceLabel,
    attacksRecognized: finalTelemetry.totalPlayerAttacks,
    initialProbs,
    finalProbs,
    beforeBlockProbPct: initialProbs.blockPct,
    afterBlockProbPct: finalProbs.blockPct,
    beforeDodgeProbPct: initialProbs.dodgePct,
    afterDodgeProbPct: finalProbs.dodgePct,
    blocksSucceeded: finalTelemetry.aiBlocksSucceeded,
    dodgesSucceeded: finalTelemetry.aiDodgesSucceeded,
    blockAttemptPct: finalTelemetry.aiBlockAttemptPct,
    dodgeAttemptPct: finalTelemetry.aiDodgeAttemptPct,
    interruptCount: ai.getInterruptCount(),
    counterExecCount: finalTelemetry.aiCountersExecuted,
    countersLanded: finalTelemetry.aiCountersLanded,
    damagePrevented: Math.round(damagePrevented),
    primaryShiftNote,
  };
}

function runSingleScenario(spec: TestSpec, difficulty: Difficulty): AIComparisonTestResult {
  const firstRun = executeSeededScenario(spec, difficulty);
  const secondRun = executeSeededScenario(spec, difficulty);
  const reproducibleVerified = JSON.stringify(firstRun) === JSON.stringify(secondRun);
  return {
    ...firstRun,
    reproducibleVerified,
  };
}

export function runAiComparisonSuite(difficulty: Difficulty): AIComparisonTestResult[] {
  return TEST_SPECS.map((spec) => runSingleScenario(spec, difficulty));
}
