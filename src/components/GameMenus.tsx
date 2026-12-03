import React from 'react';
import { Brain, Play, RotateCcw, Swords, Volume2, VolumeX } from 'lucide-react';
import { Difficulty, GameHudSnapshot } from '../game/types';

interface GameMenusProps {
  hud: GameHudSnapshot;
  onSelectDifficulty: (d: Difficulty) => void;
  onStartMatch: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onToggleMute: () => void;
  onOpenAiLab: () => void;
}

const DIFFICULTIES: { id: Difficulty; label: string; desc: string }[] = [
  { id: 'easy', label: 'Easy', desc: 'Measured pace · Basic strikes' },
  { id: 'medium', label: 'Medium', desc: 'Active blocks · Occasional counters' },
  { id: 'hard', label: 'Hard', desc: 'Strategic dodges · Multi-hit combos' },
  { id: 'expert', label: 'Expert', desc: 'Adaptive pattern reads · Relentless counters' },
];

export const GameMenus: React.FC<GameMenusProps> = ({
  hud,
  onSelectDifficulty,
  onStartMatch,
  onResume,
  onRestart,
  onMainMenu,
  onToggleMute,
  onOpenAiLab,
}) => {
  if (hud.phase === 'menu') {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10">
        {/* Top Row: AI Testing Mode + Sound Toggle */}
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onOpenAiLab}
            className="pointer-events-auto flex items-center gap-2 rounded-md border border-cyan-400/35 bg-[#0b1322]/90 px-3 py-2 text-xs font-semibold text-cyan-300 transition-colors hover:bg-cyan-950"
          >
            <Brain className="h-4 w-4" />
            <span>AI Testing Mode</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/15 bg-[#0b0f18]/90 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800"
          >
            {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span>{hud.muted ? 'Muted' : 'Sound On'}</span>
          </button>
        </div>

        {/* Left-Aligned Hero Lockup Leaving Center-Right 3D Duel Unobstructed */}
        <div className="pointer-events-auto my-auto max-w-md rounded-xl border border-white/12 bg-[#090d16]/90 p-6 md:p-8">
          {/* Bespoke SVG Title Lockup */}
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
            <span>Start Fight</span>
          </button>
        </div>

        {/* Single Flat Control Hint Line */}
        <div className="text-center text-xs font-medium text-slate-300/90">
          WASD Move · J Light · U Heavy · L Low Kick · I Roundhouse · G Grab · K Block · Shift Dodge · Space Jump · E Special · R Finisher
        </div>
      </div>
    );
  }

  if (hud.phase === 'paused') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#05070c]/82 p-4">
        <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#0c111c] p-6">
          <h2 className="font-display mb-1 text-2xl font-bold text-white">Match Paused</h2>
          <p className="mb-5 text-xs text-slate-400">
            Round {hud.round} of {hud.maxRounds} · Difficulty: {hud.difficulty}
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
              onClick={onOpenAiLab}
              className="flex items-center justify-center gap-2 rounded-md border border-cyan-500/30 bg-cyan-950/50 px-4 py-2.5 text-sm font-semibold text-cyan-300 transition-colors hover:bg-cyan-900/60"
            >
              <Brain className="h-4 w-4" />
              Open AI Testing Mode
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
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'match_over') {
    const isVictory = hud.winner === 'hero';
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#05070c]/84 p-4">
        <div className="w-full max-w-md rounded-xl border border-white/15 bg-[#0b101b] p-7">
          <div className="mb-1 flex items-center justify-between text-xs font-semibold tracking-wider text-slate-400">
            <span>Final Score · {hud.heroRoundsWon} — {hud.rivalRoundsWon}</span>
            <span className="text-cyan-400">AI Adapt: {hud.aiTelemetry.adaptationLevel}%</span>
          </div>
          <h2
            className={`font-display mb-2 text-4xl font-bold ${
              isVictory ? 'text-amber-400' : 'text-red-500'
            }`}
          >
            {isVictory ? 'Victory' : hud.winner === 'rival' ? 'Defeat' : 'Draw'}
          </h2>
          <p className="mb-5 text-sm text-slate-300">
            {isVictory
              ? 'You outmatched Vikram across the arena with crisp timing and decisive combos.'
              : 'Vikram adapted to your rhythm and claimed the match. Inspect AI telemetry or strike again.'}
          </p>

          <div className="mb-5 grid grid-cols-3 gap-3 rounded-lg border border-white/10 bg-[#080c14] p-4">
            <div>
              <div className="text-[11px] text-slate-400">Hits Landed</div>
              <div className="font-mono-num text-lg font-bold text-white">
                {hud.stats.hitsLanded}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Max Combo</div>
              <div className="font-mono-num text-lg font-bold text-amber-400">
                {hud.stats.maxCombo}x
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Perfect Blocks</div>
              <div className="font-mono-num text-lg font-bold text-cyan-400">
                {hud.stats.perfectBlocks}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Punishes</div>
              <div className="font-mono-num text-lg font-bold text-amber-300">
                {hud.stats.punishesLanded}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Throws</div>
              <div className="font-mono-num text-lg font-bold text-emerald-400">
                {hud.stats.grabsLanded}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Damage Dealt</div>
              <div className="font-mono-num text-lg font-bold text-white">
                {hud.stats.damageDealt}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="flex gap-3">
              <button
                type="button"
                onClick={onRestart}
                className="flex flex-1 items-center justify-center gap-2 rounded-md bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400"
              >
                <RotateCcw className="h-4 w-4" />
                Restart Match
              </button>
              <button
                type="button"
                onClick={onMainMenu}
                className="rounded-md border border-white/15 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-700"
              >
                Main Menu
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenAiLab}
              className="flex items-center justify-center gap-2 rounded-md border border-cyan-500/35 bg-cyan-950/60 px-4 py-2 text-xs font-semibold text-cyan-300 transition-colors hover:bg-cyan-900/60"
            >
              <Brain className="h-3.5 w-3.5" />
              Inspect AI Telemetry & Match Comparison
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
