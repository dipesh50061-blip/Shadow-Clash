import React from 'react';
import { Brain, Flame, Hand, Pause, Shield, Swords, Volume2, VolumeX, Zap } from 'lucide-react';
import { AttackKind, GameHudSnapshot } from '../game/types';
import { VirtualJoystick } from './VirtualJoystick';

interface GameHUDProps {
  hud: GameHudSnapshot;
  showAiReport: boolean;
  onMove: (x: number, z: number) => void;
  onAction: (action: 'jump' | 'dodge' | 'block' | AttackKind) => void;
  onBlockHold: (held: boolean) => void;
  onPause: () => void;
  onToggleMute: () => void;
  onToggleAiReport: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  showAiReport,
  onMove,
  onAction,
  onBlockHold,
  onPause,
  onToggleMute,
  onToggleAiReport,
}) => {
  const heroHpPct = Math.max(0, Math.min(100, (hud.hero.health / hud.hero.maxHealth) * 100));
  const rivalHpPct = Math.max(0, Math.min(100, (hud.rival.health / hud.rival.maxHealth) * 100));
  const specialReady = hud.hero.meter >= 45 && hud.hero.specialCooldown <= 0;
  const finisherReady =
    hud.hero.meter >= 85 || (hud.rival.health <= 30 && hud.hero.meter >= 50);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 md:p-6">
      {/* Top Fighting HUD: Hero Health | Round & Timer | Rival Health */}
      <div className="mx-auto flex w-full max-w-6xl items-start gap-3 md:gap-6">
        {/* Hero Panel */}
        <div className="flex-1">
          <div className="mb-1.5 flex items-baseline justify-between">
            <div className="flex items-center gap-2.5">
              <span className="font-display text-base font-bold tracking-wide text-slate-100 md:text-lg">
                Aarav
              </span>
              <span className="text-xs font-medium text-sky-400">Hero</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1" aria-label="Hero rounds won">
                {[0, 1].map((idx) => (
                  <span
                    key={idx}
                    className={`h-2.5 w-2.5 rotate-45 border ${
                      idx < hud.heroRoundsWon
                        ? 'border-amber-400 bg-amber-400'
                        : 'border-slate-600 bg-slate-900'
                    }`}
                  />
                ))}
              </div>
              <span className="font-mono-num text-xs font-bold text-slate-200">
                {hud.hero.health}
              </span>
            </div>
          </div>

          {/* Health Bar */}
          <div className="h-4 w-full overflow-hidden rounded-sm border border-white/15 bg-[#0c1018]">
            <div
              className="h-full bg-gradient-to-r from-sky-600 via-sky-500 to-cyan-400 transition-[width] duration-150 ease-out"
              style={{ width: `${heroHpPct}%` }}
            />
          </div>

          {/* Stamina + Special Meter */}
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-[#0c1018]">
              <div
                className="h-full bg-emerald-400 transition-[width] duration-100"
                style={{ width: `${hud.hero.stamina}%` }}
              />
            </div>
            <div className="h-2 w-28 overflow-hidden rounded-sm border border-amber-500/30 bg-[#0c1018]">
              <div
                className={`h-full transition-[width] duration-150 ${
                  finisherReady
                    ? 'bg-amber-400'
                    : specialReady
                    ? 'bg-cyan-400'
                    : 'bg-amber-600/70'
                }`}
                style={{ width: `${hud.hero.meter}%` }}
              />
            </div>
            <span className="font-mono-num w-9 text-right text-[11px] font-semibold text-amber-300">
              {hud.hero.meter}%
            </span>
          </div>
        </div>

        {/* Center Round Timer + Utility Buttons */}
        <div className="pointer-events-auto flex shrink-0 flex-col items-center gap-1.5">
          <div className="flex items-center gap-2 rounded-md border border-white/15 bg-[#0b0f18]/90 px-3.5 py-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              title={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
              className="rounded p-1 text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <div className="flex flex-col items-center px-2">
              <span className="text-[10px] font-semibold tracking-wider text-amber-400">
                Round {hud.round} / {hud.maxRounds}
              </span>
              <span className="font-mono-num text-2xl leading-none font-bold text-white md:text-3xl">
                {String(hud.roundTimer).padStart(2, '0')}
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleAiReport}
              title="AI Intelligence Report"
              className={`rounded p-1 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                showAiReport
                  ? 'bg-amber-500/25 text-amber-300'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Brain className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onPause}
              title="Pause (Esc)"
              className="rounded p-1 text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Rival Panel */}
        <div className="flex-1">
          <div className="mb-1.5 flex items-baseline justify-between">
            <div className="flex items-center gap-2">
              <span className="font-mono-num text-xs font-bold text-slate-200">
                {hud.rival.health}
              </span>
              <div className="flex items-center gap-1" aria-label="Rival rounds won">
                {[0, 1].map((idx) => (
                  <span
                    key={idx}
                    className={`h-2.5 w-2.5 rotate-45 border ${
                      idx < hud.rivalRoundsWon
                        ? 'border-red-500 bg-red-500'
                        : 'border-slate-600 bg-slate-900'
                    }`}
                  />
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-red-400 capitalize">
                AI · {hud.difficulty}
              </span>
              <span className="font-display text-base font-bold tracking-wide text-slate-100 md:text-lg">
                Vikram
              </span>
            </div>
          </div>

          {/* Health Bar (Right-to-Left fill) */}
          <div className="flex h-4 w-full justify-end overflow-hidden rounded-sm border border-white/15 bg-[#0c1018]">
            <div
              className="h-full bg-gradient-to-l from-red-600 via-red-500 to-orange-400 transition-[width] duration-150 ease-out"
              style={{ width: `${rivalHpPct}%` }}
            />
          </div>

          {/* Rival Stamina + Special Meter */}
          <div className="mt-1.5 flex items-center justify-end gap-2">
            <span className="font-mono-num w-9 text-left text-[11px] font-semibold text-red-300">
              {hud.rival.meter}%
            </span>
            <div className="flex h-2 w-28 justify-end overflow-hidden rounded-sm border border-red-500/30 bg-[#0c1018]">
              <div
                className="h-full bg-red-500 transition-[width] duration-150"
                style={{ width: `${hud.rival.meter}%` }}
              />
            </div>
            <div className="flex h-1.5 flex-1 justify-end overflow-hidden rounded-sm bg-[#0c1018]">
              <div
                className="h-full bg-amber-400 transition-[width] duration-100"
                style={{ width: `${hud.rival.stamina}%` }}
              />
            </div>
          </div>

          {/* Persistent AI Adaptation Indicator */}
          <div className="mt-1 flex items-center justify-end gap-2 text-[11px] text-slate-300">
            <span className="rounded border border-cyan-500/25 bg-[#0a111d]/90 px-2 py-0.5 font-medium text-cyan-300">
              AI Adapt <span className="font-mono-num font-bold">{hud.aiTelemetry.adaptationLevel}%</span>
              <span className="hidden text-slate-400 sm:inline">
                {' '}· {hud.aiTelemetry.detectedPatternLabel}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Mid-Screen Floating Combo Counters & Match Callout */}
      <div className="relative flex flex-1 items-center justify-between px-2 md:px-8">
        {/* Hero Combo */}
        <div className="w-48">
          {hud.hero.comboCount >= 2 && (
            <div className="inline-block rounded-md border border-sky-400/30 bg-[#0b101b]/90 px-3.5 py-2">
              <div className="font-display text-3xl leading-none font-bold text-amber-400">
                <span className="font-mono-num">{hud.hero.comboCount}</span> HIT COMBO
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-xs font-medium text-sky-300">
                {hud.hero.lastMoveLabel && <span>{hud.hero.lastMoveLabel}</span>}
                <span className="font-mono-num text-amber-200">{hud.hero.comboDamage} DMG</span>
              </div>
              <div className="mt-1 text-[10px] font-semibold text-amber-300">
                Heavy / Roundhouse → Cyclone Finisher
              </div>
            </div>
          )}
          {hud.hero.canCounter && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded border border-cyan-400/50 bg-[#081b26]/95 px-2.5 py-1 text-xs font-bold text-cyan-300">
              <Zap className="h-3.5 w-3.5" />
              Counter Window Ready
            </div>
          )}
        </div>

        {/* Center Callout */}
        <div className="text-center">
          {hud.calloutText && (
            <div
              className={`font-display rounded-md border border-white/15 bg-[#090d16]/90 px-8 py-3 text-4xl font-bold tracking-wider md:text-6xl ${
                hud.calloutAccent === 'amber'
                  ? 'text-amber-400'
                  : hud.calloutAccent === 'red'
                  ? 'text-red-500'
                  : hud.calloutAccent === 'cyan'
                  ? 'text-cyan-400'
                  : 'text-white'
              }`}
            >
              {hud.calloutText}
            </div>
          )}
        </div>

        {/* Rival Combo */}
        <div className="w-48 text-right">
          {hud.rival.comboCount >= 2 && (
            <div className="inline-block rounded-md border border-red-500/30 bg-[#180c0f]/90 px-3.5 py-2">
              <div className="font-display text-3xl leading-none font-bold text-red-400">
                <span className="font-mono-num">{hud.rival.comboCount}</span> HIT COMBO
              </div>
              {hud.rival.lastMoveLabel && (
                <div className="mt-0.5 text-xs font-medium text-orange-300">
                  {hud.rival.lastMoveLabel}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Twin Control Clusters: Left Joystick | Right Damage & Defense Pad */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: Analog Movement Joystick */}
        <VirtualJoystick onMove={onMove} />

        {/* Bottom-Right: Damage-Dealing Attack Buttons & Defense Controls */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          {/* Grab, Special & Finisher Row */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onAction('grab')}
              style={{ touchAction: 'manipulation' }}
              className="flex min-h-[42px] items-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-800/85 px-3 py-2 text-xs font-bold whitespace-nowrap text-emerald-50 transition-colors hover:bg-emerald-700 active:scale-95"
            >
              <Hand className="h-3.5 w-3.5" />
              <span>Grab</span>
              <span className="font-mono-num text-[10px] opacity-80">G</span>
            </button>

            <button
              type="button"
              disabled={!specialReady}
              onClick={() => onAction('special')}
              style={{ touchAction: 'manipulation' }}
              className={`flex min-h-[42px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
                specialReady
                  ? 'border-cyan-400/60 bg-cyan-600 text-white hover:bg-cyan-500 active:scale-95'
                  : 'cursor-not-allowed border-white/10 bg-[#0b1019]/85 text-slate-500'
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              <span>
                {hud.hero.specialCooldown > 0
                  ? `Special (${hud.hero.specialCooldown}s)`
                  : 'Special'}
              </span>
              <span className="font-mono-num text-[10px] opacity-80">E</span>
            </button>

            <button
              type="button"
              disabled={!finisherReady}
              onClick={() => onAction('finisher')}
              style={{ touchAction: 'manipulation' }}
              className={`flex min-h-[42px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-colors ${
                finisherReady
                  ? 'border-amber-300 bg-amber-500 text-slate-950 hover:bg-amber-400 active:scale-95'
                  : 'cursor-not-allowed border-white/10 bg-[#0b1019]/85 text-slate-500'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>Finisher</span>
              <span className="font-mono-num text-[10px] opacity-80">R</span>
            </button>
          </div>

          {/* Primary Combat Pad: Defense Left + 2x2 Damage Strikes Right */}
          <div className="flex items-end gap-1.5 rounded-xl border border-white/12 bg-[#090d16]/90 p-2 md:gap-2.5 md:p-2.5">
            {/* Defense & Mobility Column */}
            <div className="flex flex-col gap-1.5 border-r border-white/10 pr-2 md:pr-2.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onBlockHold(true);
                }}
                onPointerUp={() => onBlockHold(false)}
                onPointerCancel={() => onBlockHold(false)}
                onPointerLeave={() => onBlockHold(false)}
                style={{ touchAction: 'none' }}
                className={`flex min-h-[40px] items-center justify-between gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors md:px-3 ${
                  hud.hero.isBlocking
                    ? 'border-sky-400 bg-sky-600 text-white'
                    : 'border-white/10 bg-slate-800/95 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5" />
                  Block
                </span>
                <span className="font-mono-num hidden text-[10px] text-slate-400 sm:inline">K</span>
              </button>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onAction('dodge')}
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[40px] rounded-md border border-white/10 bg-slate-800/95 px-2 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-200 transition-colors hover:bg-slate-700 active:scale-95 md:px-2.5"
                >
                  Dodge
                </button>
                <button
                  type="button"
                  onClick={() => onAction('jump')}
                  style={{ touchAction: 'manipulation' }}
                  className="min-h-[40px] rounded-md border border-white/10 bg-slate-800/95 px-2 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-200 transition-colors hover:bg-slate-700 active:scale-95 md:px-2.5"
                >
                  Jump
                </button>
              </div>
            </div>

            {/* 2x2 Damage-Dealing Attack Buttons */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onAction('light_punch')}
                style={{ touchAction: 'manipulation' }}
                className={`flex min-h-[44px] items-center justify-between gap-1.5 rounded-md border px-2.5 py-2 text-xs font-bold whitespace-nowrap transition-colors active:scale-95 md:px-3 ${
                  hud.hero.canCounter
                    ? 'border-cyan-400 bg-cyan-700 text-white hover:bg-cyan-600'
                    : 'border-sky-500/30 bg-sky-900/70 text-slate-100 hover:bg-sky-700'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Swords className="h-3.5 w-3.5 text-sky-300" />
                  Light Punch
                </span>
                <span className="font-mono-num hidden text-[10px] text-sky-200/80 sm:inline">J</span>
              </button>

              <button
                type="button"
                onClick={() => onAction('heavy_punch')}
                style={{ touchAction: 'manipulation' }}
                className="flex min-h-[44px] items-center justify-between gap-1.5 rounded-md border border-amber-500/35 bg-amber-900/55 px-2.5 py-2 text-xs font-bold whitespace-nowrap text-amber-100 transition-colors hover:bg-amber-700/80 active:scale-95 md:px-3"
              >
                <span>Heavy Punch</span>
                <span className="font-mono-num hidden text-[10px] text-amber-200/80 sm:inline">U</span>
              </button>

              <button
                type="button"
                onClick={() => onAction('left_kick')}
                style={{ touchAction: 'manipulation' }}
                className="flex min-h-[44px] items-center justify-between gap-1.5 rounded-md border border-sky-500/30 bg-sky-900/70 px-2.5 py-2 text-xs font-bold whitespace-nowrap text-slate-100 transition-colors hover:bg-sky-700 active:scale-95 md:px-3"
              >
                <span>Low Kick</span>
                <span className="font-mono-num hidden text-[10px] text-sky-200/80 sm:inline">L</span>
              </button>

              <button
                type="button"
                onClick={() => onAction('right_kick')}
                style={{ touchAction: 'manipulation' }}
                className="flex min-h-[44px] items-center justify-between gap-1.5 rounded-md border border-red-500/35 bg-red-900/55 px-2.5 py-2 text-xs font-bold whitespace-nowrap text-red-100 transition-colors hover:bg-red-700/80 active:scale-95 md:px-3"
              >
                <span>Roundhouse</span>
                <span className="font-mono-num hidden text-[10px] text-red-200/80 sm:inline">I</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
