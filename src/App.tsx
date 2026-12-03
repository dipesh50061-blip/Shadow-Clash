import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { GameMenus } from './components/GameMenus';
import { ShadowClashEngine } from './game/engine';
import { AttackKind, Difficulty, GameHudSnapshot } from './game/types';

const INITIAL_HUD: GameHudSnapshot = {
  phase: 'menu',
  difficulty: 'medium',
  round: 1,
  maxRounds: 3,
  roundTimer: 99,
  heroRoundsWon: 0,
  rivalRoundsWon: 0,
  calloutText: '',
  calloutAccent: 'amber',
  winner: null,
  hero: {
    health: 100,
    maxHealth: 100,
    stamina: 100,
    maxStamina: 100,
    meter: 25,
    comboCount: 0,
    lastMoveLabel: '',
    isBlocking: false,
    canCounter: false,
    move: 'idle',
  },
  rival: {
    health: 100,
    maxHealth: 100,
    stamina: 100,
    maxStamina: 100,
    meter: 25,
    comboCount: 0,
    lastMoveLabel: '',
    isBlocking: false,
    canCounter: false,
    move: 'idle',
  },
  aiStrategyLabel: 'Ready',
  stats: {
    hitsLanded: 0,
    maxCombo: 0,
    countersLanded: 0,
    blocksSuccess: 0,
    damageDealt: 0,
  },
  muted: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ShadowClashEngine | null>(null);
  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    try {
      const engine = new ShadowClashEngine(container, (snapshot) => {
        setHud(snapshot);
      });
      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(
        err instanceof Error ? err.message : 'Unable to initialize 3D WebGL renderer.'
      );
      return undefined;
    }
  }, []);

  const handleSelectDifficulty = useCallback((d: Difficulty) => {
    engineRef.current?.setDifficulty(d);
  }, []);

  const handleStartMatch = useCallback(() => {
    engineRef.current?.startMatch();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const handleRestart = useCallback(() => {
    engineRef.current?.restartMatch();
  }, []);

  const handleMainMenu = useCallback(() => {
    engineRef.current?.returnToMenu();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseGame();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleAction = useCallback((action: 'jump' | 'dodge' | 'block' | AttackKind) => {
    engineRef.current?.triggerPlayerAction(action);
  }, []);

  const handleBlockHold = useCallback((held: boolean) => {
    engineRef.current?.setVirtualBlock(held);
  }, []);

  const showFightingHud = hud.phase !== 'menu';

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#080a0f]">
      {/* Isolated WebGL Mount Container (never re-rendered by HUD state changes) */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#080a0f] p-6">
          <div className="max-w-md rounded-xl border border-red-500/30 bg-[#121622] p-6 text-center">
            <h1 className="font-display mb-2 text-2xl font-bold text-white">
              3D Arena Unavailable
            </h1>
            <p className="text-sm text-slate-300">{webglError}</p>
          </div>
        </div>
      )}

      {showFightingHud && (
        <GameHUD
          hud={hud}
          onAction={handleAction}
          onBlockHold={handleBlockHold}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
        />
      )}

      <GameMenus
        hud={hud}
        onSelectDifficulty={handleSelectDifficulty}
        onStartMatch={handleStartMatch}
        onResume={handleResume}
        onRestart={handleRestart}
        onMainMenu={handleMainMenu}
        onToggleMute={handleToggleMute}
      />
    </main>
  );
}
