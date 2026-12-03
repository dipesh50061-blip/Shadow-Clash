import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createSecurityApp } from '../../server/app.ts';
import { ServerSecurityStore } from '../../server/store.ts';
import { toCompactEventTuple } from './combatEvents.ts';
import type { CombatEvent } from './types.ts';

function collectFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

function buildValidTwoRoundKoEvents(matchId: string): CombatEvent[] {
  const events: CombatEvent[] = [];
  let seq = 0;

  for (const round of [1, 2]) {
    const baseTs = round === 1 ? 1.0 : 20.0;
    for (let i = 0; i < 3; i++) {
      const tsStart = Number((baseTs + i * 2.0).toFixed(2));
      const tsHit = Number((tsStart + 0.35).toFixed(2));
      const atkId = `EVT-${matchId}-${++seq}`;
      events.push({
        eventId: atkId,
        seq,
        matchId,
        round,
        attackerId: 'hero',
        defenderId: 'rival',
        attackType: 'finisher',
        timestamp: tsStart,
        damage: 0,
        detail: 'Hero initiated Shadow Dragon Finisher',
        type: 'ATTACK_STARTED',
      });
      events.push({
        eventId: `EVT-${matchId}-${++seq}`,
        seq,
        matchId,
        round,
        attackerId: 'hero',
        defenderId: 'rival',
        attackType: 'finisher',
        attackEventId: atkId,
        timestamp: tsHit,
        damage: 40,
        comboCount: i + 1,
        detail: 'Hero landed Shadow Dragon Finisher',
        type: 'FINISHER_HIT',
      });
      events.push({
        eventId: `EVT-${matchId}-${++seq}`,
        seq,
        matchId,
        round,
        attackerId: 'hero',
        defenderId: 'rival',
        attackType: 'finisher',
        attackEventId: atkId,
        timestamp: tsHit,
        damage: 40,
        comboCount: i + 1,
        detail: '40 damage applied',
        type: 'DAMAGE_APPLIED',
      });
    }
    events.push({
      eventId: `EVT-${matchId}-${++seq}`,
      seq,
      matchId,
      round,
      attackerId: 'hero',
      defenderId: 'rival',
      attackType: 'none',
      timestamp: Number((baseTs + 7.0).toFixed(2)),
      damage: 0,
      roundWinner: 'hero',
      detail: `Round ${round} completed`,
      type: 'ROUND_COMPLETED',
    });
  }

  return events;
}

/**
 * Generates a realistic 3-round match exceeding 420 events (verbose JSON > 95KB)
 * to verify compact streaming keeps every request far below the 64KB limit.
 */
function buildLargeThreeRoundMatchEvents(matchId: string): CombatEvent[] {
  const events: CombatEvent[] = [];
  let seq = 0;

  // Round 1 (Hero wins via KO after prolonged exchange -> ~150 events)
  // Round 2 (Rival wins via KO -> ~140 events)
  // Round 3 (Hero wins via KO -> ~150 events)
  const roundPlans: Array<{ round: number; winner: 'hero' | 'rival'; baseTs: number }> = [
    { round: 1, winner: 'hero', baseTs: 1.0 },
    { round: 2, winner: 'rival', baseTs: 100.0 },
    { round: 3, winner: 'hero', baseTs: 200.0 },
  ];

  for (const plan of roundPlans) {
    let t = plan.baseTs;
    // 45 whiffed / blocked / dodged exchanges per round -> 90..135 events
    for (let i = 0; i < 45; i++) {
      t = Number((t + 0.6).toFixed(2));
      const actor = i % 2 === 0 ? 'hero' : 'rival';
      const opp = actor === 'hero' ? 'rival' : 'hero';
      const atkId = `EVT-${matchId}-${++seq}`;
      events.push({
        eventId: atkId,
        seq,
        matchId,
        round: plan.round,
        attackerId: actor,
        defenderId: opp,
        attackType: 'light_punch',
        timestamp: t,
        damage: 0,
        detail: `${actor} initiated Jab`,
        type: 'ATTACK_STARTED',
      });
      if (i % 3 === 0) {
        events.push({
          eventId: `EVT-${matchId}-${++seq}`,
          seq,
          matchId,
          round: plan.round,
          attackerId: actor,
          defenderId: opp,
          attackType: 'light_punch',
          attackEventId: atkId,
          timestamp: Number((t + 0.12).toFixed(2)),
          damage: 0,
          isPerfectBlock: true,
          detail: `${opp} perfect-blocked Jab`,
          type: 'BLOCK_SUCCESS',
        });
      } else if (i % 3 === 1) {
        events.push({
          eventId: `EVT-${matchId}-${++seq}`,
          seq,
          matchId,
          round: plan.round,
          attackerId: actor,
          defenderId: opp,
          attackType: 'light_punch',
          attackEventId: atkId,
          timestamp: Number((t + 0.14).toFixed(2)),
          damage: 0,
          detail: `${opp} dodged Jab`,
          type: 'DODGE_SUCCESS',
        });
        events.push({
          eventId: `EVT-${matchId}-${++seq}`,
          seq,
          matchId,
          round: plan.round,
          attackerId: actor,
          defenderId: opp,
          attackType: 'light_punch',
          attackEventId: atkId,
          timestamp: Number((t + 0.14).toFixed(2)),
          damage: 0,
          detail: `Jab evaded`,
          type: 'ATTACK_MISSED',
        });
      } else {
        events.push({
          eventId: `EVT-${matchId}-${++seq}`,
          seq,
          matchId,
          round: plan.round,
          attackerId: actor,
          defenderId: opp,
          attackType: 'light_punch',
          attackEventId: atkId,
          timestamp: Number((t + 0.18).toFixed(2)),
          damage: 0,
          detail: `${actor} Jab missed`,
          type: 'ATTACK_MISSED',
        });
      }
    }

    // 14 clean strikes dealing >= 100 damage for the round winner
    const opp = plan.winner === 'hero' ? 'rival' : 'hero';
    for (let h = 0; h < 14; h++) {
      t = Number((t + 0.65).toFixed(2));
      const atkId = `EVT-${matchId}-${++seq}`;
      const move = h % 3 === 0 ? 'heavy_punch' : 'light_punch_2';
      const dmg = move === 'heavy_punch' ? 16 : 8;
      events.push({
        eventId: atkId,
        seq,
        matchId,
        round: plan.round,
        attackerId: plan.winner,
        defenderId: opp,
        attackType: move,
        timestamp: t,
        damage: 0,
        detail: `${plan.winner} initiated ${move}`,
        type: 'ATTACK_STARTED',
      });
      events.push({
        eventId: `EVT-${matchId}-${++seq}`,
        seq,
        matchId,
        round: plan.round,
        attackerId: plan.winner,
        defenderId: opp,
        attackType: move,
        attackEventId: atkId,
        timestamp: Number((t + 0.15).toFixed(2)),
        damage: dmg,
        comboCount: (h % 4) + 1,
        detail: `${plan.winner} landed ${move}`,
        type: 'ATTACK_HIT',
      });
      events.push({
        eventId: `EVT-${matchId}-${++seq}`,
        seq,
        matchId,
        round: plan.round,
        attackerId: plan.winner,
        defenderId: opp,
        attackType: move,
        attackEventId: atkId,
        timestamp: Number((t + 0.15).toFixed(2)),
        damage: dmg,
        comboCount: (h % 4) + 1,
        detail: `${dmg} damage applied`,
        type: 'DAMAGE_APPLIED',
      });
    }

    events.push({
      eventId: `EVT-${matchId}-${++seq}`,
      seq,
      matchId,
      round: plan.round,
      attackerId: 'hero',
      defenderId: 'rival',
      attackType: 'none',
      timestamp: Number((t + 0.5).toFixed(2)),
      damage: 0,
      roundWinner: plan.winner,
      detail: `Round ${plan.round} completed`,
      type: 'ROUND_COMPLETED',
    });
  }

  return events;
}

async function startTestServer(store: ServerSecurityStore) {
  const app = createSecurityApp(store);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address() as AddressInfo;
  return {
    server,
    baseUrl: `http://127.0.0.1:${address.port}/api`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function runTests() {
  // 1. Static check: zero private secrets or browser token persistence in src/
  const srcFiles = collectFiles(path.resolve(process.cwd(), 'src')).filter(
    (f) => !f.endsWith('.test.ts')
  );
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(
      !content.includes('GEMINI_API_KEY') &&
        !content.includes('SESSION_SIGNING_SECRET') &&
        !content.includes('ADMIN_PASSCODE'),
      `Private secret reference found in frontend file: ${file}`
    );
    assert.ok(
      !content.includes('localStorage') && !content.includes('sessionStorage'),
      `Browser storage access found in frontend file: ${file}`
    );
  }
  console.log('✓ Test 1: Frontend contains zero private secrets or localStorage/sessionStorage usage');

  const tmpDbPath = path.join(os.tmpdir(), `shadow_clash_test_${Date.now()}.db`);
  let store = new ServerSecurityStore(tmpDbPath);
  let activeServer = await startTestServer(store);
  let baseUrl = activeServer.baseUrl;

  try {
    // 2. Weak password rejected (400); strong self-registration enforces 'player' role
    const weakReg = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'weak_user',
        password: 'OnlyLettersPassword',
      }),
    });
    assert.equal(weakReg.status, 400);

    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'fighter_alpha',
        password: 'StrongPassword1!',
        role: 'admin',
      }),
    });
    assert.equal(regA.status, 201);
    const regAData = (await regA.json()) as { token: string; user: { role: string; userId: string } };
    assert.equal(regAData.user.role, 'player');

    const regB = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'fighter_bravo',
        password: 'StrongPassword2!',
      }),
    });
    assert.equal(regB.status, 201);
    const regBData = (await regB.json()) as { token: string; user: { role: string; userId: string } };

    // Anti-enumeration: nonexistent vs wrong password return identical status and message
    const loginMissing = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'no_such_user', password: 'WrongPassword1!' }),
    });
    const loginWrongPass = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'fighter_alpha', password: 'WrongPassword1!' }),
    });
    assert.equal(loginMissing.status, 401);
    assert.equal(loginWrongPass.status, 401);
    assert.deepEqual(await loginMissing.json(), await loginWrongPass.json());

    // Logout revokes token cleanly
    const loginBravo = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'fighter_bravo', password: 'StrongPassword2!' }),
    });
    assert.equal(loginBravo.status, 200);
    const bravoSess = (await loginBravo.json()) as { token: string };
    const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bravoSess.token}` },
    });
    assert.equal(logoutRes.status, 200);
    const reusedAfterLogout = await fetch(`${baseUrl}/auth/session`, {
      headers: { Authorization: `Bearer ${bravoSess.token}` },
    });
    assert.equal(reusedAfterLogout.status, 401);
    console.log('✓ Test 2: Password policy, anti-enumeration login, least-privilege & logout revocation passed');

    // 3. Admin route protection (401 unauthenticated, 403 for player role)
    const unauthAdmin = await fetch(`${baseUrl}/admin/overview`);
    assert.equal(unauthAdmin.status, 401);

    const playerAdmin = await fetch(`${baseUrl}/admin/overview`, {
      headers: { Authorization: `Bearer ${regAData.token}` },
    });
    assert.equal(playerAdmin.status, 403);

    const playerComparison = await fetch(`${baseUrl}/admin/ai-comparison`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: JSON.stringify({ difficulty: 'medium' }),
    });
    assert.equal(playerComparison.status, 403);
    console.log('✓ Test 3: Strict admin RBAC enforced (401/403)');

    // 4. First-run admin claim + admin actions + audit logs
    const statusRes = await fetch(`${baseUrl}/auth/admin/status`);
    const statusJson = (await statusRes.json()) as { adminConfigured: boolean };
    assert.equal(statusJson.adminConfigured, false);

    const claimRes = await fetch(`${baseUrl}/auth/admin/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'AdminMasterPassword!99' }),
    });
    assert.equal(claimRes.status, 201);
    const claimJson = (await claimRes.json()) as { token: string; user: { role: string } };
    assert.equal(claimJson.user.role, 'admin');

    const dupClaimRes = await fetch(`${baseUrl}/auth/admin/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'HijackAttemptPassword!99' }),
    });
    assert.equal(dupClaimRes.status, 403);

    const adminCompRes = await fetch(`${baseUrl}/admin/ai-comparison`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${claimJson.token}`,
      },
      body: JSON.stringify({ difficulty: 'hard' }),
    });
    assert.equal(adminCompRes.status, 200);

    const aiCfgRes = await fetch(`${baseUrl}/admin/ai-config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${claimJson.token}`,
      },
      body: JSON.stringify({ difficulty: 'hard', baseBlock: 0.48, baseDodge: 0.34 }),
    });
    assert.equal(aiCfgRes.status, 200);

    const auditRes = await fetch(`${baseUrl}/admin/audit-logs?page=1&limit=10`, {
      headers: { Authorization: `Bearer ${claimJson.token}` },
    });
    assert.equal(auditRes.status, 200);
    const auditJson = (await auditRes.json()) as { logs: { action: string }[]; total: number };
    assert.ok(auditJson.logs.some((l) => l.action === 'ADMIN_CLAIMED'));
    assert.ok(auditJson.logs.some((l) => l.action === 'RUN_AI_COMPARISON'));
    assert.ok(auditJson.logs.some((l) => l.action === 'UPDATE_AI_CONFIG'));
    console.log('✓ Test 4: One-time Admin Claim, AI tuning/comparison & admin audit logging verified');

    // 5. Priority 1 — Fix 64KB Payload Error: >400-event 3-round match (>95KB verbose) streams cleanly <8KB/request
    const startLarge = await fetch(`${baseUrl}/matches/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: JSON.stringify({ difficulty: 'expert' }),
    });
    assert.equal(startLarge.status, 201);
    const largeStartJson = (await startLarge.json()) as { matchId: string; matchToken: string };
    const largeEvents = buildLargeThreeRoundMatchEvents(largeStartJson.matchId);
    assert.ok(largeEvents.length >= 400, `Expected >=400 events, got ${largeEvents.length}`);

    // Prove the naive V5 verbose body actually exceeded 64KB and still fails with 413 cleanly
    const naiveVerboseBody = JSON.stringify({
      matchToken: largeStartJson.matchToken,
      events: largeEvents,
    });
    assert.ok(
      Buffer.byteLength(naiveVerboseBody, 'utf8') > 64 * 1024,
      'Naive verbose match payload should exceed 64KB'
    );
    const naiveSubmitRes = await fetch(`${baseUrl}/matches/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: naiveVerboseBody,
    });
    assert.equal(naiveSubmitRes.status, 413);

    // Now stream compact tuples in 120-event chunks (each << 8KB) and submit compact ~400B summary
    const compactTuples = largeEvents.map(toCompactEventTuple);
    const CHUNK_SIZE = 120;
    for (let i = 0; i < compactTuples.length; i += CHUNK_SIZE) {
      const chunk = compactTuples.slice(i, i + CHUNK_SIZE);
      const batchBody = JSON.stringify({
        matchToken: largeStartJson.matchToken,
        compactEvents: chunk,
      });
      assert.ok(
        Buffer.byteLength(batchBody, 'utf8') < 8 * 1024,
        `Compact batch unexpectedly large: ${Buffer.byteLength(batchBody, 'utf8')} bytes`
      );
      const batchRes = await fetch(`${baseUrl}/matches/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${regAData.token}`,
        },
        body: batchBody,
      });
      assert.equal(batchRes.status, 201);
    }

    const compactSummaryBody = JSON.stringify({
      matchToken: largeStartJson.matchToken,
      adaptationLevel: 72,
      aiDefensePct: 48,
      aiBlockSuccessPct: 55,
      aiDodgeSuccessPct: 35,
      aiCounterSuccessPct: 22,
      strategyChangesSummary: 'R1 Block -> R2 Evade -> R3 Punish',
    });
    assert.ok(Buffer.byteLength(compactSummaryBody, 'utf8') < 1024);

    const largeSubmitRes = await fetch(`${baseUrl}/matches/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: compactSummaryBody,
    });
    assert.equal(largeSubmitRes.status, 201);
    const largeSubmitJson = (await largeSubmitRes.json()) as {
      record: { matchId: string; winner: string; score: string; eventCount: number; xpEarned: number };
      profile: { wins: number; xp: number; rankTier: string };
    };
    assert.equal(largeSubmitJson.record.winner, 'hero');
    assert.equal(largeSubmitJson.record.score, '2 - 1');
    assert.equal(largeSubmitJson.record.eventCount, largeEvents.length);
    assert.ok(largeSubmitJson.record.xpEarned > 0);
    console.log(
      `✓ Test 5: 3-round ${largeEvents.length}-event match (>95KB naive -> 413) streamed cleanly via compact batches (<8KB) & ~400B summary (201)`
    );

    // 6. Cross-player matchToken hijack & event log isolation blocked
    const startB = await fetch(`${baseUrl}/matches/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regBData.token}`,
      },
      body: JSON.stringify({ difficulty: 'medium' }),
    });
    assert.equal(startB.status, 201);
    const startBJson = (await startB.json()) as { matchId: string; matchToken: string };

    const hijackRes = await fetch(`${baseUrl}/matches/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: JSON.stringify({
        matchToken: startBJson.matchToken,
        compactEvents: buildValidTwoRoundKoEvents(startBJson.matchId).map(toCompactEventTuple),
      }),
    });
    assert.equal(hijackRes.status, 403);

    const crossReadEvents = await fetch(
      `${baseUrl}/player/matches/${largeStartJson.matchId}/events`,
      { headers: { Authorization: `Bearer ${regBData.token}` } }
    );
    assert.equal(crossReadEvents.status, 403);
    console.log('✓ Test 6: Cross-player matchToken hijack and match event log read blocked (403)');

    // 7. Tampered damage (422), replayed token (409), and inhuman hit-cadence (>8 hits/1s -> 422)
    const startTamper = await fetch(`${baseUrl}/matches/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: JSON.stringify({ difficulty: 'hard' }),
    });
    const tamperTok = (await startTamper.json()) as { matchId: string; matchToken: string };
    const tamperedEvents = buildValidTwoRoundKoEvents(tamperTok.matchId);
    tamperedEvents[1].damage = 9999;
    tamperedEvents[1].attackType = 'light_punch';

    const tamperSubmit = await fetch(`${baseUrl}/matches/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: JSON.stringify({
        matchToken: tamperTok.matchToken,
        events: tamperedEvents,
      }),
    });
    assert.equal(tamperSubmit.status, 422);

    const replaySubmit = await fetch(`${baseUrl}/matches/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: JSON.stringify({
        matchToken: tamperTok.matchToken,
        events: buildValidTwoRoundKoEvents(tamperTok.matchId),
      }),
    });
    assert.equal(replaySubmit.status, 409);

    // Inhuman cadence test: 10 hits within 0.5 seconds
    const startCadence = await fetch(`${baseUrl}/matches/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: JSON.stringify({ difficulty: 'hard' }),
    });
    const cadenceTok = (await startCadence.json()) as { matchId: string; matchToken: string };
    const burstEvents: CombatEvent[] = [];
    let bSeq = 0;
    for (let h = 0; h < 10; h++) {
      const ts = Number((1.0 + h * 0.04).toFixed(2));
      const atkId = `EVT-${cadenceTok.matchId}-${++bSeq}`;
      burstEvents.push({
        eventId: atkId,
        seq: bSeq,
        matchId: cadenceTok.matchId,
        round: 1,
        attackerId: 'hero',
        defenderId: 'rival',
        attackType: 'heavy_punch',
        timestamp: ts,
        damage: 0,
        detail: 'burst',
        type: 'ATTACK_STARTED',
      });
      burstEvents.push({
        eventId: `EVT-${cadenceTok.matchId}-${++bSeq}`,
        seq: bSeq,
        matchId: cadenceTok.matchId,
        round: 1,
        attackerId: 'hero',
        defenderId: 'rival',
        attackType: 'heavy_punch',
        attackEventId: atkId,
        timestamp: ts,
        damage: 16,
        comboCount: h + 1,
        detail: 'burst hit',
        type: 'ATTACK_HIT',
      });
      burstEvents.push({
        eventId: `EVT-${cadenceTok.matchId}-${++bSeq}`,
        seq: bSeq,
        matchId: cadenceTok.matchId,
        round: 1,
        attackerId: 'hero',
        defenderId: 'rival',
        attackType: 'heavy_punch',
        attackEventId: atkId,
        timestamp: ts,
        damage: 16,
        comboCount: h + 1,
        detail: 'burst dmg',
        type: 'DAMAGE_APPLIED',
      });
    }
    const cadenceRes = await fetch(`${baseUrl}/matches/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: JSON.stringify({
        matchToken: cadenceTok.matchToken,
        compactEvents: burstEvents.map(toCompactEventTuple),
      }),
    });
    assert.equal(cadenceRes.status, 422);
    console.log('✓ Test 7: Tamper damage (422), token replay (409), and inhuman hit-cadence (422) blocked');

    // 8. Database Persistence Across Server Reload + Pagination + Admin Player Reset
    await activeServer.close();
    store.close();

    store = new ServerSecurityStore(tmpDbPath);
    activeServer = await startTestServer(store);
    baseUrl = activeServer.baseUrl;

    // Revoked logout token from before reload must STILL be rejected!
    const revokedAfterReload = await fetch(`${baseUrl}/auth/session`, {
      headers: { Authorization: `Bearer ${bravoSess.token}` },
    });
    assert.equal(revokedAfterReload.status, 401);

    const lbRes = await fetch(`${baseUrl}/leaderboard`);
    const lbJson = (await lbRes.json()) as {
      leaderboard: { username: string; wins: number; xp: number }[];
    };
    assert.equal(lbJson.leaderboard[0].username, 'fighter_alpha');
    assert.equal(lbJson.leaderboard[0].wins, 1);
    assert.equal(lbJson.leaderboard[0].xp, largeSubmitJson.profile.xp);

    const histPageRes = await fetch(`${baseUrl}/player/matches?page=1&limit=1`, {
      headers: { Authorization: `Bearer ${regAData.token}` },
    });
    assert.equal(histPageRes.status, 200);
    const histPageJson = (await histPageRes.json()) as {
      matches: { matchId: string; eventCount: number }[];
      total: number;
      page: number;
    };
    assert.equal(histPageJson.total, 1);
    assert.equal(histPageJson.matches[0].matchId, largeStartJson.matchId);
    assert.equal(histPageJson.matches[0].eventCount, largeEvents.length);

    const evPage1 = await fetch(
      `${baseUrl}/player/matches/${largeStartJson.matchId}/events?page=1&limit=100`,
      { headers: { Authorization: `Bearer ${regAData.token}` } }
    );
    assert.equal(evPage1.status, 200);
    const evPage1Json = (await evPage1.json()) as {
      events: CombatEvent[];
      total: number;
      hasMore: boolean;
    };
    assert.equal(evPage1Json.total, largeEvents.length);
    assert.equal(evPage1Json.events.length, 100);
    assert.equal(evPage1Json.hasMore, true);

    const resetRes = await fetch(`${baseUrl}/admin/players/${regAData.user.userId}/records`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${claimJson.token}` },
    });
    assert.equal(resetRes.status, 200);

    const afterResetHist = await fetch(`${baseUrl}/player/matches?page=1&limit=10`, {
      headers: { Authorization: `Bearer ${regAData.token}` },
    });
    const afterResetJson = (await afterResetHist.json()) as { total: number };
    assert.equal(afterResetJson.total, 0);
    console.log('✓ Test 8: SQLite persistence across reload, pagination, revocation & admin reset verified');

    // 9. Injection keys, prototype pollution, >64KB guard & sliding rate limiter
    const injRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: { $gt: '' }, password: 'x' }),
    });
    assert.equal(injRes.status, 400);

    const protoInj = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"__proto__":{"polluted":true},"username":"a","password":"b"}',
    });
    assert.equal(protoInj.status, 400);

    const bigPayload = 'A'.repeat(75 * 1024);
    const largeRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'abc', password: bigPayload }),
    });
    assert.equal(largeRes.status, 413);

    let hit429 = false;
    let hasRetryAfter = false;
    for (let i = 0; i < 16; i++) {
      const r = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'fighter_alpha', password: 'WrongPassword!' }),
      });
      if (r.status === 429) {
        hit429 = true;
        hasRetryAfter = Boolean(r.headers.get('retry-after'));
        break;
      }
    }
    assert.equal(hit429, true);
    assert.equal(hasRetryAfter, true);
    console.log('✓ Test 9: Injection keys, >64KB limit (413) & sliding rate limiter (429) verified');

    // 10. Admin overview records tamper, auth failure, rate limit alerts & persisted audit logs
    const ovRes = await fetch(`${baseUrl}/admin/overview`, {
      headers: { Authorization: `Bearer ${claimJson.token}` },
    });
    assert.equal(ovRes.status, 200);
    const ovJson = (await ovRes.json()) as {
      metrics: { matchTamperRejected: number; authFailureCount: number; rateLimitHits: number };
      alerts: unknown[];
      auditLogs: { action: string }[];
    };
    assert.ok(ovJson.metrics.matchTamperRejected >= 3);
    assert.ok(ovJson.metrics.authFailureCount >= 2);
    assert.ok(ovJson.metrics.rateLimitHits >= 1);
    assert.ok(ovJson.alerts.length >= 4);
    assert.ok(ovJson.auditLogs.some((a) => a.action === 'RESET_PLAYER_RECORDS'));
    console.log('✓ Test 10: Admin security overview, alerts & persistent audit trail verified');

    console.log('\nALL 10 PRODUCTION & SECURITY HARDENING TESTS PASSED.');
  } finally {
    await activeServer.close();
    store.close();
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(`${tmpDbPath}${suffix}`);
      } catch {
        // ignore missing cleanup files
      }
    }
  }
}

runTests().catch((err) => {
  console.error('Security hardening test failed:', err);
  process.exit(1);
});
