import React from 'react';
import { Activity, Brain, Trash2, X } from 'lucide-react';
import { GameHudSnapshot } from '../game/types';

interface AITestingPanelProps {
  hud: GameHudSnapshot;
  onClose: () => void;
  onClearHistory: () => void;
}

export const AITestingPanel: React.FC<AITestingPanelProps> = ({
  hud,
  onClose,
  onClearHistory,
}) => {
  const t = hud.aiTelemetry;

  return (
    <div className="pointer-events-auto fixed inset-y-4 right-4 z-40 flex w-[calc(100vw-2rem)] max-w-md flex-col overflow-hidden rounded-xl border border-cyan-500/30 bg-[#090d16]/96 shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#0d1422] px-4 py-3">
        <div className="flex items-center gap-2">
          <Brain className="h-4 w-4 text-cyan-400" />
          <div>
            <h2 className="font-display text-sm font-bold tracking-wide text-white">
              AI Testing Mode · Telemetry Lab
            </h2>
            <p className="text-[11px] text-slate-400">
              {t.adaptationPhaseLabel} · Active: {hud.aiStrategyLabel}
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

      {/* Scrollable Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {/* Adaptation Meter & Core AI Read */}
        <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-semibold text-slate-300">Adaptation Level</span>
            <span className="font-mono-num text-sm font-bold text-cyan-400">
              {t.adaptationLevel}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-900">
            <div
              className="h-full bg-gradient-to-r from-sky-500 via-cyan-400 to-amber-400 transition-[width] duration-200"
              style={{ width: `${t.adaptationLevel}%` }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px]">
            <span className="text-slate-400">
              Pattern: <strong className="text-amber-300">{t.detectedPatternLabel}</strong>
            </span>
            <span className="font-mono-num text-slate-400">
              Pref Dist: <strong className="text-slate-200">{t.preferredDistance}m</strong> · Pace:{' '}
              <strong className="text-slate-200">{t.avgAttackInterval}s</strong>
            </span>
          </div>
        </div>

        {/* AI Defensive & Counter Performance vs Player Success */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-white/10 bg-[#0c121e] p-2.5">
            <div className="text-[11px] text-slate-400">AI Block %</div>
            <div className="font-mono-num text-lg font-bold text-sky-400">{t.aiBlockPct}%</div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0c121e] p-2.5">
            <div className="text-[11px] text-slate-400">AI Dodge %</div>
            <div className="font-mono-num text-lg font-bold text-emerald-400">{t.aiDodgePct}%</div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0c121e] p-2.5">
            <div className="text-[11px] text-slate-400">AI Counter %</div>
            <div className="font-mono-num text-lg font-bold text-amber-400">{t.aiCounterPct}%</div>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#0c121e] p-2.5">
            <div className="text-[11px] text-slate-400">Player Hits Landed</div>
            <div className="font-mono-num text-lg font-bold text-white">
              {t.successfulPlayerAttacks}/{t.totalPlayerAttacks}{' '}
              <span className="text-xs font-normal text-slate-400">({t.playerSuccessRatePct}%)</span>
            </div>
          </div>
        </div>

        {/* Player Defense Tendencies */}
        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0c121e] px-3 py-2 text-[11px]">
          <span className="text-slate-400">
            Player Block Rate:{' '}
            <strong className="font-mono-num text-slate-200">{t.playerBlockRatePct}%</strong>
          </span>
          <span className="text-slate-400">
            Player Dodges:{' '}
            <strong className="font-mono-num text-slate-200">{t.playerDodgeCount}</strong>
          </span>
        </div>

        {/* Player Attack Distribution (Last 20 Attacks) */}
        <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold text-slate-200">
              Player Attack Distribution (Last 20)
            </span>
            <Activity className="h-3.5 w-3.5 text-slate-400" />
          </div>
          <div className="space-y-2">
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

        {/* Recent AI Decisions & Reasons */}
        <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3">
          <div className="mb-2 font-semibold text-slate-200">AI Decisions & Reasons</div>
          {t.recentDecisions.length === 0 ? (
            <div className="py-2 text-[11px] text-slate-500">
              Start combat to observe live adaptive decisions.
            </div>
          ) : (
            <div className="space-y-2">
              {t.recentDecisions.map((item, idx) => (
                <div
                  key={`${item.timestamp}-${idx}`}
                  className="rounded border border-white/8 bg-[#080d16] px-2.5 py-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-cyan-300">{item.decision}</span>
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

        {/* Cross-Match Performance Comparison */}
        <div className="rounded-lg border border-white/10 bg-[#0c121e] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold text-slate-200">Match Comparison History</span>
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
            <div className="py-2 text-[11px] text-slate-500">
              Complete a match to compare AI adaptation metrics across rounds and rematches.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400">
                    <th className="py-1 pr-2">#</th>
                    <th className="py-1 pr-2">Result</th>
                    <th className="py-1 pr-2">Adapt</th>
                    <th className="py-1 pr-2">Blk/Ddg</th>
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
                        {m.aiBlockPct}%/{m.aiDodgePct}%
                      </td>
                      <td className="py-1.5 text-amber-300">{m.playerSuccessRatePct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
