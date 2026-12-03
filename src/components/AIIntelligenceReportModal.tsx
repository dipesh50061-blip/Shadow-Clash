import React from 'react';
import {
  Activity,
  Brain,
  History,
  Shield,
  Swords,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { formatPct, GameHudSnapshot } from '../game/types';

interface AIIntelligenceReportModalProps {
  hud: GameHudSnapshot;
  onClose: () => void;
  onClearHistory: () => void;
}

export const AIIntelligenceReportModal: React.FC<AIIntelligenceReportModalProps> = ({
  hud,
  onClose,
  onClearHistory,
}) => {
  const t = hud.aiTelemetry;
  const s = hud.stats;

  const hasSamples = t.totalPlayerAttacks > 0;
  const aiDefenseSummary = !hasSamples
    ? 'No attacks observed yet. Start fighting so Vikram can read your timing and react.'
    : t.aiBlockSuccessPct !== null && t.aiBlockSuccessPct >= 60
    ? `Vikram successfully blocked ${formatPct(t.aiBlockSuccessPct)} of guarded strikes after reading your ${t.detectedPatternLabel.toLowerCase()} rhythm.`
    : t.aiDodgeSuccessPct !== null && t.aiDodgeSuccessPct >= 50
    ? `Vikram evaded ${formatPct(t.aiDodgeSuccessPct)} of his dodge attempts by reading your heavier windups.`
    : `Vikram is actively probing your openings (${t.aiBlocksSucceeded} blocks, ${t.aiDodgesSucceeded} evades so far).`;

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#05070c]/88 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-amber-500/30 bg-[#0b101b] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0f1626] px-6 py-4">
          <div className="flex items-center gap-3">
            <Brain className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="font-display text-lg font-bold tracking-wide text-white">
                AI Intelligence Report
              </h2>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>Actual Match Analysis</span>
                <span aria-hidden="true">·</span>
                <span>{t.adaptationPhaseLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize text-amber-300">{hud.difficulty} AI</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Intelligence Report"
            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6 text-sm">
          {/* Overview Adaptation Bar */}
          <section className="rounded-lg border border-white/10 bg-[#080d17] p-4">
            <div className="mb-2 flex items-baseline justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  How Well Vikram Adapted
                </h3>
                <p className="text-xs text-slate-400">
                  Measured directly from the strikes, spacing, and guard habits you showed across
                  all rounds.
                </p>
              </div>
              <span className="font-mono-num text-2xl font-bold text-amber-400">
                {t.adaptationLevel}%
              </span>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-sm bg-slate-900">
              <div
                className="h-full bg-gradient-to-r from-amber-500 via-amber-400 to-cyan-400 transition-[width] duration-200"
                style={{ width: `${t.adaptationLevel}%` }}
              />
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2 text-xs text-slate-300 sm:grid-cols-3">
              <div>
                <span className="text-slate-400">Detected Style: </span>
                <span className="font-semibold text-amber-300">{t.detectedPatternLabel}</span>
              </div>
              <div>
                <span className="text-slate-400">Favorite Strike: </span>
                <span className="font-semibold text-white">{t.mostCommonPlayerAttack}</span>
              </div>
              <div>
                <span className="text-slate-400">Combo Habit: </span>
                <span className="font-semibold text-cyan-300">{t.topSequenceLabel}</span>
              </div>
            </div>
          </section>

          {/* Attack Pattern Recognition */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-base font-bold text-white">
                Attack Pattern Recognition
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Full-match strike breakdown across {t.totalPlayerAttacks} attacks using unified attack
              classifications so Favorite Strike and distribution bars always match.
            </p>

            <div className="grid grid-cols-1 gap-4 rounded-lg border border-white/10 bg-[#080d17] p-4 sm:grid-cols-2">
              <div className="space-y-2.5">
                {t.attackDistribution.map((entry) => (
                  <div key={entry.attackType} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-200">{entry.label}</span>
                      <span className="font-mono-num text-slate-400">
                        {entry.count} strikes ({entry.pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-900">
                      <div
                        className="h-full bg-amber-400 transition-[width] duration-200"
                        style={{ width: `${entry.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col justify-between space-y-2 border-t border-white/10 pt-3 text-xs sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
                <div>
                  <div className="text-slate-400">Your Strike Accuracy</div>
                  <div className="font-mono-num text-lg font-bold text-white">
                    {formatPct(s.accuracyPct)}{' '}
                    <span className="text-xs font-normal text-slate-400">
                      ({s.hitsLanded} landed / {s.attacksAttempted} thrown)
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Preferred Combat Range & Pace</div>
                  <div className="font-mono-num text-sm font-semibold text-slate-200">
                    {hasSamples ? `${t.preferredDistance}m · ${t.avgAttackInterval}s between swings` : 'Waiting for combat data'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Your Guard & Evasion</div>
                  <div className="font-mono-num text-sm font-semibold text-slate-200">
                    {t.playerBlockRatePct}% guard uptime · {t.playerDodgeCount} dodges
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* AI Block, Dodge & Counterattack Statistics */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-base font-bold text-white">
                AI Defense & Counterattack Statistics
              </h3>
            </div>
            <p className="text-xs text-slate-400">{aiDefenseSummary}</p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-white/10 bg-[#080d17] p-3.5">
                <div className="text-xs text-slate-400">AI Block Success</div>
                <div className="font-mono-num mt-1 text-2xl font-bold text-sky-400">
                  {formatPct(t.aiBlockSuccessPct)}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-slate-900">
                  <div
                    className="h-full bg-sky-400"
                    style={{ width: `${t.aiBlockSuccessPct ?? 0}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  Blocked {t.aiBlocksSucceeded} of {t.aiBlocksPerformed} block attempts
                </p>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#080d17] p-3.5">
                <div className="text-xs text-slate-400">AI Dodge Success</div>
                <div className="font-mono-num mt-1 text-2xl font-bold text-emerald-400">
                  {formatPct(t.aiDodgeSuccessPct)}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-slate-900">
                  <div
                    className="h-full bg-emerald-400"
                    style={{ width: `${t.aiDodgeSuccessPct ?? 0}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  Evaded {t.aiDodgesSucceeded} of {t.aiDodgesPerformed} dodge attempts
                </p>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#080d17] p-3.5">
                <div className="text-xs text-slate-400">AI Counterattack Rate</div>
                <div className="font-mono-num mt-1 text-2xl font-bold text-amber-400">
                  {formatPct(t.aiCounterSuccessPct)}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-slate-900">
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${t.aiCounterSuccessPct ?? 0}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  Landed {t.aiCountersLanded} of {t.aiCountersExecuted} counter strikes
                </p>
              </div>
            </div>
          </section>

          {/* Strategy Changes Across Rounds */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-amber-400" />
              <h3 className="font-display text-base font-bold text-white">
                Strategy Changes Across Rounds
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Vikram keeps what he learns in Round 1 and carries it into Rounds 2 and 3.
            </p>

            {t.roundStrategies.length === 0 ? (
              <div className="rounded-lg border border-white/10 bg-[#080d17] p-4 text-xs text-slate-400">
                Play through Rounds 1–3 to see how Vikram’s strategy evolves round by round.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {t.roundStrategies.map((rs) => (
                  <div
                    key={rs.round}
                    className="rounded-lg border border-white/10 bg-[#080d17] p-3.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-amber-300">Round {rs.round}</span>
                      <span className="font-mono-num font-bold text-cyan-300">
                        {rs.adaptationPct}% Adapt
                      </span>
                    </div>
                    <div className="mt-1.5 font-semibold text-white">{rs.primaryStrategy}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      Read: {rs.detectedPattern}
                    </div>
                    <div className="font-mono-num mt-2 border-t border-white/8 pt-2 text-[11px] text-slate-300">
                      Block {rs.blockProbPct}% · Dodge {rs.dodgeProbPct}%
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* AI Adaptation History */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-amber-400" />
                <h3 className="font-display text-base font-bold text-white">
                  AI Adaptation History (Completed Matches)
                </h3>
              </div>
              {hud.matchHistory.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-400 transition-colors hover:bg-white/10 hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear History
                </button>
              )}
            </div>

            {hud.matchHistory.length === 0 ? (
              <div className="rounded-lg border border-white/10 bg-[#080d17] p-4 text-xs text-slate-400">
                Complete a full match to save your performance, top attack, and Vikram’s adaptation
                record here.
              </div>
            ) : (
              <div className="space-y-2">
                {hud.matchHistory.map((m) => (
                  <div
                    key={m.matchId}
                    className="rounded-lg border border-white/10 bg-[#080d17] p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-slate-300">{m.matchId}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize text-slate-300">{m.difficulty}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            m.winner === 'hero'
                              ? 'text-amber-300'
                              : m.winner === 'rival'
                              ? 'text-red-400'
                              : 'text-slate-300'
                          }`}
                        >
                          {m.winner === 'hero'
                            ? 'Victory'
                            : m.winner === 'rival'
                            ? 'Defeat'
                            : 'Draw'}{' '}
                          ({m.score})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            m.validationPassed
                              ? 'bg-emerald-950 text-emerald-300'
                              : 'bg-amber-950 text-amber-300'
                          }`}
                        >
                          {m.validationPassed ? 'Verified' : 'Warning'}
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-400">
                          {m.timestamp}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                      <div>
                        <span className="text-slate-400">AI Adapt: </span>
                        <span className="font-mono-num font-bold text-cyan-300">
                          {m.adaptationLevel}%
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Your Acc: </span>
                        <span className="font-mono-num font-bold text-white">
                          {formatPct(m.playerAccuracyPct)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">AI Defense: </span>
                        <span className="font-mono-num font-bold text-emerald-300">
                          {formatPct(m.aiDefensePct)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Damage / Max: </span>
                        <span className="font-mono-num text-amber-300">
                          {m.damageDealt} / {m.maxCombo}x
                        </span>
                      </div>
                    </div>

                    <div className="mt-1.5 text-[11px] text-slate-400">
                      Top Attack: <span className="text-slate-200">{m.mostCommonPlayerAttack}</span>{' '}
                      <span aria-hidden="true">·</span> Shifts:{' '}
                      <span className="text-slate-200">{m.strategyChangesSummary}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 bg-[#0d1422] px-6 py-3">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Activity className="h-3.5 w-3.5 text-amber-400" />
            <span>100% live combat data — zero simulated estimates</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-amber-500 px-4 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
