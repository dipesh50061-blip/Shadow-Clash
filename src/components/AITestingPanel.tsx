import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Brain,
  FlaskConical,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { runAiComparisonSuite } from '../game/aiTestRunner';
import { AIComparisonTestResult, Difficulty, GameHudSnapshot } from '../game/types';

interface AITestingPanelProps {
  hud: GameHudSnapshot;
  onClose: () => void;
  onClearHistory: () => void;
}

const DIFF_OPTIONS: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];

export const AITestingPanel: React.FC<AITestingPanelProps> = ({
  hud,
  onClose,
  onClearHistory,
}) => {
  const [activeTab, setActiveTab] = useState<'live' | 'compare'>('live');
  const [testDifficulty, setTestDifficulty] = useState<Difficulty>(hud.difficulty);
  const [comparisonResults, setComparisonResults] = useState<AIComparisonTestResult[]>(() =>
    runAiComparisonSuite(hud.difficulty)
  );

  const t = hud.aiTelemetry;
  const ba = t.beforeAfter;

  const blockDelta = ba.currentBlockProbPct - ba.baselineBlockProbPct;
  const dodgeDelta = ba.currentDodgeProbPct - ba.baselineDodgeProbPct;
  const counterDelta = ba.currentCounterProbPct - ba.baselineCounterProbPct;

  const handleRunComparison = (diff: Difficulty) => {
    setTestDifficulty(diff);
    setComparisonResults(runAiComparisonSuite(diff));
  };

  const formulaExample = useMemo(() => {
    const b = t.adaptationBreakdown;
    return `0.35×${b.sampleCoveragePct} + 0.35×${b.patternStrengthPct} + 0.30×${b.roundMaturityPct}`;
  }, [t.adaptationBreakdown]);

  return (
    <div className="pointer-events-auto fixed inset-y-4 right-4 z-40 flex w-[calc(100vw-2rem)] max-w-xl flex-col overflow-hidden rounded-xl border border-cyan-500/35 bg-[#090d16]/98 shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#0d1422] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Brain className="h-4 w-4 text-cyan-400" />
          <div>
            <h2 className="font-display text-sm font-bold tracking-wide text-white">
              AI Intelligence Lab · Telemetry & Validation
            </h2>
            <p className="text-[11px] text-slate-400">
              {t.adaptationPhaseLabel} · Active: {hud.aiStrategyLabel} · Difficulty:{' '}
              <span className="capitalize text-slate-200">{hud.difficulty}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close AI Testing Panel"
          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tab Switcher */}
      <div className="flex border-b border-white/10 bg-[#0b101b] px-4 pt-2 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('live')}
          className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-semibold transition-colors ${
            activeTab === 'live'
              ? 'border-cyan-400 text-cyan-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Activity className="h-3.5 w-3.5" />
          Live Match Telemetry
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('compare')}
          className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-semibold transition-colors ${
            activeTab === 'compare'
              ? 'border-amber-400 text-amber-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FlaskConical className="h-3.5 w-3.5" />
          Comparison Suite (Tests A/B/C)
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-3.5 overflow-y-auto p-4 text-xs">
        {activeTab === 'live' ? (
          <>
            {/* Unfabricated Adaptation Score + Exact Formula Explanation */}
            <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  Measured AI Adaptation Score
                </span>
                <span className="font-mono-num text-base font-bold text-cyan-400">
                  {t.adaptationLevel}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-900">
                <div
                  className="h-full bg-gradient-to-r from-sky-500 via-cyan-400 to-amber-400 transition-[width] duration-200"
                  style={{ width: `${t.adaptationLevel}%` }}
                />
              </div>

              <div className="mt-2.5 grid grid-cols-3 gap-2 text-[11px]">
                <div className="rounded bg-[#080d16] px-2 py-1">
                  <div className="text-slate-400">Samples (35%)</div>
                  <div className="font-mono-num font-bold text-slate-100">
                    {t.adaptationBreakdown.sampleCoveragePct}%
                  </div>
                </div>
                <div className="rounded bg-[#080d16] px-2 py-1">
                  <div className="text-slate-400">Pattern/Seq (35%)</div>
                  <div className="font-mono-num font-bold text-amber-300">
                    {t.adaptationBreakdown.patternStrengthPct}%
                  </div>
                </div>
                <div className="rounded bg-[#080d16] px-2 py-1">
                  <div className="text-slate-400">Round (30%)</div>
                  <div className="font-mono-num font-bold text-cyan-300">
                    {t.adaptationBreakdown.roundMaturityPct}%
                  </div>
                </div>
              </div>
              <div className="mt-2 text-[10px] text-slate-400">
                Formula: <span className="font-mono-num text-slate-300">{formulaExample}</span> ·{' '}
                {t.adaptationBreakdown.formulaNote}
              </div>
            </div>

            {/* Before vs After AI Decision Probabilities */}
            <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3">
              <div className="mb-2 font-semibold text-slate-200">
                Before vs After AI Behavior Shift
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded border border-white/5 bg-[#080d16] p-2">
                  <div className="text-[10px] text-slate-400">Block Prob</div>
                  <div className="font-mono-num mt-0.5 flex items-center gap-1 text-xs font-bold text-sky-300">
                    <span>{ba.baselineBlockProbPct}%</span>
                    <ArrowRight className="h-3 w-3 text-slate-500" />
                    <span>{ba.currentBlockProbPct}%</span>
                  </div>
                  <div className="font-mono-num text-[10px] text-emerald-400">
                    {blockDelta >= 0 ? `+${blockDelta}%` : `${blockDelta}%`}
                  </div>
                </div>

                <div className="rounded border border-white/5 bg-[#080d16] p-2">
                  <div className="text-[10px] text-slate-400">Dodge Prob</div>
                  <div className="font-mono-num mt-0.5 flex items-center gap-1 text-xs font-bold text-emerald-300">
                    <span>{ba.baselineDodgeProbPct}%</span>
                    <ArrowRight className="h-3 w-3 text-slate-500" />
                    <span>{ba.currentDodgeProbPct}%</span>
                  </div>
                  <div className="font-mono-num text-[10px] text-emerald-400">
                    {dodgeDelta >= 0 ? `+${dodgeDelta}%` : `${dodgeDelta}%`}
                  </div>
                </div>

                <div className="rounded border border-white/5 bg-[#080d16] p-2">
                  <div className="text-[10px] text-slate-400">Counter Prob</div>
                  <div className="font-mono-num mt-0.5 flex items-center gap-1 text-xs font-bold text-amber-300">
                    <span>{ba.baselineCounterProbPct}%</span>
                    <ArrowRight className="h-3 w-3 text-slate-500" />
                    <span>{ba.currentCounterProbPct}%</span>
                  </div>
                  <div className="font-mono-num text-[10px] text-emerald-400">
                    {counterDelta >= 0 ? `+${counterDelta}%` : `${counterDelta}%`}
                  </div>
                </div>
              </div>
            </div>

            {/* Measurable AI Defense & Counter Success Rates */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-white/10 bg-[#0c121e] p-2.5">
                <div className="text-[11px] text-slate-400">Block Success Rate</div>
                <div className="font-mono-num text-lg font-bold text-sky-400">
                  {t.aiBlockSuccessPct}%
                </div>
                <div className="font-mono-num text-[10px] text-slate-400">
                  {t.aiBlocksSucceeded} blocked / {t.aiBlocksFailed} broken · {t.aiBlockAttemptPct}% rate
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0c121e] p-2.5">
                <div className="text-[11px] text-slate-400">Dodge Success Rate</div>
                <div className="font-mono-num text-lg font-bold text-emerald-400">
                  {t.aiDodgeSuccessPct}%
                </div>
                <div className="font-mono-num text-[10px] text-slate-400">
                  {t.aiDodgesSucceeded} evaded / {t.aiDodgesPerformed} dodges · {t.aiDodgeAttemptPct}% rate
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0c121e] p-2.5">
                <div className="text-[11px] text-slate-400">Counter Success Rate</div>
                <div className="font-mono-num text-lg font-bold text-amber-400">
                  {t.aiCounterSuccessPct}%
                </div>
                <div className="font-mono-num text-[10px] text-slate-400">
                  {t.aiCountersLanded} landed / {t.aiCountersExecuted} exec ({t.aiCounterAttemptPct}% trig)
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0c121e] p-2.5">
                <div className="text-[11px] text-slate-400">Player Attack Success</div>
                <div className="font-mono-num text-lg font-bold text-white">
                  {t.playerSuccessRatePct}%
                </div>
                <div className="font-mono-num text-[10px] text-slate-400">
                  {t.successfulPlayerAttacks} / {t.totalPlayerAttacks} hits landed
                </div>
              </div>
            </div>

            {/* Pattern & Repeated Sequence Recognition */}
            <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3">
              <div className="mb-1.5 font-semibold text-slate-200">
                Player Pattern & Sequence Recognition
              </div>
              <div className="grid grid-cols-2 gap-y-1.5 text-[11px]">
                <span className="text-slate-400">Detected Habit:</span>
                <span className="font-semibold text-amber-300">{t.detectedPatternLabel}</span>
                <span className="text-slate-400">Top Repeated Chain:</span>
                <span className="font-semibold text-cyan-300">{t.topSequenceLabel}</span>
                <span className="text-slate-400">Preferred Range / Pace:</span>
                <span className="font-mono-num text-slate-200">
                  {t.preferredDistance}m · {t.avgAttackInterval}s
                </span>
                <span className="text-slate-400">Player Guard / Dodges:</span>
                <span className="font-mono-num text-slate-200">
                  {t.playerBlockRatePct}% guard · {t.playerDodgeCount} dodges
                </span>
              </div>
            </div>

            {/* Player Attack Distribution */}
            <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3">
              <div className="mb-2 font-semibold text-slate-200">
                Player Attack Distribution (Last 20)
              </div>
              <div className="space-y-1.5">
                {t.attackDistribution.map((entry) => (
                  <div key={entry.category} className="space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-300">{entry.category}</span>
                      <span className="font-mono-num text-slate-400">
                        {entry.count} ({entry.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-sm bg-slate-900">
                      <div
                        className="h-full bg-amber-400 transition-[width] duration-200"
                        style={{ width: `${entry.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Strategy Changes Between Rounds */}
            <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3">
              <div className="mb-2 font-semibold text-slate-200">
                Strategy Evolution Across Rounds
              </div>
              {t.roundStrategies.length === 0 ? (
                <div className="text-[11px] text-slate-500">
                  Fight through Rounds 1–3 to log cross-round strategy shifts.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {t.roundStrategies.map((rs) => (
                    <div
                      key={rs.round}
                      className="flex items-center justify-between rounded border border-white/8 bg-[#080d16] px-2.5 py-1.5 text-[11px]"
                    >
                      <div>
                        <span className="font-bold text-cyan-300">R{rs.round}</span>{' '}
                        <span className="font-semibold text-slate-200">{rs.primaryStrategy}</span>
                        <div className="text-[10px] text-slate-400">
                          Read: {rs.detectedPattern}
                        </div>
                      </div>
                      <div className="font-mono-num text-right text-[10px] text-slate-300">
                        <div className="font-bold text-amber-300">{rs.adaptationPct}% Adapt</div>
                        <div>
                          Blk {rs.blockProbPct}% · Ddg {rs.dodgeProbPct}%
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Previous vs Current AI Decisions */}
            <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3">
              <div className="mb-2 font-semibold text-slate-200">
                Previous vs Current AI Decisions
              </div>
              {t.recentDecisions.length === 0 ? (
                <div className="py-1 text-[11px] text-slate-500">
                  Start combat to record reactive AI defense & punish decisions.
                </div>
              ) : (
                <div className="space-y-2">
                  {t.recentDecisions.map((item, idx) => (
                    <div
                      key={`${item.timestamp}-${idx}`}
                      className="rounded border border-white/8 bg-[#080d16] px-2.5 py-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-400">{item.previousDecision}</span>
                          <ArrowRight className="h-3 w-3 text-slate-500" />
                          <span className="font-semibold text-cyan-300">{item.decision}</span>
                        </div>
                        <span className="font-mono-num text-[10px] text-slate-500">
                          R{item.round} · {item.timestamp}s
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">{item.reason}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Automated A / B / C Developer Comparison Suite */}
            <div className="rounded-lg border border-amber-500/25 bg-[#0c121e] p-3">
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-white">
                    AI Adaptation Benchmark (Tests A, B, C)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Executes the live AdaptiveFighterAI engine across 20 attacks & Rounds 1–3.
                  </div>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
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

            {/* Side-by-side Test Cards */}
            <div className="space-y-2.5">
              {comparisonResults.map((res) => (
                <div
                  key={res.testId}
                  className="rounded-lg border border-white/10 bg-[#0c121e] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-amber-300">{res.title}</div>
                      <div className="text-[11px] text-slate-400">{res.inputSummary}</div>
                    </div>
                    <div className="font-mono-num rounded bg-cyan-950 px-2 py-0.5 text-[11px] font-bold text-cyan-300">
                      {res.adaptationLevel}% Adapt
                    </div>
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-2 rounded bg-[#080d16] p-2 text-[11px]">
                    <div>
                      <span className="text-slate-400">Pattern: </span>
                      <span className="font-semibold text-white">{res.detectedPattern}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Seq: </span>
                      <span className="font-semibold text-cyan-300">{res.topSequence}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Block Prob: </span>
                      <span className="font-mono-num text-sky-300">
                        {res.beforeBlockProbPct}% → {res.afterBlockProbPct}%
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">Dodge Prob: </span>
                      <span className="font-mono-num text-emerald-300">
                        {res.beforeDodgeProbPct}% → {res.afterDodgeProbPct}%
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">AI Block/Dodge: </span>
                      <span className="font-mono-num text-slate-200">
                        {res.blockAttemptPct}% / {res.dodgeAttemptPct}%
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">Interrupts / Counters: </span>
                      <span className="font-mono-num text-amber-300">
                        {res.interruptCount} / {res.counterExecCount}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2 text-[11px] font-medium text-emerald-300">
                    Shift: {res.primaryShiftNote}
                  </div>
                </div>
              ))}
            </div>

            {/* Cross-Match History Table */}
            <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold text-slate-200">Recorded Match History</span>
                {hud.matchHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearHistory}
                    className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 transition-colors hover:bg-white/10 hover:text-red-400"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear
                  </button>
                )}
              </div>

              {hud.matchHistory.length === 0 ? (
                <div className="py-1 text-[11px] text-slate-500">
                  Complete full 3-round matches to compare live match results here.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-white/10 text-slate-400">
                        <th className="py-1 pr-2">#</th>
                        <th className="py-1 pr-2">Result</th>
                        <th className="py-1 pr-2">Adapt</th>
                        <th className="py-1 pr-2">Blk/Ddg Win%</th>
                        <th className="py-1">P.Hit%</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono-num">
                      {hud.matchHistory.map((m) => (
                        <tr key={m.matchNumber} className="border-b border-white/5 text-slate-300">
                          <td className="py-1.5 pr-2 text-slate-400">M{m.matchNumber}</td>
                          <td className="py-1.5 pr-2 font-sans">
                            <span
                              className={
                                m.winner === 'hero'
                                  ? 'text-sky-400'
                                  : m.winner === 'rival'
                                  ? 'text-red-400'
                                  : 'text-slate-300'
                              }
                            >
                              {m.winner === 'hero' ? 'Win' : m.winner === 'rival' ? 'AI Win' : 'Draw'}
                            </span>{' '}
                            <span className="text-slate-500">({m.score})</span>
                          </td>
                          <td className="py-1.5 pr-2 text-cyan-300">{m.adaptationLevel}%</td>
                          <td className="py-1.5 pr-2">
                            {m.aiBlockSuccessPct}%/{m.aiDodgeSuccessPct}%
                          </td>
                          <td className="py-1.5 text-amber-300">{m.playerSuccessRatePct}%</td>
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
  );
};
