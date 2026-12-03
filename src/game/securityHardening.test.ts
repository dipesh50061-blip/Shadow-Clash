import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createSecurityApp } from '../../server/app.ts';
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
    // 3 Shadow Dragon Finishers (40 dmg each = 120 dmg >= 100 KO)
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

  const app = createSecurityApp();
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/api`;

  try {
    // 2. Self-registration enforces least-privilege 'player' role even if client passes role: 'admin'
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
    console.log('✓ Test 2 & 3: Least-privilege registration and strict admin RBAC enforced (401/403)');

    // 4. First-run admin claim succeeds once, then locks out duplicate claim attempts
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
    const adminCompJson = (await adminCompRes.json()) as { results: unknown[] };
    assert.equal(adminCompJson.results.length, 3);
    console.log('✓ Test 4: One-time Admin Claim locks cleanly and unlocks server AI comparison suite');

    // 5. Cross-player matchToken hijack blocked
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
        events: buildValidTwoRoundKoEvents(startBJson.matchId),
      }),
    });
    assert.equal(hijackRes.status, 403);
    console.log('✓ Test 5: Cross-player matchToken hijack rejected with 403');

    // 6. Tampered match submissions rejected (9999 damage & forged winner without KO)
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
    tamperedEvents[1].damage = 9999; // impossible jab/finisher damage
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

    // Replay of consumed token rejected with 409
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
    console.log('✓ Test 6: Tampered combat damage (422) and replayed matchToken (409) rejected');

    // 7. Valid 2-round KO match submits cleanly and updates leaderboard & profile
    const startValid = await fetch(`${baseUrl}/matches/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: JSON.stringify({ difficulty: 'expert' }),
    });
    const validTok = (await startValid.json()) as { matchId: string; matchToken: string };
    const validEvents = buildValidTwoRoundKoEvents(validTok.matchId);
    const validSubmit = await fetch(`${baseUrl}/matches/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regAData.token}`,
      },
      body: JSON.stringify({
        matchToken: validTok.matchToken,
        events: validEvents,
        adaptationLevel: 65,
        aiDefensePct: 40,
        aiBlockSuccessPct: 50,
        aiDodgeSuccessPct: 30,
        aiCounterSuccessPct: 25,
        strategyChangesSummary: 'R1 Guard -> R2 Evade',
      }),
    });
    assert.equal(validSubmit.status, 201);
    const validSubmitJson = (await validSubmit.json()) as {
      record: { winner: string; damageDealt: number; xpEarned: number };
      profile: { wins: number; xp: number };
    };
    assert.equal(validSubmitJson.record.winner, 'hero');
    assert.equal(validSubmitJson.record.damageDealt, 240);
    assert.ok(validSubmitJson.record.xpEarned > 0);
    assert.equal(validSubmitJson.profile.wins, 1);

    const lbRes = await fetch(`${baseUrl}/leaderboard`);
    const lbJson = (await lbRes.json()) as { leaderboard: { username: string; wins: number }[] };
    assert.equal(lbJson.leaderboard[0].username, 'fighter_alpha');
    assert.equal(lbJson.leaderboard[0].wins, 1);
    console.log('✓ Test 7: Valid CombatEvent[] log verified server-side, updating XP & leaderboard');

    // 8. Injection keys, malformed JSON, and oversized payload (>64KB) rejected safely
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
    console.log('✓ Test 8: Operator injection (400), prototype keys (400), and >64KB body (413) blocked');

    // 9. Rate limiter enforces 429 + Retry-After on auth flood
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
    console.log('✓ Test 9: Sliding rate limiter enforced 429 + Retry-After on auth flood');

    // 10. Admin overview records tamper & auth failure alerts cleanly
    const ovRes = await fetch(`${baseUrl}/admin/overview`, {
      headers: { Authorization: `Bearer ${claimJson.token}` },
    });
    assert.equal(ovRes.status, 200);
    const ovJson = (await ovRes.json()) as {
      metrics: { matchTamperRejected: number; authFailureCount: number; rateLimitHits: number };
      alerts: unknown[];
    };
    assert.ok(ovJson.metrics.matchTamperRejected >= 2);
    assert.ok(ovJson.metrics.authFailureCount >= 1);
    assert.ok(ovJson.metrics.rateLimitHits >= 1);
    assert.ok(ovJson.alerts.length >= 3);
    console.log('✓ Test 10: Admin security overview & tamper alert tracking verified');

    console.log('\nALL 10 SECURITY HARDENING TESTS PASSED.');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('Security hardening test failed:', err);
  process.exit(1);
});
