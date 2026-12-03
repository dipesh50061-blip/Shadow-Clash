import {
  AITestingTelemetry,
  computeBoundedPct,
  FighterId,
  formatPct,
  MatchStats,
} from './types';

export interface CoachingTip {
  title: string;
  advice: string;
}

export interface PlayerCoachingAnalysis {
  performanceGrade: 'S' | 'A' | 'B' | 'C';
  performanceLabel: string;
  defenseSuccessPct: number | null;
  styleSummary: string;
  strategyPlainSummary: string;
  tips: CoachingTip[];
}

/**
 * Derives readable performance evaluations and personalized tactical tips
 * strictly from real recorded MatchStats and AITestingTelemetry.
 */
export function generatePlayerCoachingAnalysis(
  stats: MatchStats,
  telemetry: AITestingTelemetry,
  winner: FighterId | 'draw' | null
): PlayerCoachingAnalysis {
  const totalDefenseAttempts = stats.blockAttempts + stats.dodgeAttempts;
  const defenseSuccessPct = computeBoundedPct(
    stats.blocksSuccess + stats.successfulDodges,
    totalDefenseAttempts
  );

  let scorePoints = 0;
  if (winner === 'hero') scorePoints += 35;
  else if (winner === 'draw') scorePoints += 18;
  scorePoints += Math.min(25, Math.round((stats.accuracyPct ?? 0) * 0.28));
  scorePoints += Math.min(20, stats.maxCombo * 3.5);
  scorePoints += Math.min(
    20,
    (stats.perfectBlocks + stats.successfulDodges + stats.countersLanded) * 4
  );

  let performanceGrade: 'S' | 'A' | 'B' | 'C' = 'C';
  let performanceLabel = 'Developing';
  if (scorePoints >= 80) {
    performanceGrade = 'S';
    performanceLabel = 'Mastery';
  } else if (scorePoints >= 60) {
    performanceGrade = 'A';
    performanceLabel = 'Sharp';
  } else if (scorePoints >= 38) {
    performanceGrade = 'B';
    performanceLabel = 'Solid';
  }

  const dist = telemetry.attackDistribution;
  const sumPct = (types: string[]) =>
    dist.filter((d) => types.includes(d.attackType)).reduce((acc, d) => acc + d.pct, 0);

  const lightPct = sumPct(['light_punch', 'light_punch_2']);
  const heavyPct = sumPct(['heavy_punch', 'right_kick', 'combo_finisher', 'jump_kick']);
  const lowPct = sumPct(['left_kick']);
  const grabPct = sumPct(['grab']);

  let styleSummary = 'Balanced Striker';
  if (stats.attacksAttempted === 0) {
    styleSummary = 'No Strikes Recorded';
  } else if (telemetry.detectedPatternLabel !== 'Gathering Data') {
    styleSummary = telemetry.detectedPatternLabel;
  } else if (lightPct >= 50) {
    styleSummary = 'Fast Rushdown';
  } else if (heavyPct >= 45) {
    styleSummary = 'Heavy Power Hitter';
  }

  let strategyPlainSummary = 'Vikram held his baseline spacing and standard guard.';
  if (telemetry.roundStrategies.length > 0) {
    strategyPlainSummary = telemetry.roundStrategies
      .map((r) => `R${r.round}: ${r.primaryStrategy}`)
      .join(' → ');
  } else if (telemetry.adaptationLevel > 0) {
    strategyPlainSummary = `Adjusted guard to ${telemetry.beforeAfter.currentBlockProbPct}% block and ${telemetry.beforeAfter.currentDodgeProbPct}% dodge.`;
  }

  const tips: CoachingTip[] = [];

  if (
    lightPct >= 48 &&
    telemetry.aiBlockSuccessPct !== null &&
    telemetry.aiBlockSuccessPct >= 40
  ) {
    tips.push({
      title: 'Break Predictable Jab Patterns',
      advice: `Light punches made up ${lightPct}% of your offense and Vikram blocked ${formatPct(telemetry.aiBlockSuccessPct)} of guarded hits. Mix in Low Kicks (L) or Shoulder Throws (G) to crack his guard.`,
    });
  }

  if (heavyPct >= 40 && (telemetry.aiDodgesSucceeded > 0 || stats.missedAttacks >= 3)) {
    tips.push({
      title: 'Mask Heavy Commitments',
      advice: `Heavy strikes accounted for ${heavyPct}% of your swings, giving Vikram time to sidestep (${telemetry.aiDodgesSucceeded} evades). Open with 1–2 quick Jabs (J) before canceling into Heavy Hook or Roundhouse.`,
    });
  }

  if (stats.attacksAttempted >= 4 && stats.accuracyPct !== null && stats.accuracyPct < 50) {
    tips.push({
      title: 'Tighten Strike Range & Timing',
      advice: `Your hit accuracy was ${formatPct(stats.accuracyPct)} (${stats.missedAttacks} missed swings). Step inside 2.0m before swinging and punish Vikram right after blocking his combos.`,
    });
  }

  if (telemetry.playerBlockRatePct >= 28 && grabPct < 10) {
    tips.push({
      title: 'Watch for Guard-Break Throws',
      advice: `You held guard ${telemetry.playerBlockRatePct}% of the match, which triggers Vikram's throw attempts. Tap Block right on impact for Perfect Blocks or sidestep with Shift.`,
    });
  }

  if (stats.successfulDodges === 0 && stats.failedDodges > 0) {
    tips.push({
      title: 'Sharpen Dodge Timing',
      advice: `You were caught during ${stats.failedDodges} late dodge(s). Press Dodge (Shift) as Vikram starts his swing to gain invulnerability and open a Counter Strike.`,
    });
  }

  if (stats.maxCombo >= 4 && tips.length < 3) {
    tips.push({
      title: 'Extend Your Combo Finishers',
      advice: `Your ${stats.maxCombo}-hit combo pressured Vikram cleanly. After landing two light hits, press Heavy Punch (U) or Roundhouse (I) to trigger a knockdown Cyclone Finisher.`,
    });
  }

  if (lowPct < 10 && stats.grabsLanded === 0 && stats.attacksAttempted >= 5 && tips.length < 3) {
    tips.push({
      title: 'Use Throws & Low Kicks',
      advice: `You landed ${stats.grabsLanded} throws this match. When Vikram raises his guard against high punches, Shoulder Throw (G) bypasses his block completely.`,
    });
  }

  if (tips.length === 0) {
    tips.push({
      title: 'Maintain Multi-Range Variety',
      advice:
        stats.attacksAttempted === 0
          ? 'Engage with fast Jabs (J), Low Kicks (L), and timed Blocks (K) to build combos and special meter.'
          : `Solid rhythm at ${formatPct(stats.accuracyPct)} accuracy and ${stats.damageDealt} damage. Keep alternating highs, lows, and throws so Vikram cannot lock onto one habit.`,
    });
  }

  return {
    performanceGrade,
    performanceLabel,
    defenseSuccessPct,
    styleSummary,
    strategyPlainSummary,
    tips: tips.slice(0, 3),
  };
}
