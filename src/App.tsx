import { useCallback, useEffect, useRef, useState } from 'react';
import { AIIntelligenceReportModal } from './components/AIIntelligenceReportModal';
import { AccountModalTab, AuthAccountModal } from './components/AuthAccountModal';
import { DeveloperConsole } from './components/DeveloperConsole';
import { GameHUD } from './components/GameHUD';
import { GameMenus, MatchVerificationUiState } from './components/GameMenus';
import { toCompactEventTuple } from './game/combatEvents';
import { MatchCompletionPayload, ShadowClashEngine } from './game/engine';
import {
  AttackKind,
  CombatEvent,
  CORE_ATTACK_TYPES,
  Difficulty,
  GameHudSnapshot,
  MatchComparisonRecord,
  MOVE_DATA,
} from './game/types';
import {
  AuthUser,
  clearAuthToken,
  fetchPlayerMatches,
  fetchPlayerProfile,
  logoutSession,
  setOnUnauthorizedHandler,
  startServerMatch,
  submitServerMatch,
  uploadMatchEventBatch,
  VerifiedMatchRecord,
  VerifiedPlayerProfile,
} from './services/apiClient';

const INITIAL_HUD: GameHudSnapshot = {
  matchId: 'SC-0001',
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
    comboDamage: 0,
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
    comboDamage: 0,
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
    playerSuccessRatePct: null,
    successfulPlayerAttacks: 0,
    totalPlayerAttacks: 0,
    attackDistribution: CORE_ATTACK_TYPES.map((k) => ({
      attackType: k,
      label: MOVE_DATA[k].label,
      count: 0,
      pct: 0,
    })),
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
    aiBlockAttemptPct: null,
    aiBlockSuccessPct: null,
    aiDodgesPerformed: 0,
    aiDodgesSucceeded: 0,
    aiDodgesFailed: 0,
    aiDodgeAttemptPct: null,
    aiDodgeSuccessPct: null,
    aiCountersExecuted: 0,
    aiCountersLanded: 0,
    aiCounterAttemptPct: null,
    aiCounterSuccessPct: null,
    aiDefenseCombinedPct: null,
    decisionSuccessCount: 0,
    decisionFailureCount: 0,
    decisionSuccessRatePct: null,
    recentDecisions: [],
  },
  matchHistory: [],
  combatEvents: [],
  combos: [],
  roundSummaries: [],
  validation: {
    passed: true,
    checks: [],
  },
  stats: {
    attacksAttempted: 0,
    hitsLanded: 0,
    blockedByOpponent: 0,
    missedAttacks: 0,
    damageDealt: 0,
    currentCombo: 0,
    currentComboDamage: 0,
    maxCombo: 0,
    totalCombos: 0,
    bestComboDamage: 0,
    perfectBlocks: 0,
    normalBlocks: 0,
    blocksSuccess: 0,
    blockFailed: 0,
    blockAttempts: 0,
    successfulDodges: 0,
    failedDodges: 0,
    dodgeAttempts: 0,
    counterAttempts: 0,
    countersLanded: 0,
    grabsLanded: 0,
    punishesLanded: 0,
    specialAttacks: 0,
    finishingMoves: 0,
    accuracyPct: null,
    blockSuccessPct: null,
    dodgeSuccessPct: null,
    counterSuccessPct: null,
  },
  muted: false,
};

function mapVerifiedRecordToHistory(
  rec: VerifiedMatchRecord,
  indexFromTop: number,
  total: number
): MatchComparisonRecord {
  return {
    matchId: rec.matchId,
    matchNumber: total - indexFromTop,
    timestamp: rec.timestamp,
    difficulty: rec.difficulty,
    winner: rec.winner,
    score: rec.score,
    adaptationLevel: rec.adaptationLevel,
    playerAccuracyPct: rec.playerAccuracyPct,
    playerSuccessRatePct: rec.playerAccuracyPct,
    aiDefensePct: rec.aiDefensePct,
    aiBlockSuccessPct: rec.aiBlockSuccessPct,
    aiDodgeSuccessPct: rec.aiDodgeSuccessPct,
    aiCounterSuccessPct: rec.aiCounterSuccessPct,
    mostCommonPlayerAttack: rec.mostCommonPlayerAttack,
    strategyChangesSummary: rec.strategyChangesSummary,
    damageDealt: rec.damageDealt,
    maxCombo: rec.maxCombo,
    hitsLanded: rec.hitsLanded,
    attacksAttempted: rec.attacksAttempted,
    validationPassed: rec.validationPassed,
    roundSummaries: rec.roundSummaries,
  };
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ShadowClashEngine | null>(null);
  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [showAiReport, setShowAiReport] = useState(false);
  const [showDevConsole, setShowDevConsole] = useState(false);
  const [accountModalTab, setAccountModalTab] = useState<AccountModalTab | null>(null);

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [playerProfile, setPlayerProfile] = useState<VerifiedPlayerProfile | null>(null);
  const [matchVerification, setMatchVerification] = useState<MatchVerificationUiState>({
    status: 'idle',
  });

  const authUserRef = useRef<AuthUser | null>(null);
  authUserRef.current = authUser;
  const pendingMatchTokenRef = useRef<string | null>(null);
  const pendingMatchStartPromiseRef = useRef<Promise<string | null> | null>(null);
  const flushedSeqRef = useRef<number>(0);
  const uploadChainRef = useRef<Promise<boolean>>(Promise.resolve(true));

  useEffect(() => {
    setOnUnauthorizedHandler(() => {
      setAuthUser(null);
      setPlayerProfile(null);
      setShowDevConsole(false);
      pendingMatchTokenRef.current = null;
      pendingMatchStartPromiseRef.current = null;
    });
    return () => setOnUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    const anyModalOpen = showAiReport || showDevConsole || accountModalTab !== null;
    engineRef.current?.setInputSuspended(anyModalOpen);
  }, [showAiReport, showDevConsole, accountModalTab]);

  const enqueueCompactEventFlush = useCallback((eventsSnapshot: CombatEvent[]): Promise<boolean> => {
    const nextChain = uploadChainRef.current.then(async (prevOk) => {
      if (!prevOk) return false;
      const token =
        pendingMatchTokenRef.current ??
        (pendingMatchStartPromiseRef.current ? await pendingMatchStartPromiseRef.current : null);
      if (!token) return false;

      const unsent = eventsSnapshot.filter((e) => e.seq > flushedSeqRef.current);
      if (unsent.length === 0) return true;

      const CHUNK_SIZE = 120; // ~3.6KB per request (well under 64KB limit)
      for (let i = 0; i < unsent.length; i += CHUNK_SIZE) {
        const chunk = unsent.slice(i, i + CHUNK_SIZE);
        const res = await uploadMatchEventBatch(
          token,
          chunk.map((e) => toCompactEventTuple(e))
        );
        if (!res.ok) {
          return false;
        }
        flushedSeqRef.current = chunk[chunk.length - 1].seq;
      }
      return true;
    });
    uploadChainRef.current = nextChain;
    return nextChain;
  }, []);

  const handleEngineMatchStarted = useCallback((difficulty: Difficulty) => {
    pendingMatchTokenRef.current = null;
    pendingMatchStartPromiseRef.current = null;
    flushedSeqRef.current = 0;
    uploadChainRef.current = Promise.resolve(true);

    if (authUserRef.current?.role === 'player') {
      setMatchVerification({ status: 'idle' });
      pendingMatchStartPromiseRef.current = startServerMatch(difficulty).then((res) => {
        if (res.ok && res.data) {
          pendingMatchTokenRef.current = res.data.matchToken;
          return res.data.matchToken;
        }
        return null;
      });
    } else {
      setMatchVerification({ status: 'practice' });
    }
  }, []);

  const handleEngineRoundCompleted = useCallback(
    (eventsSnapshot: CombatEvent[]) => {
      if (authUserRef.current?.role === 'player') {
        void enqueueCompactEventFlush(eventsSnapshot);
      }
    },
    [enqueueCompactEventFlush]
  );

  const handleEngineMatchCompleted = useCallback(
    (payload: MatchCompletionPayload) => {
      const user = authUserRef.current;
      if (!user || user.role !== 'player') {
        setMatchVerification({ status: 'practice' });
        return;
      }

      setMatchVerification({ status: 'verifying' });
      void (async () => {
        const eventsUploaded = await enqueueCompactEventFlush(payload.events);
        const token = pendingMatchTokenRef.current;
        pendingMatchTokenRef.current = null;
        pendingMatchStartPromiseRef.current = null;

        if (!token || !eventsUploaded) {
          setMatchVerification({
            status: 'rejected',
            message: 'Unable to upload combat event log for verification.',
          });
          return;
        }

        // Compact summary payload (~400 bytes) — detailed events already persisted in DB
        const res = await submitServerMatch({
          matchToken: token,
          adaptationLevel: payload.adaptationLevel,
          aiDefensePct: payload.aiDefensePct,
          aiBlockSuccessPct: payload.aiBlockSuccessPct,
          aiDodgeSuccessPct: payload.aiDodgeSuccessPct,
          aiCounterSuccessPct: payload.aiCounterSuccessPct,
          strategyChangesSummary: payload.strategyChangesSummary,
        });

        if (!res.ok || !res.data) {
          setMatchVerification({
            status: 'rejected',
            message: res.error ?? 'Match verification failed.',
          });
          return;
        }

        setPlayerProfile(res.data.profile);
        setMatchVerification({
          status: 'verified',
          xpEarned: res.data.record.xpEarned,
        });

        const verifiedEntry = mapVerifiedRecordToHistory(
          res.data.record,
          0,
          res.data.profile.matchesPlayed
        );
        engineRef.current?.replaceMatchHistoryEntry(payload.localMatchId, verifiedEntry);
      })();
    },
    [enqueueCompactEventFlush]
  );

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    try {
      const engine = new ShadowClashEngine(
        container,
        (snapshot) => {
          setHud(snapshot);
        },
        {
          onMatchStarted: handleEngineMatchStarted,
          onRoundCompleted: handleEngineRoundCompleted,
          onMatchCompleted: handleEngineMatchCompleted,
        }
      );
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
  }, [handleEngineMatchStarted, handleEngineRoundCompleted, handleEngineMatchCompleted]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'F9') {
        e.preventDefault();
        setShowAiReport(false);
        if (authUserRef.current?.role === 'admin') {
          setAccountModalTab(null);
          setShowDevConsole((prev) => !prev);
        } else {
          setShowDevConsole(false);
          setAccountModalTab('admin');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleAuthSuccess = useCallback(async (user: AuthUser) => {
    setAuthUser(user);
    if (user.role === 'player') {
      const [profRes, matchesRes] = await Promise.all([
        fetchPlayerProfile(),
        fetchPlayerMatches(1, 15),
      ]);
      if (profRes.ok && profRes.data) {
        setPlayerProfile(profRes.data.profile);
      }
      if (matchesRes.ok && matchesRes.data) {
        const list = matchesRes.data.matches;
        const total = matchesRes.data.total || list.length;
        engineRef.current?.setMatchHistory(
          list.map((m, idx) => mapVerifiedRecordToHistory(m, idx, total))
        );
      }
    } else {
      setPlayerProfile(null);
    }
  }, []);

  const handleLogout = useCallback(async () => {
    await logoutSession();
    clearAuthToken();
    setAuthUser(null);
    setPlayerProfile(null);
    setShowDevConsole(false);
    pendingMatchTokenRef.current = null;
    engineRef.current?.setMatchHistory([]);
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
    setAccountModalTab(null);
    setShowAiReport((prev) => !prev);
  }, []);

  const handleOpenDevConsole = useCallback(() => {
    setShowAiReport(false);
    if (authUserRef.current?.role === 'admin') {
      setAccountModalTab(null);
      setShowDevConsole(true);
    } else {
      setShowDevConsole(false);
      setAccountModalTab('admin');
    }
  }, []);

  const handleOpenAccountModal = useCallback((tab: AccountModalTab = 'account') => {
    setShowAiReport(false);
    setShowDevConsole(false);
    setAccountModalTab(tab);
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
        authUser={authUser}
        playerProfile={playerProfile}
        matchVerification={matchVerification}
        onSelectDifficulty={handleSelectDifficulty}
        onStartMatch={handleStartMatch}
        onResume={handleResume}
        onRestart={handleRestart}
        onMainMenu={handleMainMenu}
        onToggleMute={handleToggleMute}
        onOpenAiReport={() => {
          setShowDevConsole(false);
          setAccountModalTab(null);
          setShowAiReport(true);
        }}
        onOpenDeveloperConsole={handleOpenDevConsole}
        onOpenAccountModal={handleOpenAccountModal}
      />

      {showAiReport && (
        <AIIntelligenceReportModal
          hud={hud}
          onClose={() => setShowAiReport(false)}
          onClearHistory={handleClearMatchHistory}
        />
      )}

      {accountModalTab !== null && (
        <AuthAccountModal
          initialTab={accountModalTab}
          authUser={authUser}
          playerProfile={playerProfile}
          onClose={() => setAccountModalTab(null)}
          onAuthSuccess={(u) => void handleAuthSuccess(u)}
          onLogout={() => void handleLogout()}
          onOpenAdminConsole={() => {
            setAccountModalTab(null);
            setShowDevConsole(true);
          }}
        />
      )}

      {showDevConsole && authUser?.role === 'admin' && (
        <DeveloperConsole
          hud={hud}
          onClose={() => setShowDevConsole(false)}
          onClearHistory={handleClearMatchHistory}
        />
      )}
    </main>
  );
}
