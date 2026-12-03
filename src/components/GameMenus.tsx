import React from 'react';
import {
  Brain,
  Lock,
  Play,
  RotateCcw,
  ShieldCheck,
  Swords,
  Terminal,
  Trophy,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { generatePlayerCoachingAnalysis } from '../game/coaching';
import { Difficulty, formatPct, GameHudSnapshot } from '../game/types';
import type { AuthUser, VerifiedPlayerProfile } from '../services/apiClient';
import type { AccountModalTab } from './AuthAccountModal';

export interface MatchVerificationUiState {
  status: 'idle' | 'verifying' | 'verified' | 'rejected' | 'practice';
  message?: string;
  xpEarned?: number;
}

interface GameMenusProps {
  hud: GameHudSnapshot;
  authUser: AuthUser | null;
  playerProfile: VerifiedPlayerProfile | null;
  matchVerification: MatchVerificationUiState;
  onSelectDifficulty: (d: Difficulty) => void;
  onStartMatch: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onToggleMute: () => void;
  onOpenAiReport: () => void;
  onOpenDeveloperConsole: () => void;
  onOpenAccountModal: (tab?: AccountModalTab) => void;
}

const DIFFICULTIES: { id: Difficulty; label: string; desc: string }[] = [
  { id: 'easy', label: 'Easy', desc: 'Measured pace · Basic strikes' },
  { id: 'medium', label: 'Medium', desc: 'Active blocks · Occasional counters' },
  { id: 'hard', label: 'Hard', desc: 'Strategic dodges · Multi-hit combos' },
  { id: 'expert', label: 'Expert', desc: 'Adaptive pattern reads · Relentless counters' },
];

export const GameMenus: React.FC<GameMenusProps> = ({
  hud,
  authUser,
  playerProfile,
  matchVerification,
  onSelectDifficulty,
  onStartMatch,
  onResume,
  onRestart,
  onMainMenu,
  onToggleMute,
  onOpenAiReport,
  onOpenDeveloperConsole,
  onOpenAccountModal,
}) => {
  const isAdmin = authUser?.role === 'admin';

  if (hud.phase === 'menu') {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10">
        {/* Top Row: Account, Leaderboard, AI Intelligence Report + Sound Toggle */}
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => onOpenAccountModal('account')}
            className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/15 bg-[#0b101b]/92 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors hover:bg-slate-800"
          >
            <UserCheck className="h-4 w-4 text-emerald-400" />
            <span>
              {authUser
                ? authUser.role === 'admin'
                  ? 'Admin Session'
                  : `${authUser.username} · ${playerProfile?.rankTier ?? 'Initiate'}`
                : 'Sign In / Ranked'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenAccountModal('leaderboard')}
            className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/15 bg-[#0b101b]/92 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800"
          >
            <Trophy className="h-4 w-4 text-amber-400" />
            <span>Leaderboard</span>
          </button>

          <button
            type="button"
            onClick={onOpenAiReport}
            className="pointer-events-auto flex items-center gap-2 rounded-md border border-amber-400/35 bg-[#0b101b]/92 px-3.5 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-950/70"
          >
            <Brain className="h-4 w-4" />
            <span>AI Intelligence Report</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/15 bg-[#0b0f18]/92 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800"
          >
            {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span>{hud.muted ? 'Muted' : 'Sound On'}</span>
          </button>
        </div>

        {/* Left-Aligned Hero Lockup Leaving Center-Right 3D Duel Unobstructed */}
        <div className="pointer-events-auto my-auto max-w-md rounded-xl border border-white/12 bg-[#090d16]/92 p-6 md:p-8">
          <svg
            viewBox="0 0 360 76"
            className="mb-3 h-14 w-full max-w-[320px]"
            role="img"
            aria-label="Shadow Clash"
          >
            <defs>
              <linearGradient id="scTitleGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#f8fafc" />
                <stop offset="65%" stopColor="#fbbf24" />
                <stop offset="100%" stopColor="#ef4444" />
              </linearGradient>
            </defs>
            <path d="M4 62 L356 62" stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="2" />
            <text
              x="4"
              y="46"
              fill="url(#scTitleGrad)"
              fontFamily="'Chakra Petch', sans-serif"
              fontWeight="700"
              fontSize="44"
              letterSpacing="2"
            >
              SHADOW CLASH
            </text>
            <text
              x="6"
              y="74"
              fill="#94a3b8"
              fontFamily="'Plus Jakarta Sans', sans-serif"
              fontWeight="600"
              fontSize="11"
              letterSpacing="3"
            >
              ADAPTIVE AI COMBAT · 3 ROUNDS
            </text>
          </svg>

          <p className="mb-5 text-sm leading-relaxed text-slate-300">
            Step onto the stone terrace as Aarav and face Vikram, a persistent adaptive rival who
            remembers your habits across all three rounds.
          </p>

          {/* AI Difficulty Selector */}
          <div className="mb-5">
            <div className="mb-2 text-xs font-semibold text-slate-400">Opponent Difficulty</div>
            <div className="grid grid-cols-2 gap-2">
              {DIFFICULTIES.map((d) => {
                const active = hud.difficulty === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onSelectDifficulty(d.id)}
                    className={`rounded-md border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-amber-400 bg-amber-500/15 text-white'
                        : 'border-white/10 bg-slate-900/80 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="text-xs font-bold">{d.label}</div>
                    <div className="truncate text-[11px] text-slate-400">{d.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={onStartMatch}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-amber-500 px-5 py-3 font-display text-base font-bold tracking-wide text-slate-950 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-white"
          >
            <Swords className="h-5 w-5" />
            <span>{authUser?.role === 'player' ? 'Start Ranked Fight' : 'Start Practice Fight'}</span>
          </button>
        </div>

        {/* Bottom Row: Controls + Protected Developer Console Entry */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-300/90">
          <div>
            WASD Move · J Light · U Heavy · L Low Kick · I Roundhouse · G Grab · K Block · Shift Dodge · Space Jump · E Special · R Finisher
          </div>
          <button
            type="button"
            onClick={onOpenDeveloperConsole}
            className="pointer-events-auto flex items-center gap-1.5 text-[11px] font-medium text-slate-500 transition-colors hover:text-cyan-300"
          >
            {isAdmin ? <Terminal className="h-3 w-3 text-cyan-400" /> : <Lock className="h-3 w-3" />}
            <span>Developer Console</span>
          </button>
        </div>
      </div>
    );
  }

  if (hud.phase === 'paused') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#05070c]/84 p-4">
        <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#0c111c] p-6">
          <h2 className="font-display mb-1 text-2xl font-bold text-white">Match Paused</h2>
          <p className="mb-5 text-xs text-slate-400">
            Round {hud.round} of {hud.maxRounds} ·{' '}
            <span className="capitalize">{hud.difficulty}</span>
          </p>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="flex items-center justify-center gap-2 rounded-md bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400"
            >
              <Play className="h-4 w-4" />
              Resume Fight
            </button>
            <button
              type="button"
              onClick={onOpenAiReport}
              className="flex items-center justify-center gap-2 rounded-md border border-amber-500/35 bg-amber-950/40 px-4 py-2.5 text-sm font-semibold text-amber-300 transition-colors hover:bg-amber-900/50"
            >
              <Brain className="h-4 w-4" />
              AI Intelligence Report
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="flex items-center justify-center gap-2 rounded-md border border-white/15 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
              Restart Match
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="flex items-center justify-center gap-2 rounded-md border border-white/15 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-700"
            >
              {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              {hud.muted ? 'Unmute Sound' : 'Mute Sound'}
            </button>
            <button
              type="button"
              onClick={onMainMenu}
              className="rounded-md border border-white/10 bg-transparent px-4 py-2 text-xs font-semibold text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
            >
              Return to Main Menu
            </button>
            <button
              type="button"
              onClick={onOpenDeveloperConsole}
              className="mt-1 flex items-center justify-center gap-1.5 pt-2 text-[11px] font-medium text-slate-500 transition-colors hover:text-cyan-300"
            >
              {isAdmin ? <Terminal className="h-3 w-3 text-cyan-400" /> : <Lock className="h-3 w-3" />}
              Developer Console
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'match_over') {
    const isVictory = hud.winner === 'hero';
    const s = hud.stats;
    const t = hud.aiTelemetry;
    const coaching = generatePlayerCoachingAnalysis(s, t, hud.winner);

    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#05070c]/88 p-4">
        <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-amber-500/30 bg-[#0b101b] shadow-2xl">
          {/* Header Banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-[#0f1626] px-6 py-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-400">
                <span>Post-Match Analysis</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-slate-200">
                  Final Score {hud.heroRoundsWon} — {hud.rivalRoundsWon}
                </span>
                <span aria-hidden="true">·</span>
                <span className="capitalize text-slate-200">{hud.difficulty}</span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-3">
                <h2
                  className={`font-display text-3xl font-bold md:text-4xl ${
                    isVictory
                      ? 'text-amber-400'
                      : hud.winner === 'rival'
                      ? 'text-red-400'
                      : 'text-slate-100'
                  }`}
                >
                  {isVictory ? 'Victory' : hud.winner === 'rival' ? 'Defeat' : 'Draw'}
                </h2>
                {matchVerification.status === 'verified' && (
                  <span className="flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Server Verified (+{matchVerification.xpEarned ?? 0} XP)
                  </span>
                )}
                {matchVerification.status === 'verifying' && (
                  <span className="rounded-md border border-cyan-500/35 bg-cyan-950/60 px-2.5 py-1 text-[11px] font-semibold text-cyan-300">
                    Verifying match log...
                  </span>
                )}
                {matchVerification.status === 'rejected' && (
                  <span className="rounded-md border border-red-500/35 bg-red-950/60 px-2.5 py-1 text-[11px] font-semibold text-red-300">
                    {matchVerification.message ?? 'Match verification rejected'}
                  </span>
                )}
                {matchVerification.status === 'practice' && (
                  <button
                    type="button"
                    onClick={() => onOpenAccountModal('account')}
                    className="rounded-md border border-white/15 bg-slate-800/80 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:bg-slate-700"
                  >
                    Local Practice · Sign in for Ranked XP
                  </button>
                )}
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs text-slate-400">Player Performance</div>
              <div className="font-display text-2xl font-bold text-amber-300">
                Rank {coaching.performanceGrade}{' '}
                <span className="text-sm font-semibold text-slate-300">
                  · {coaching.performanceLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-6">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Left Column: Match Stats & Performance Bars */}
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-white/10 bg-[#080d17] p-4">
                  <div>
                    <div className="text-xs text-slate-400">Total Hits</div>
                    <div className="font-mono-num text-2xl font-bold text-white">
                      {s.hitsLanded}
                      <span className="text-xs font-normal text-slate-400">
                        {' '}
                        / {s.attacksAttempted}
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Total Damage</div>
                    <div className="font-mono-num text-2xl font-bold text-amber-400">
                      {s.damageDealt}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Maximum Combo</div>
                    <div className="font-mono-num text-2xl font-bold text-amber-300">
                      {s.maxCombo}x
                      {s.bestComboDamage > 0 && (
                        <span className="ml-1.5 text-xs font-normal text-slate-400">
                          ({s.bestComboDamage} dmg)
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">AI Adaptation</div>
                    <div className="font-mono-num text-2xl font-bold text-cyan-300">
                      {t.adaptationLevel}%
                    </div>
                  </div>
                </div>

                {/* Clear Performance Visualizations */}
                <div className="space-y-3 rounded-lg border border-white/10 bg-[#080d17] p-4">
                  <div className="text-xs font-semibold text-slate-200">
                    Combat Performance Breakdown
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-400">Strike Accuracy</span>
                      <span className="font-mono-num font-bold text-white">
                        {formatPct(s.accuracyPct)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-900">
                      <div
                        className="h-full bg-amber-400"
                        style={{ width: `${s.accuracyPct ?? 0}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-400">Defense Timing (Blocks & Dodges)</span>
                      <span className="font-mono-num font-bold text-sky-300">
                        {formatPct(coaching.defenseSuccessPct)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-900">
                      <div
                        className="h-full bg-sky-400"
                        style={{ width: `${coaching.defenseSuccessPct ?? 0}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-400">AI Adaptation Pressure</span>
                      <span className="font-mono-num font-bold text-cyan-300">
                        {t.adaptationLevel}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-900">
                      <div
                        className="h-full bg-cyan-400"
                        style={{ width: `${t.adaptationLevel}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-center text-xs">
                    <div>
                      <div className="font-mono-num font-bold text-white">
                        {s.perfectBlocks} / {s.normalBlocks}
                      </div>
                      <div className="text-[11px] text-slate-400">Perf / Norm Blk</div>
                    </div>
                    <div>
                      <div className="font-mono-num font-bold text-emerald-300">
                        {s.successfulDodges} / {s.failedDodges}
                      </div>
                      <div className="text-[11px] text-slate-400">Dodges W / L</div>
                    </div>
                    <div>
                      <div className="font-mono-num font-bold text-amber-300">
                        {s.countersLanded} / {s.grabsLanded}
                      </div>
                      <div className="text-[11px] text-slate-400">Ctr / Throws</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: AI Read & Personalized Improvement Suggestions */}
              <div className="space-y-4">
                <div className="space-y-2.5 rounded-lg border border-white/10 bg-[#080d17] p-4 text-xs">
                  <div className="font-semibold text-amber-300">How Vikram Read Your Style</div>
                  <div className="grid grid-cols-1 gap-2">
                    <div>
                      <div className="text-slate-400">Detected Fighting Style</div>
                      <div className="font-semibold text-white">{coaching.styleSummary}</div>
                    </div>
                    <div>
                      <div className="text-slate-400">Most Common Player Attack</div>
                      <div className="font-semibold text-amber-300">
                        {t.mostCommonPlayerAttack}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">AI Strategy Changes</div>
                      <div className="leading-relaxed text-slate-200">
                        {coaching.strategyPlainSummary}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 rounded-lg border border-amber-500/25 bg-[#080d17] p-4">
                  <div className="text-xs font-semibold text-amber-300">
                    Personalized Improvement Suggestions
                  </div>
                  <div className="space-y-2.5">
                    {coaching.tips.map((tip) => (
                      <div key={tip.title} className="border-t border-white/8 pt-2 first:border-t-0 first:pt-0">
                        <div className="text-xs font-semibold text-white">{tip.title}</div>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">
                          {tip.advice}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Actions Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#0d1422] px-6 py-4">
            <button
              type="button"
              onClick={onOpenAiReport}
              className="flex items-center gap-2 rounded-md border border-amber-400/40 bg-amber-950/40 px-4 py-2.5 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-900/50"
            >
              <Brain className="h-4 w-4" />
              <span>AI Intelligence Report</span>
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onMainMenu}
                className="rounded-md border border-white/15 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700"
              >
                Main Menu
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="flex items-center gap-2 rounded-md bg-amber-500 px-5 py-2.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Rematch</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
