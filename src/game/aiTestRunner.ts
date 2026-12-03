import { AdaptiveFighterAI, AI_DIFFICULTY_PROFILES } from './ai';
import { AIComparisonTestResult, AttackKind, Difficulty, MOVE_DATA } from './types';

interface TestSpec {
  id: 'A' | 'B' | 'C';
  title: string;
  inputSummary: string;
  sequence: AttackKind[];
  distance: number;
}

const TEST_SPECS: TestSpec[] = [
  {
    id: 'A',
    title: 'Test A · 20 Light Punches',
    inputSummary: '20× Light Jab (1.85m, fast cadence)',
    sequence: Array.from({ length: 20 }, () => 'light_punch' as AttackKind),
    distance: 1.85,
  },
  {
    id: 'B',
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
    title: 'Test C · Repeated Heavy Attacks',
    inputSummary: '20× Heavy Hook / Roundhouse Strikes',
    sequence: Array.from({ length: 20 }, (_, i) =>
      i % 2 === 0 ? ('heavy_punch' as AttackKind) : ('right_kick' as AttackKind)
    ),
    distance: 1.9,
  },
];

function runSingleScenario(spec: TestSpec, difficulty: Difficulty): AIComparisonTestResult {
  const ai = new AdaptiveFighterAI();
  ai.resetMatch(difficulty);

  const profile = AI_DIFFICULTY_PROFILES[difficulty];
  let elapsed = 0;
  let currentRound = 1;
  let beforeBlockProbPct = Math.round(profile.baseBlock * 100);
  let beforeDodgeProbPct = Math.round(profile.baseDodge * 100);

  spec.sequence.forEach((atk, index) => {
    // Advance across Round 1 (0..6), Round 2 (7..13), Round 3 (14..19) preserving AI memory!
    const targetRound = index < 7 ? 1 : index < 14 ? 2 : 3;
    if (targetRound !== currentRound) {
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

      if (index === 0 && s === 0) {
        const t0 = ai.getTelemetry(1);
        beforeBlockProbPct = t0.beforeAfter.baselineBlockProbPct;
        beforeDodgeProbPct = t0.beforeAfter.baselineDodgeProbPct;
      }

      if (decidedDefense === 'none') {
        if (decision.action === 'block' || decision.holdBlock) {
          decidedDefense = 'block';
          aiCanCounter = true;
          ai.recordDefenseOutcome('block', true);
          ai.recordPlayerAttackOutcome('blocked');
        } else if (decision.action === 'dodge') {
          decidedDefense = 'dodge';
          aiCanCounter = true;
          ai.recordDefenseOutcome('dodge', true);
          ai.recordPlayerAttackOutcome('dodged');
        } else if (decision.action === 'light_punch') {
          decidedDefense = 'interrupt';
          ai.recordPlayerAttackOutcome('whiffed');
        }
      }
    }

    if (decidedDefense === 'none') {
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
        ai.recordCounterOutcome(true);
      }
    }
  });

  const finalTelemetry = ai.getTelemetry(3);
  const afterBlock = finalTelemetry.beforeAfter.currentBlockProbPct;
  const afterDodge = finalTelemetry.beforeAfter.currentDodgeProbPct;
  const deltaBlock = afterBlock - beforeBlockProbPct;
  const deltaDodge = afterDodge - beforeDodgeProbPct;

  let primaryShiftNote = 'Balanced response';
  if (spec.id === 'A') {
    primaryShiftNote = `Block prob +${deltaBlock}% (${beforeBlockProbPct}% → ${afterBlock}%) to shut down jab spam`;
  } else if (spec.id === 'B') {
    primaryShiftNote = `Sequence tracked (${finalTelemetry.topSequenceLabel}); rotated Block ${finalTelemetry.aiBlockAttemptPct}% / Dodge ${finalTelemetry.aiDodgeAttemptPct}%`;
  } else {
    primaryShiftNote = `Dodge prob +${deltaDodge}% (${beforeDodgeProbPct}% → ${afterDodge}%) + ${ai.getInterruptCount()} heavy interrupts`;
  }

  return {
    testId: spec.id,
    title: spec.title,
    inputSummary: spec.inputSummary,
    difficulty,
    adaptationLevel: finalTelemetry.adaptationLevel,
    detectedPattern: finalTelemetry.detectedPatternLabel,
    topSequence: finalTelemetry.topSequenceLabel,
    beforeBlockProbPct,
    afterBlockProbPct: afterBlock,
    beforeDodgeProbPct,
    afterDodgeProbPct: afterDodge,
    blockAttemptPct: finalTelemetry.aiBlockAttemptPct,
    dodgeAttemptPct: finalTelemetry.aiDodgeAttemptPct,
    interruptCount: ai.getInterruptCount(),
    counterExecCount: finalTelemetry.aiCountersExecuted,
    primaryShiftNote,
  };
}

export function runAiComparisonSuite(difficulty: Difficulty): AIComparisonTestResult[] {
  return TEST_SPECS.map((spec) => runSingleScenario(spec, difficulty));
}
