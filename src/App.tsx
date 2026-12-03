import { useCallback, useEffect, useRef, useState } from 'react';
import { AIIntelligenceReportModal } from './components/AIIntelligenceReportModal';
import { DeveloperConsole } from './components/DeveloperConsole';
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
    specialCooldown: 0,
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
    specialCooldown: 0,
    comboCount: 0,
    lastMoveLabel: '',
    isBlocking: false,
    canCounter: false,
    move: 'idle',
  },
  aiStrategyLabel: 'Ready',
  aiTelemetry: {
    adaptationLevel: 0,
    adaptationPhaseLabel: 'R1 · Observing',
    adaptationBreakdown: {
      sampleCoveragePct: 0,
      patternStrengthPct: 0,
      roundMaturityPct: 0,
      formulaNote:
        '0.35×Samples(n/20) + 0.35×Pattern/Seq + 0.30×RoundPhase (0% until strikes observed)',
      calculationText: '0% (0 strikes observed)',
    },
    detectedPatternLabel: 'Gathering Data',
    mostCommonPlayerAttack: 'None',
    strategyEvolutionSummary: 'Default guard',
    topSequenceLabel: 'No repeated chain yet',
    sequenceRepeatCount: 0,
    preferredDistance: 2.1,
    avgAttackInterval: 1.25,
    playerBlockRatePct: 0,
    playerDodgeCount: 0,
    playerSuccessRatePct: 0,
    successfulPlayerAttacks: 0,
    totalPlayerAttacks: 0,
    attackDistribution: [
      { category: 'Light', count: 0, pct: 0 },
      { category: 'Heavy', count: 0, pct: 0 },
      { category: 'Low Kick', count: 0, pct: 0 },
      { category: 'Grab', count: 0, pct: 0 },
      { category: 'Special', count: 0, pct: 0 },
    ],
    predictedNextAttackLabel: 'Insufficient data',
    predictedNextConfidencePct: 0,
    predictedIntentLabel: 'Observing opening stance',
    beforeAfter: {
      baselineBlockProbPct: 34,
      currentBlockProbPct: 34,
      baselineDodgeProbPct: 22,
      currentDodgeProbPct: 22,
      baselineCounterProbPct: 44,
      currentCounterProbPct: 44,
    },
    roundStrategies: [],
    aiIncomingThreats: 0,
    aiBlocksPerformed: 0,
    aiBlocksSucceeded: 0,
    aiBlocksFailed: 0,
    aiBlockAttemptPct: 0,
    aiBlockSuccessPct: 0,
    aiDodgesPerformed: 0,
    aiDodgesSucceeded: 0,
    aiDodgeAttemptPct: 0,
    aiDodgeSuccessPct: 0,
    aiCountersExecuted: 0,
    aiCountersLanded: 0,
    aiCounterAttemptPct: 0,
    aiCounterSuccessPct: 0,
    aiDefenseCombinedPct: 0,
    decisionSuccessCount: 0,
    decisionFailureCount: 0,
    decisionSuccessRatePct: 0,
    recentDecisions: [],
  },
  matchHistory: [],
  combatEvents: [],
  stats: {
    attacksAttempted: 0,
    hitsLanded: 0,
    blockedByOpponent: 0,
    missedAttacks: 0,
    damageDealt: 0,
    maxCombo: 0,
    totalCombos: 0,
    perfectBlocks: 0,
    normalBlocks: 0,
    blocksSuccess: 0,
    successfulDodges: 0,
    failedDodges: 0,
    countersLanded: 0,
    grabsLanded: 0,
    punishesLanded: 0,
    specialAttacks: 0,
    finishingMoves: 0,
    accuracyPct: 0,
  },
  muted: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ShadowClashEngine | null>(null);
  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [showAiReport, setShowAiReport] = useState(false);
  const [showDevConsole, setShowDevConsole] = useState(false);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'F9') {
        e.preventDefault();
        setShowAiReport(false);
        setShowDevConsole((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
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

  const handleMove = useCallback((x: number, z: number) => {
    engineRef.current?.setVirtualMove(x, z);
  }, []);

  const handleBlockHold = useCallback((held: boolean) => {
    engineRef.current?.setVirtualBlock(held);
  }, []);

  const handleToggleAiReport = useCallback(() => {
    setShowDevConsole(false);
    setShowAiReport((prev) => !prev);
  }, []);

  const handleOpenDevConsole = useCallback(() => {
    setShowAiReport(false);
    setShowDevConsole(true);
  }, []);

  const handleClearMatchHistory = useCallback(() => {
    engineRef.current?.clearMatchHistory();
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
          showAiReport={showAiReport}
          onMove={handleMove}
          onAction={handleAction}
          onBlockHold={handleBlockHold}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
          onToggleAiReport={handleToggleAiReport}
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
        onOpenAiReport={() => {
          setShowDevConsole(false);
          setShowAiReport(true);
        }}
        onOpenDeveloperConsole={handleOpenDevConsole}
      />

      {showAiReport && (
        <AIIntelligenceReportModal
          hud={hud}
          onClose={() => setShowAiReport(false)}
          onClearHistory={handleClearMatchHistory}
        />
      )}

      {showDevConsole && (
        <DeveloperConsole
          hud={hud}
          onClose={() => setShowDevConsole(false)}
          onClearHistory={handleClearMatchHistory}
        />
      )}
    </main>
  );
}
