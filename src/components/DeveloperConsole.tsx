import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  FlaskConical,
  Play,
  Terminal,
  Trash2,
  X,
  AlertTriangle,
} from 'lucide-react';
import { runAiComparisonSuite } from '../game/aiTestRunner';
import { AIComparisonTestResult, Difficulty, GameHudSnapshot } from '../game/types';

interface DeveloperConsoleProps {
  hud: GameHudSnapshot;
  onClose: () => void;
  onClearHistory: () => void;
}

const DIFF_OPTIONS: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];

type ConsoleTab = 'suite' | 'probabilities' | 'decisions' | 'validation';

export const DeveloperConsole: React.FC<DeveloperConsoleProps> = ({
  hud,
  onClose,
  onClearHistory,
}) => {
  const [activeTab, setActiveTab] = useState<ConsoleTab>('suite');
  const [testDifficulty, setTestDifficulty] = useState<Difficulty>(hud.difficulty);
  const [comparisonResults, setComparisonResults] = useState<AIComparisonTestResult[]>(() =>
    runAiComparisonSuite(hud.difficulty)
  );
  const [reproStatus, setReproStatus] = useState<string>('Seeded Deterministic');

  const t = hud.aiTelemetry;
  const ba = t.beforeAfter;
  const s = hud.stats;

  const blockDelta = ba.currentBlockProbPct - ba.baselineBlockProbPct;
  const dodgeDelta = ba.currentDodgeProbPct - ba.baselineDodgeProbPct;
  const counterDelta = ba.currentCounterProbPct - ba.baselineCounterProbPct;

  const handleRunComparison = (diff: Difficulty) => {
    setTestDifficulty(diff);
    setComparisonResults(runAiComparisonSuite(diff));
    setReproStatus('Seeded Deterministic');
  };

  const handleVerifyReproducibility = () => {
    const r1 = JSON.stringify(runAiComparisonSuite(testDifficulty));
    const r2 = JSON.stringify(runAiComparisonSuite(testDifficulty));
    const r3 = JSON.stringify(runAiComparisonSuite(testDifficulty));
    const identical = r1 === r2 && r2 === r3;
    setComparisonResults(JSON.parse(r1) as AIComparisonTestResult[]);
    setReproStatus(identical ? '3× Runs Identical (0 variance)' : 'Variance Detected');
  };

  // Real Match Data Validation checks against live engine invariants
  const validationChecks = useMemo(() => {
    const outcomeSum = s.hitsLanded + s.blockedByOpponent + s.missedAttacks;
    const accountingExact = s.attacksAttempted === outcomeSum;
    const zeroAdaptationWhenEmpty =
      t.totalPlayerAttacks === 0 ? t.adaptationLevel === 0 : t.adaptationLevel > 0;
    const comboConsistent =
      (s.totalCombos === 0 && s.maxCombo < 2) || (s.totalCombos > 0 && s.maxCombo >= 2);
    const heroHitEventsDamage = hud.combatEvents
      .filter((e) => e.actor === 'hero' && (e.eventType === 'hit' || e.eventType === 'counter' || e.eventType === 'grab' || e.eventType === 'special' || e.eventType === 'finisher' || e.eventType === 'ko'))
      .reduce((acc, e) => acc + e.damage, 0);
    const damageConsistent = s.damageDealt >= Math.floor(heroHitEventsDamage);

    return [
      {
        label: 'Attack Outcome Accounting (Hits + Blocked + Missed = Attempts)',
        passed: accountingExact,
        detail: `${s.hitsLanded} + ${s.blockedByOpponent} + ${s.missedAttacks} = ${outcomeSum} vs ${s.attacksAttempted} attempts`,
      },
      {
        label: 'Zero-Sample Adaptation Gate (0% until strikes observed)',
        passed: zeroAdaptationWhenEmpty,
        detail: `${t.totalPlayerAttacks} attacks observed → ${t.adaptationLevel}% adaptation`,
      },
      {
        label: 'Combo Counter Consistency (Max Combo vs Total Combos)',
        passed: comboConsistent,
        detail: `Max ${s.maxCombo}x across ${s.totalCombos} multi-hit combos`,
      },
      {
        label: 'Damage Integrity vs Combat Event Stream',
        passed: damageConsistent,
        detail: `Stats Damage: ${s.damageDealt} HP · Recent Logged Hero Damage: ${Math.round(heroHitEventsDamage)} HP`,
      },
    ];
  }, [s, t.totalPlayerAttacks, t.adaptationLevel, hud.combatEvents]);

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#04060b]/92 p-4">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-cyan-500/35 bg-[#090d16] shadow-2xl">
        {/* Developer Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0d1422] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Terminal className="h-4 w-4 text-cyan-400" />
            <div>
              <h2 className="font-display text-sm font-bold tracking-wide text-white">
                Developer Console · AI Diagnostics & Simulation Suite
              </h2>
              <p className="text-[11px] text-slate-400">
                Separated diagnostic environment · Live Match ({hud.phase}) vs Controlled
                Simulations
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Developer Console"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex flex-wrap border-b border-white/10 bg-[#0b101b] px-4 pt-2 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('suite')}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-semibold whitespace-nowrap transition-colors ${
              activeTab === 'suite'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Tests A, B & C (Simulation)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('probabilities')}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-semibold whitespace-nowrap transition-colors ${
              activeTab === 'probabilities'
                ? 'border-cyan-400 text-cyan-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            Probabilities & Strategy Diff
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('decisions')}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-semibold whitespace-nowrap transition-colors ${
              activeTab === 'decisions'
                ? 'border-cyan-400 text-cyan-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Pattern & Decision Logs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('validation')}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-semibold whitespace-nowrap transition-colors ${
              activeTab === 'validation'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            Combat Logs & Data Validation
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {activeTab === 'suite' && (
            <>
              <div className="rounded-lg border border-amber-500/30 bg-[#0c121e] p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-amber-300">
                      Controlled Simulation Mode (Tests A, B, C)
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Runs isolated seeded AI instances across 20 scripted attacks & Rounds 1–3.
                      Does not alter actual match statistics.
                    </div>
                  </div>
                  <span className="flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    {reproStatus}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {DIFF_OPTIONS.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => handleRunComparison(d)}
                        className={`rounded px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors ${
                          testDifficulty === d
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleVerifyReproducibility}
                      className="rounded-md border border-emerald-500/40 bg-emerald-950/70 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 transition-colors hover:bg-emerald-900/70"
                    >
                      Verify 3× Reproducibility
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRunComparison(testDifficulty)}
                      className="flex items-center gap-1.5 rounded-md bg-cyan-600 px-3 py-1.5 text-[11px] font-bold text-white transition-colors hover:bg-cyan-500"
                    >
                      <Play className="h-3 w-3" />
                      Re-Run Suite
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                {comparisonResults.map((res) => (
                  <div
                    key={res.testId}
                    className="flex flex-col justify-between rounded-lg border border-white/10 bg-[#0c121e] p-3.5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-amber-300">{res.title}</div>
                          <div className="text-[11px] text-slate-400">{res.inputSummary}</div>
                        </div>
                        <span className="font-mono-num rounded bg-cyan-950 px-2 py-0.5 text-[11px] font-bold text-cyan-300">
                          {res.adaptationLevel}%
                        </span>
                      </div>

                      <div className="font-mono-num mt-1.5 text-[10px] text-slate-500">
                        Seed 0x{res.seed.toString(16).toUpperCase()} ·{' '}
                        {res.reproducibleVerified ? 'Verified identical' : 'Check failed'}
                      </div>

                      <div className="mt-2.5 space-y-1.5 rounded bg-[#080d16] p-2.5 text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Pattern:</span>
                          <span className="font-semibold text-white">{res.detectedPattern}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Recognized:</span>
                          <span className="font-mono-num text-slate-200">
                            {res.attacksRecognized} / 20
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Block Prob:</span>
                          <span className="font-mono-num text-sky-300">
                            {res.initialProbs.blockPct}% → {res.finalProbs.blockPct}%
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Dodge Prob:</span>
                          <span className="font-mono-num text-emerald-300">
                            {res.initialProbs.dodgePct}% → {res.finalProbs.dodgePct}%
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Counter Prob:</span>
                          <span className="font-mono-num text-amber-300">
                            {res.initialProbs.counterPct}% → {res.finalProbs.counterPct}%
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Blocks / Dodges:</span>
                          <span className="font-mono-num text-slate-200">
                            {res.blocksSucceeded} / {res.dodgesSucceeded}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Counters / Int:</span>
                          <span className="font-mono-num text-slate-200">
                            {res.countersLanded} / {res.interruptCount}
                          </span>
                        </div>
                        <div className="flex justify-between border-t border-white/5 pt-1">
                          <span className="text-slate-400">Damage Prevented:</span>
                          <span className="font-mono-num font-bold text-emerald-300">
                            {res.damagePrevented} HP
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1 text-[10px]">
                      <div className="font-mono-num text-slate-400">
                        Calc: {res.adaptationCalculation}
                      </div>
                      <div className="font-medium text-emerald-300">{res.primaryShiftNote}</div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'probabilities' && (
            <>
              <div className="rounded-lg border border-cyan-500/25 bg-[#0c121e] p-3.5">
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-semibold text-white">
                    Live Match Adaptation Equation ({t.adaptationPhaseLabel})
                  </span>
                  <span className="font-mono-num text-base font-bold text-cyan-400">
                    {t.adaptationLevel}%
                  </span>
                </div>
                <div className="font-mono-num text-[11px] text-slate-300">
                  {t.adaptationBreakdown.calculationText}
                </div>
                <div className="mt-1 text-[10px] text-slate-400">
                  {t.adaptationBreakdown.formulaNote}
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3.5">
                <div className="mb-2.5 font-semibold text-white">
                  Before-and-After AI Decision Probabilities (Live Match)
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded border border-white/8 bg-[#080d16] p-3">
                    <div className="text-[11px] text-slate-400">Block Probability</div>
                    <div className="font-mono-num mt-1 flex items-center gap-1.5 text-base font-bold text-sky-300">
                      <span>{ba.baselineBlockProbPct}%</span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                      <span>{ba.currentBlockProbPct}%</span>
                    </div>
                    <div className="font-mono-num mt-0.5 text-[11px] text-emerald-400">
                      Delta: {blockDelta >= 0 ? `+${blockDelta}%` : `${blockDelta}%`}
                    </div>
                  </div>

                  <div className="rounded border border-white/8 bg-[#080d16] p-3">
                    <div className="text-[11px] text-slate-400">Dodge Probability</div>
                    <div className="font-mono-num mt-1 flex items-center gap-1.5 text-base font-bold text-emerald-300">
                      <span>{ba.baselineDodgeProbPct}%</span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                      <span>{ba.currentDodgeProbPct}%</span>
                    </div>
                    <div className="font-mono-num mt-0.5 text-[11px] text-emerald-400">
                      Delta: {dodgeDelta >= 0 ? `+${dodgeDelta}%` : `${dodgeDelta}%`}
                    </div>
                  </div>

                  <div className="rounded border border-white/8 bg-[#080d16] p-3">
                    <div className="text-[11px] text-slate-400">Counter Probability</div>
                    <div className="font-mono-num mt-1 flex items-center gap-1.5 text-base font-bold text-amber-300">
                      <span>{ba.baselineCounterProbPct}%</span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                      <span>{ba.currentCounterProbPct}%</span>
                    </div>
                    <div className="font-mono-num mt-0.5 text-[11px] text-emerald-400">
                      Delta: {counterDelta >= 0 ? `+${counterDelta}%` : `${counterDelta}%`}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3.5">
                <div className="mb-2 font-semibold text-white">
                  Before-and-After Strategy Shifts Across Rounds
                </div>
                {t.roundStrategies.length === 0 ? (
                  <div className="text-[11px] text-slate-500">
                    No live round snapshots yet — start a match to inspect R1 → R2 → R3 strategy
                    shifts.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {t.roundStrategies.map((rs) => (
                      <div
                        key={rs.round}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/8 bg-[#080d16] px-3 py-2"
                      >
                        <div>
                          <span className="font-bold text-cyan-300">Round {rs.round}</span> ·{' '}
                          <span className="font-semibold text-white">{rs.primaryStrategy}</span>
                          <div className="text-[11px] text-slate-400">
                            Pattern: {rs.detectedPattern}
                          </div>
                        </div>
                        <div className="font-mono-num text-right text-[11px] text-slate-300">
                          <span className="font-bold text-amber-300">{rs.adaptationPct}% Adapt</span>{' '}
                          · Blk {rs.blockProbPct}% · Ddg {rs.dodgeProbPct}% · Ctr{' '}
                          {rs.counterProbPct}%
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'decisions' && (
            <>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3.5">
                  <div className="mb-2 font-semibold text-sky-300">
                    Observed Pattern Metrics (Live Match)
                  </div>
                  <div className="grid grid-cols-2 gap-y-1.5 text-[11px]">
                    <span className="text-slate-400">Detected Pattern:</span>
                    <span className="font-semibold text-amber-300">{t.detectedPatternLabel}</span>
                    <span className="text-slate-400">Repeated Sequence:</span>
                    <span className="text-cyan-300">{t.topSequenceLabel}</span>
                    <span className="text-slate-400">Samples Observed:</span>
                    <span className="font-mono-num text-white">{t.totalPlayerAttacks}</span>
                    <span className="text-slate-400">Range / Interval:</span>
                    <span className="font-mono-num text-slate-200">
                      {t.preferredDistance}m · {t.avgAttackInterval}s
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3.5">
                  <div className="mb-2 font-semibold text-amber-300">
                    Markov Prediction & Audit Summary
                  </div>
                  <div className="grid grid-cols-2 gap-y-1.5 text-[11px]">
                    <span className="text-slate-400">Predicted Next Move:</span>
                    <span className="font-semibold text-white">{t.predictedNextAttackLabel}</span>
                    <span className="text-slate-400">Transition Confidence:</span>
                    <span className="font-mono-num text-amber-300">
                      {t.predictedNextConfidencePct}%
                    </span>
                    <span className="text-slate-400">Predicted Intent:</span>
                    <span className="text-cyan-200">{t.predictedIntentLabel}</span>
                    <span className="text-slate-400">Decision Audit:</span>
                    <span className="font-mono-num text-emerald-300">
                      {t.decisionSuccessCount}W / {t.decisionFailureCount}L (
                      {t.decisionSuccessRatePct}%)
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3.5">
                <div className="mb-2 font-semibold text-white">
                  AI Decision Explanations & Probability Audit Log
                </div>
                {t.recentDecisions.length === 0 ? (
                  <div className="py-2 text-[11px] text-slate-500">
                    No live AI decisions recorded yet. Start combat to inspect decision traces.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {t.recentDecisions.map((item) => (
                      <div
                        key={item.id}
                        className="rounded border border-white/8 bg-[#080d16] px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num text-[10px] text-slate-500">
                              #{item.id}
                            </span>
                            <span className="font-semibold text-cyan-300">
                              {item.selectedAction}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              (prev: {item.previousDecision})
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                item.outcome === 'success'
                                  ? 'bg-emerald-950 text-emerald-300'
                                  : item.outcome === 'failed'
                                  ? 'bg-red-950 text-red-300'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              {item.outcome}
                            </span>
                            <span className="font-mono-num text-[10px] text-slate-500">
                              R{item.round} · {item.timestamp}s
                            </span>
                          </div>
                        </div>

                        <div className="mt-1 space-y-0.5 text-[11px]">
                          <div className="text-slate-400">
                            Pattern: <span className="text-amber-300">{item.playerPattern}</span>
                          </div>
                          <div className="font-mono-num text-[10px] text-slate-400">
                            Probs: Blk {item.prevProbs.blockPct}%→{item.newProbs.blockPct}% · Ddg{' '}
                            {item.prevProbs.dodgePct}%→{item.newProbs.dodgePct}% · Ctr{' '}
                            {item.prevProbs.counterPct}%→{item.newProbs.counterPct}%
                          </div>
                          <div className="text-slate-300">Explanation: {item.reason}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'validation' && (
            <>
              {/* Match Data Validation */}
              <div className="rounded-lg border border-emerald-500/25 bg-[#0c121e] p-3.5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="font-semibold text-emerald-300">
                    Live Match Data Integrity Validation
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-400">
                    Source: Authoritative MatchStatisticsTracker
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {validationChecks.map((chk) => (
                    <div
                      key={chk.label}
                      className="rounded border border-white/8 bg-[#080d16] p-2.5"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                        {chk.passed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        )}
                        <span className={chk.passed ? 'text-emerald-200' : 'text-amber-200'}>
                          {chk.label}
                        </span>
                      </div>
                      <div className="font-mono-num mt-1 text-[10px] text-slate-400">
                        {chk.detail}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Combat Event Logs */}
              <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-white">
                    Combat Event Log ({hud.combatEvents.length} recent events)
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-400">
                    Hits {s.hitsLanded} · Blk {s.blockedByOpponent} · Miss {s.missedAttacks} · Dmg{' '}
                    {s.damageDealt}
                  </span>
                </div>

                {hud.combatEvents.length === 0 ? (
                  <div className="py-2 text-[11px] text-slate-500">
                    No combat events logged in this match yet.
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto rounded border border-white/8 bg-[#080d16]">
                    <table className="w-full text-left text-[11px]">
                      <thead className="sticky top-0 border-b border-white/10 bg-[#0b101b] text-slate-400">
                        <tr>
                          <th className="px-2.5 py-1.5">Time</th>
                          <th className="px-2.5 py-1.5">Actor</th>
                          <th className="px-2.5 py-1.5">Event</th>
                          <th className="px-2.5 py-1.5">Move</th>
                          <th className="px-2.5 py-1.5 text-right">Dmg</th>
                          <th className="px-2.5 py-1.5">Detail</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono-num divide-y divide-white/5">
                        {hud.combatEvents.map((ev) => (
                          <tr key={ev.id} className="text-slate-300">
                            <td className="px-2.5 py-1.5 text-slate-400">
                              R{ev.round}·{ev.timestamp}s
                            </td>
                            <td className="px-2.5 py-1.5 font-sans">
                              <span
                                className={
                                  ev.actor === 'hero' ? 'text-sky-300' : 'text-red-300'
                                }
                              >
                                {ev.actor === 'hero' ? 'Hero' : 'AI'}
                              </span>
                            </td>
                            <td className="px-2.5 py-1.5 uppercase text-amber-300">
                              {ev.eventType}
                            </td>
                            <td className="px-2.5 py-1.5 font-sans text-white">{ev.moveLabel}</td>
                            <td className="px-2.5 py-1.5 text-right">
                              {ev.damage > 0 ? ev.damage : '—'}
                            </td>
                            <td className="px-2.5 py-1.5 font-sans text-slate-400">{ev.detail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Persisted Match History Diagnostics */}
              <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-white">
                    Persisted Match History Storage ({hud.matchHistory.length} records)
                  </span>
                  {hud.matchHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearHistory}
                      className="flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-slate-400 transition-colors hover:bg-white/10 hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                      Purge Storage
                    </button>
                  )}
                </div>
                {hud.matchHistory.length === 0 ? (
                  <div className="text-[11px] text-slate-500">No persisted records.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-white/10 text-slate-400">
                          <th className="py-1 pr-2">ID</th>
                          <th className="py-1 pr-2">Diff</th>
                          <th className="py-1 pr-2">Result</th>
                          <th className="py-1 pr-2">Adapt</th>
                          <th className="py-1 pr-2">P.Acc</th>
                          <th className="py-1 pr-2">AI Def</th>
                          <th className="py-1">Top Attack</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono-num divide-y divide-white/5">
                        {hud.matchHistory.map((m) => (
                          <tr key={m.matchId} className="text-slate-300">
                            <td className="py-1.5 pr-2">{m.matchId}</td>
                            <td className="py-1.5 pr-2 font-sans capitalize">{m.difficulty}</td>
                            <td className="py-1.5 pr-2">
                              {m.winner} ({m.score})
                            </td>
                            <td className="py-1.5 pr-2 text-cyan-300">{m.adaptationLevel}%</td>
                            <td className="py-1.5 pr-2 text-amber-300">{m.playerAccuracyPct}%</td>
                            <td className="py-1.5 pr-2 text-emerald-300">{m.aiDefensePct}%</td>
                            <td className="py-1.5 font-sans">{m.mostCommonPlayerAttack}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
