import assert from 'node:assert/strict';
import { AdaptiveFighterAI } from './ai';
import { runAiComparisonSuite } from './aiTestRunner';
import { CombatEventSystem } from './combatEvents';
import {
  Difficulty,
  formatPct,
  MatchComparisonRecord,
  MOVE_DATA,
} from './types';

function runAllTests() {
  // ---------------------------------------------------------------------------
  // Test 1: One successful punch
  // ---------------------------------------------------------------------------
  {
    const sys = new CombatEventSystem();
    sys.startNewMatch(1);
    sys.recordAttackStarted(1, 1.0, 'hero', 'rival', 'light_punch');
    const hit = sys.recordCleanHit({
      round: 1,
      timestamp: 1.12,
      attackerId: 'hero',
      defenderId: 'rival',
      attackType: 'light_punch',
      damage: 7,
      isPunish: false,
      brokeGuard: false,
    });
    // Attempt duplicate hit resolution on same attack -> must be ignored (no double-count)
    const dup = sys.recordCleanHit({
      round: 1,
      timestamp: 1.14,
      attackerId: 'hero',
      defenderId: 'rival',
      attackType: 'light_punch',
      damage: 7,
      isPunish: false,
      brokeGuard: false,
    });
    assert.equal(hit.applied, true);
    assert.equal(dup.applied, false);

    const hero = sys.computeFighterStats('hero');
    assert.equal(hero.attacksAttempted, 1);
    assert.equal(hero.hitsLanded, 1);
    assert.equal(hero.missedAttacks, 0);
    assert.equal(hero.damageDealt, 7);
    assert.equal(hero.accuracyPct, 100);
    assert.equal(hero.blockSuccessPct, null);
    assert.equal(formatPct(hero.blockSuccessPct), 'N/A');
    assert.equal(sys.validateMatch().passed, true);
  }

  // ---------------------------------------------------------------------------
  // Test 2: One missed punch
  // ---------------------------------------------------------------------------
  {
    const sys = new CombatEventSystem();
    sys.startNewMatch(2);
    sys.recordAttackStarted(1, 2.0, 'hero', 'rival', 'heavy_punch');
    const missed = sys.recordAttackMissed(1, 2.45, 'hero', 'rival', 'heavy_punch');
    assert.equal(missed, true);
    // Double miss must not count twice
    assert.equal(sys.recordAttackMissed(1, 2.5, 'hero', 'rival', 'heavy_punch'), false);

    const hero = sys.computeFighterStats('hero');
    assert.equal(hero.attacksAttempted, 1);
    assert.equal(hero.hitsLanded, 0);
    assert.equal(hero.missedAttacks, 1);
    assert.equal(hero.damageDealt, 0);
    assert.equal(hero.accuracyPct, 0);
    assert.equal(sys.validateMatch().passed, true);
  }

  // ---------------------------------------------------------------------------
  // Test 3: One successful block (including chip damage integrity)
  // ---------------------------------------------------------------------------
  {
    const sys = new CombatEventSystem();
    sys.startNewMatch(3);
    sys.recordAttackStarted(1, 3.0, 'hero', 'rival', 'heavy_punch');
    const blocked = sys.recordBlockSuccess(1, 3.22, 'hero', 'rival', false, 3.5, 'heavy_punch');
    assert.equal(blocked, true);

    const hero = sys.computeFighterStats('hero');
    const rival = sys.computeFighterStats('rival');
    assert.equal(hero.attacksAttempted, 1);
    assert.equal(hero.hitsLanded, 0);
    assert.equal(hero.blockedByOpponent, 1);
    assert.equal(hero.damageDealt, 3.5);
    assert.equal(rival.blocksSuccess, 1);
    assert.equal(rival.blockAttempts, 1);
    assert.equal(rival.blockSuccessPct, 100);
    assert.equal(sys.validateMatch().passed, true);
  }

  // ---------------------------------------------------------------------------
  // Test 4: One successful dodge
  // ---------------------------------------------------------------------------
  {
    const sys = new CombatEventSystem();
    sys.startNewMatch(4);
    sys.recordAttackStarted(1, 4.0, 'hero', 'rival', 'right_kick');
    const dodged = sys.recordDodgeSuccess(1, 4.21, 'hero', 'rival', 'right_kick');
    assert.equal(dodged, true);

    const hero = sys.computeFighterStats('hero');
    const rival = sys.computeFighterStats('rival');
    assert.equal(hero.attacksAttempted, 1);
    assert.equal(hero.hitsLanded, 0);
    assert.equal(hero.missedAttacks, 1);
    assert.equal(rival.successfulDodges, 1);
    assert.equal(rival.dodgeAttempts, 1);
    assert.equal(rival.dodgeSuccessPct, 100);
    assert.equal(sys.validateMatch().passed, true);
  }

  // ---------------------------------------------------------------------------
  // Test 5: One successful counterattack + missed counter (strictly <= 100%)
  // ---------------------------------------------------------------------------
  {
    const sys = new CombatEventSystem();
    sys.startNewMatch(5);
    sys.recordAttackStarted(1, 5.0, 'rival', 'hero', 'counter');
    sys.recordCleanHit({
      round: 1,
      timestamp: 5.1,
      attackerId: 'rival',
      defenderId: 'hero',
      attackType: 'counter',
      damage: 20,
      isPunish: true,
      brokeGuard: false,
    });
    // A second counter attempt that misses -> 1 of 2 = 50%, never > 100%
    sys.recordAttackStarted(1, 6.0, 'rival', 'hero', 'counter');
    sys.recordAttackMissed(1, 6.3, 'rival', 'hero', 'counter');

    const rival = sys.computeFighterStats('rival');
    assert.equal(rival.counterAttempts, 2);
    assert.equal(rival.countersLanded, 1);
    assert.equal(rival.counterSuccessPct, 50);
    assert.ok(rival.counterSuccessPct !== null && rival.counterSuccessPct <= 100);
    assert.equal(sys.validateMatch().passed, true);
  }

  // ---------------------------------------------------------------------------
  // Test 6: A three-hit combo (live state matches final stats & event history)
  // ---------------------------------------------------------------------------
  {
    const sys = new CombatEventSystem();
    sys.startNewMatch(6);
    const seq: Array<{ kind: 'light_punch' | 'light_punch_2' | 'heavy_punch'; t: number; dmg: number }> = [
      { kind: 'light_punch', t: 1.0, dmg: 7 },
      { kind: 'light_punch_2', t: 1.35, dmg: 8 },
      { kind: 'heavy_punch', t: 1.75, dmg: 16 },
    ];
    for (const s of seq) {
      sys.recordAttackStarted(1, s.t, 'hero', 'rival', s.kind);
      sys.recordCleanHit({
        round: 1,
        timestamp: s.t + 0.09,
        attackerId: 'hero',
        defenderId: 'rival',
        attackType: s.kind,
        damage: s.dmg,
        isPunish: false,
        brokeGuard: false,
      });
    }

    const active = sys.getActiveCombo('hero');
    assert.equal(active.hits, 3);
    assert.equal(active.damage, 31);

    // Expire combo window (1.4s)
    sys.tickComboTimers(1.5);
    assert.equal(sys.getActiveCombo('hero').hits, 0);

    const hero = sys.computeFighterStats('hero');
    assert.equal(hero.hitsLanded, 3);
    assert.equal(hero.maxCombo, 3);
    assert.equal(hero.totalCombos, 1);
    assert.equal(hero.bestComboDamage, 31);
    assert.equal(hero.damageDealt, 31);
    assert.equal(sys.validateMatch().passed, true);
  }

  // ---------------------------------------------------------------------------
  // Test 7: A finisher
  // ---------------------------------------------------------------------------
  {
    const sys = new CombatEventSystem();
    sys.startNewMatch(7);
    sys.recordAttackStarted(1, 10.0, 'hero', 'rival', 'finisher');
    sys.recordCleanHit({
      round: 1,
      timestamp: 10.35,
      attackerId: 'hero',
      defenderId: 'rival',
      attackType: 'finisher',
      damage: MOVE_DATA.finisher.damage,
      isPunish: false,
      brokeGuard: false,
    });

    const hero = sys.computeFighterStats('hero');
    assert.equal(hero.finishingMoves, 1);
    assert.equal(hero.hitsLanded, 1);
    assert.equal(hero.damageDealt, MOVE_DATA.finisher.damage);
    assert.ok(sys.getAllEvents().some((e) => e.type === 'FINISHER_HIT'));
    assert.equal(sys.validateMatch().passed, true);
  }

  // ---------------------------------------------------------------------------
  // Test 8: Complete 3-round match + AI distribution & validation invariants
  // ---------------------------------------------------------------------------
  {
    const sys = new CombatEventSystem();
    const ai = new AdaptiveFighterAI(() => 0.25);
    sys.startNewMatch(8);
    ai.resetMatch('medium');

    // Round 1: Hero wins with 3x Jab + 1x Low Kick
    for (let i = 0; i < 4; i++) {
      const kind = i < 3 ? 'light_punch' : 'left_kick';
      const t = 2 + i * 1.8;
      ai.update({
        distance: 1.8,
        aiHealthRatio: 0.8,
        aiStamina: 90,
        aiMeter: 30,
        aiSpecialCooldown: 0,
        aiMove: 'idle',
        aiCanCounter: false,
        aiBusy: false,
        playerMove: kind,
        playerMoveTime: 0.05,
        playerIsBlocking: false,
        playerHealthRatio: 1.0,
        playerIsAttacking: true,
        playerInRecovery: false,
        round: 1,
        difficulty: 'medium',
        elapsed: t,
        dt: 0.05,
      });
      sys.recordAttackStarted(1, t, 'hero', 'rival', kind);
      sys.recordCleanHit({
        round: 1,
        timestamp: t + 0.1,
        attackerId: 'hero',
        defenderId: 'rival',
        attackType: kind,
        damage: MOVE_DATA[kind].damage,
        isPunish: false,
        brokeGuard: false,
      });
    }
    sys.completeRound(1, 12.0, 'hero');
    ai.resetRound();

    // Round 2: Rival lands a counter, Hero lands 2 jabs
    sys.recordAttackStarted(2, 15.0, 'rival', 'hero', 'counter');
    sys.recordCleanHit({
      round: 2,
      timestamp: 15.1,
      attackerId: 'rival',
      defenderId: 'hero',
      attackType: 'counter',
      damage: 20,
      isPunish: true,
      brokeGuard: false,
    });
    for (let i = 0; i < 2; i++) {
      const t = 18 + i * 1.8;
      sys.recordAttackStarted(2, t, 'hero', 'rival', 'light_punch');
      sys.recordCleanHit({
        round: 2,
        timestamp: t + 0.1,
        attackerId: 'hero',
        defenderId: 'rival',
        attackType: 'light_punch',
        damage: 7,
        isPunish: false,
        brokeGuard: false,
      });
    }
    sys.completeRound(2, 24.0, 'rival');
    ai.resetRound();

    // Round 3: Hero lands 1 Heavy Hook + 1 Finisher
    sys.recordAttackStarted(3, 28.0, 'hero', 'rival', 'heavy_punch');
    sys.recordCleanHit({
      round: 3,
      timestamp: 28.2,
      attackerId: 'hero',
      defenderId: 'rival',
      attackType: 'heavy_punch',
      damage: 16,
      isPunish: false,
      brokeGuard: false,
    });
    sys.recordAttackStarted(3, 30.0, 'hero', 'rival', 'finisher');
    sys.recordCleanHit({
      round: 3,
      timestamp: 30.3,
      attackerId: 'hero',
      defenderId: 'rival',
      attackType: 'finisher',
      damage: 40,
      isPunish: false,
      brokeGuard: false,
    });
    sys.completeRound(3, 32.0, 'hero');

    const validation = sys.validateMatch();
    assert.equal(validation.passed, true, JSON.stringify(validation.checks));

    const stats = sys.computeFighterStats('hero');
    const telemetry = ai.getTelemetry(3, sys);
    const summaries = sys.getRoundSummaries();
    assert.equal(summaries.length, 3);
    assert.equal(stats.hitsLanded, 8);
    assert.equal(stats.damageDealt, 7 + 7 + 7 + 10 + 7 + 7 + 16 + 40);
    // Attack distribution and mostCommonPlayerAttack MUST agree (5 Jabs out of 8 = 63%)
    assert.equal(telemetry.attackDistribution[0].label, 'Jab');
    assert.equal(telemetry.attackDistribution[0].count, 5);
    assert.equal(telemetry.mostCommonPlayerAttack, 'Jab (63%)');
    assert.ok(telemetry.aiCounterSuccessPct === 100);
  }

  // ---------------------------------------------------------------------------
  // Test 9: Match restart clears active state cleanly
  // ---------------------------------------------------------------------------
  {
    const sys = new CombatEventSystem();
    const ai = new AdaptiveFighterAI();
    sys.startNewMatch(9);
    ai.resetMatch('hard');
    sys.recordAttackStarted(1, 1.0, 'hero', 'rival', 'light_punch');
    sys.recordCleanHit({
      round: 1,
      timestamp: 1.1,
      attackerId: 'hero',
      defenderId: 'rival',
      attackType: 'light_punch',
      damage: 7,
      isPunish: false,
      brokeGuard: false,
    });
    assert.equal(sys.computeFighterStats('hero').hitsLanded, 1);

    // Restart match
    sys.startNewMatch(10);
    ai.resetMatch('hard');
    const restarted = sys.computeFighterStats('hero');
    const restartedTel = ai.getTelemetry(1, sys);
    assert.equal(sys.getMatchId(), 'SC-0010');
    assert.equal(restarted.attacksAttempted, 0);
    assert.equal(restarted.hitsLanded, 0);
    assert.equal(restarted.damageDealt, 0);
    assert.equal(restarted.maxCombo, 0);
    assert.equal(restarted.accuracyPct, null);
    assert.equal(restartedTel.adaptationLevel, 0);
    assert.equal(restartedTel.mostCommonPlayerAttack, 'None');
    assert.equal(sys.getAllEvents().length, 0);
    assert.equal(sys.getRoundSummaries().length, 0);
  }

  // ---------------------------------------------------------------------------
  // Test 10: Match history persistence & AI comparison suite invariants
  // ---------------------------------------------------------------------------
  {
    const sys = new CombatEventSystem();
    sys.startNewMatch(11);
    sys.recordAttackStarted(1, 1.0, 'hero', 'rival', 'light_punch');
    sys.recordCleanHit({
      round: 1,
      timestamp: 1.1,
      attackerId: 'hero',
      defenderId: 'rival',
      attackType: 'light_punch',
      damage: 7,
      isPunish: false,
      brokeGuard: false,
    });
    sys.completeRound(1, 5.0, 'hero');
    const stats = sys.computeFighterStats('hero');
    const validation = sys.validateMatch();
    const record: MatchComparisonRecord = {
      matchId: sys.getMatchId(),
      matchNumber: 11,
      timestamp: '12:00',
      difficulty: 'medium',
      winner: 'hero',
      score: '2 - 0',
      adaptationLevel: 25,
      playerAccuracyPct: stats.accuracyPct,
      playerSuccessRatePct: stats.accuracyPct,
      aiDefensePct: null,
      aiBlockSuccessPct: null,
      aiDodgeSuccessPct: null,
      aiCounterSuccessPct: null,
      mostCommonPlayerAttack: sys.computeAttackDistribution('hero').mostCommonLabel,
      strategyChangesSummary: 'R1: Footwork',
      damageDealt: stats.damageDealt,
      maxCombo: stats.maxCombo,
      hitsLanded: stats.hitsLanded,
      attacksAttempted: stats.attacksAttempted,
      validationPassed: validation.passed,
      roundSummaries: sys.getRoundSummaries(),
    };

    const serialized = JSON.stringify([record]);
    const reloaded = JSON.parse(serialized) as MatchComparisonRecord[];
    assert.equal(reloaded[0].matchId, 'SC-0011');
    assert.equal(reloaded[0].validationPassed, true);
    assert.equal(reloaded[0].damageDealt, 7);
    assert.equal(reloaded[0].hitsLanded, 1);
    assert.equal(reloaded[0].aiCounterSuccessPct, null);
    assert.equal(formatPct(reloaded[0].aiCounterSuccessPct), 'N/A');
    assert.equal(reloaded[0].roundSummaries.length, 1);

    const diffs: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];
    for (const d of diffs) {
      const results = runAiComparisonSuite(d);
      assert.equal(results.length, 3);
      for (const r of results) {
        assert.equal(r.reproducibleVerified, true);
        assert.ok(r.countersLanded <= r.counterExecCount);
        assert.ok(r.adaptationLevel > 0);
      }
    }
  }

  console.log('ALL 10 COMBAT INTEGRITY REGRESSION TESTS PASSED');
}

runAllTests();
