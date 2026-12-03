import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { AI_DIFFICULTY_PROFILES } from '../src/game/ai.ts';
import { runAiComparisonSuite } from '../src/game/aiTestRunner.ts';
import type { CompactCombatEventTuple } from '../src/game/combatEvents.ts';
import { fromCompactEventTuple } from '../src/game/combatEvents.ts';
import type { CombatEvent, Difficulty } from '../src/game/types.ts';
import { MOVE_DATA } from '../src/game/types.ts';
import {
  createAdminRecord,
  createAuthMiddleware,
  createPlayerRecord,
  isEnvAdminPasscodeConfigured,
  issueSessionToken,
  validatePassword,
  validateRegistrationPassword,
  validateUsername,
  verifyDummyPassword,
  verifyEnvAdminPasscode,
  verifyPassword,
} from './auth.ts';
import { signMatchToken, verifyAndComputeMatchRecord, verifyMatchToken } from './matchVerifier.ts';
import { createSlidingRateLimiter, getClientIp, hasDangerousObjectKeys } from './rateLimit.ts';
import type { DifficultyOverride } from './securityTypes.ts';
import { securityStore, ServerSecurityStore } from './store.ts';

const VALID_DIFFICULTIES = new Set<Difficulty>(['easy', 'medium', 'hard', 'expert']);

function isOriginAllowed(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const requestHost =
      (typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0].trim()
        : '') || req.headers.host;
    if (requestHost && originHost === requestHost) return true;
    const appUrl = process.env.APP_URL?.trim();
    if (appUrl && appUrl !== 'MY_APP_URL') {
      try {
        if (originHost === new URL(appUrl).host) return true;
      } catch {
        // ignore invalid APP_URL
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function createApiRouter(store: ServerSecurityStore = securityStore): express.Router {
  const api = express.Router();
  const { requireAuth, requireAdmin } = createAuthMiddleware(store);

  // Security headers & strict origin policy (no wildcard '*' on authenticated endpoints)
  api.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cache-Control', 'no-store');

    const origin = req.headers.origin;
    if (origin) {
      if (!isOriginAllowed(req)) {
        res.status(403).json({ error: 'Cross-origin request denied.' });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    store.incrementApiRequest();
    next();
  });

  // Strict JSON body size limit (64KB) — large combat streams are compacted & chunked
  api.use(express.json({ limit: '64kb' }));

  // Reject operator injection / prototype pollution keys globally
  api.use((req: Request, res: Response, next: NextFunction) => {
    if (hasDangerousObjectKeys(req.body) || hasDangerousObjectKeys(req.query)) {
      res.status(400).json({ error: 'Invalid request parameters.' });
      return;
    }
    next();
  });

  // Rate limiters
  const globalLimiter = createSlidingRateLimiter({
    name: 'global_api',
    windowMs: 60_000,
    maxRequests: 160,
    store,
  });
  const authLimiter = createSlidingRateLimiter({
    name: 'auth_api',
    windowMs: 60_000,
    maxRequests: 12,
    store,
  });
  const eventsLimiter = createSlidingRateLimiter({
    name: 'match_events',
    windowMs: 60_000,
    maxRequests: 60,
    keyFn: (req) => `${req.authUser?.userId ?? 'anon'}:${getClientIp(req)}`,
    store,
  });
  const matchLimiter = createSlidingRateLimiter({
    name: 'match_submit',
    windowMs: 60_000,
    maxRequests: 12,
    keyFn: (req) => `${req.authUser?.userId ?? 'anon'}:${getClientIp(req)}`,
    store,
  });
  const adminLimiter = createSlidingRateLimiter({
    name: 'admin_api',
    windowMs: 60_000,
    maxRequests: 40,
    keyFn: (req) => `${req.authUser?.userId ?? 'anon'}:${getClientIp(req)}`,
    store,
  });

  api.use(globalLimiter);

  // Health check (public, exposes zero secrets)
  api.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'shadow-clash-api' });
  });

  // ---------------------------------------------------------------------------
  // Authentication & Role Setup
  // ---------------------------------------------------------------------------
  api.get('/auth/session', requireAuth, (req: Request, res: Response) => {
    res.json({ user: req.authUser });
  });

  api.post('/auth/logout', requireAuth, (req: Request, res: Response) => {
    if (req.authTokenJti && req.authTokenExp) {
      store.revokeToken(req.authTokenJti, req.authTokenExp);
    }
    res.json({ ok: true });
  });

  api.post('/auth/register', authLimiter, (req: Request, res: Response) => {
    const username = validateUsername(req.body?.username);
    const password = validateRegistrationPassword(req.body?.password);
    if (!username || !password) {
      res.status(400).json({
        error:
          'Username must be 3-24 letters/numbers/_/- and password must be 8-128 chars with at least 1 letter and 1 number.',
      });
      return;
    }

    // Explicitly assign least-privilege 'player' role on the server regardless of input
    const user = createPlayerRecord(username, password);
    if (!store.createPlayerAccount(user)) {
      res.status(409).json({
        error: 'Unable to create account with that username. Please choose a different username.',
      });
      return;
    }

    store.recordAuthSuccess();
    const authUser = { userId: user.userId, username: user.username, role: user.role };
    const session = issueSessionToken(authUser);
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: authUser,
    });
  });

  api.post('/auth/login', authLimiter, (req: Request, res: Response) => {
    const username = validateUsername(req.body?.username);
    const password = validatePassword(req.body?.password, 1);
    if (!username || !password) {
      verifyDummyPassword('placeholder-timing-guard');
      store.recordAuthFailure(getClientIp(req), 'Invalid login request format');
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const user = store.getUserByUsername(username);
    if (!user || user.role !== 'player') {
      verifyDummyPassword(password);
      store.recordAuthFailure(getClientIp(req), 'Failed sign-in attempt');
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    if (!verifyPassword(password, user.passwordHash)) {
      store.recordAuthFailure(`${username}@${getClientIp(req)}`, 'Failed player password check');
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    store.recordAuthSuccess();
    const authUser = { userId: user.userId, username: user.username, role: user.role };
    const session = issueSessionToken(authUser);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: authUser,
    });
  });

  api.get('/auth/admin/status', (_req: Request, res: Response) => {
    const envConfigured = isEnvAdminPasscodeConfigured();
    const claimed = store.hasAdminAccount();
    res.json({
      adminConfigured: envConfigured || claimed,
      envPasscodeActive: envConfigured,
    });
  });

  api.post('/auth/admin/claim', authLimiter, (req: Request, res: Response) => {
    if (isEnvAdminPasscodeConfigured()) {
      res.status(403).json({ error: 'Admin passcode is managed via server secrets.' });
      return;
    }
    if (store.hasAdminAccount()) {
      store.recordAuthFailure(getClientIp(req), 'Duplicate admin claim attempt blocked');
      res.status(403).json({ error: 'Administrator account has already been claimed.' });
      return;
    }

    const password = validatePassword(req.body?.password, 10);
    if (!password) {
      res.status(400).json({ error: 'Administrator password must be 10-128 characters.' });
      return;
    }

    const admin = createAdminRecord(password);
    if (!store.setAdminAccountAtomic(admin)) {
      res.status(403).json({ error: 'Administrator account has already been claimed.' });
      return;
    }

    store.recordAuthSuccess();
    store.recordAdminAuditLog({
      adminId: admin.userId,
      adminUsername: admin.username,
      action: 'ADMIN_CLAIMED',
      target: 'ADM-ROOT',
      detail: `Initial administrator account claimed from ${getClientIp(req)}`,
    });
    const authUser = { userId: admin.userId, username: admin.username, role: admin.role };
    const session = issueSessionToken(authUser);
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: authUser,
    });
  });

  api.post('/auth/admin/login', authLimiter, (req: Request, res: Response) => {
    const password = validatePassword(req.body?.password, 1);
    if (!password) {
      verifyDummyPassword('placeholder-admin-guard');
      store.recordAuthFailure(getClientIp(req), 'Empty admin login attempt');
      res.status(400).json({ error: 'Administrator passcode is required.' });
      return;
    }

    const envActive = isEnvAdminPasscodeConfigured();
    let verified = false;
    if (envActive) {
      verified = verifyEnvAdminPasscode(password);
    } else {
      const admin = store.getAdminAccount();
      if (admin) {
        verified = verifyPassword(password, admin.passwordHash);
      } else {
        verifyDummyPassword(password);
      }
    }

    if (!verified) {
      store.recordAuthFailure(getClientIp(req), 'Failed administrator sign-in attempt');
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }

    store.recordAuthSuccess();
    const authUser = { userId: 'ADM-ROOT', username: 'ArenaAdmin', role: 'admin' as const };
    store.recordAdminAuditLog({
      adminId: authUser.userId,
      adminUsername: authUser.username,
      action: 'ADMIN_LOGIN',
      target: 'session',
      detail: `Administrator signed in from ${getClientIp(req)}`,
    });
    const session = issueSessionToken(authUser);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: authUser,
    });
  });

  // ---------------------------------------------------------------------------
  // Player Profile, Paginated Match History, Events & Leaderboard
  // ---------------------------------------------------------------------------
  api.get('/leaderboard', (_req: Request, res: Response) => {
    res.json({ leaderboard: store.getLeaderboard(20) });
  });

  api.get('/player/profile', requireAuth, (req: Request, res: Response) => {
    const profile = store.getProfile(req.authUser!.userId);
    if (!profile) {
      res.status(404).json({ error: 'Player profile not found for this account.' });
      return;
    }
    res.json({ profile });
  });

  api.get('/player/matches', requireAuth, (req: Request, res: Response) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 15);
    const result = store.getPlayerMatches(
      req.authUser!.userId,
      Number.isFinite(page) ? page : 1,
      Number.isFinite(limit) ? limit : 15
    );
    res.json(result);
  });

  api.get('/player/matches/:matchId/events', requireAuth, (req: Request, res: Response) => {
    const matchId = String(req.params.matchId || '');
    if (!/^SC-\d{4,10}$/.test(matchId)) {
      res.status(400).json({ error: 'Invalid match ID format.' });
      return;
    }

    const summary = store.getMatchSummaryById(matchId);
    if (!summary) {
      res.status(404).json({ error: 'Match record not found.' });
      return;
    }

    if (summary.playerId !== req.authUser!.userId && req.authUser!.role !== 'admin') {
      store.recordMatchTamper(
        req.authUser!.username,
        `Cross-player event log read attempt (${matchId})`
      );
      res.status(403).json({ error: 'You do not have access to this match event log.' });
      return;
    }

    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 50);
    res.json(
      store.getPaginatedMatchEvents(
        matchId,
        Number.isFinite(page) ? page : 1,
        Number.isFinite(limit) ? limit : 50
      )
    );
  });

  // ---------------------------------------------------------------------------
  // Server-Authoritative Match Lifecycle (Start -> Compact Chunked Events -> Summary Submit)
  // ---------------------------------------------------------------------------
  api.post('/matches/start', requireAuth, matchLimiter, (req: Request, res: Response) => {
    if (req.authUser!.role !== 'player') {
      res.status(403).json({ error: 'Only player accounts can initiate ranked matches.' });
      return;
    }
    const diff = req.body?.difficulty as Difficulty;
    if (!VALID_DIFFICULTIES.has(diff)) {
      res.status(400).json({ error: 'Invalid difficulty selection.' });
      return;
    }

    const session = store.createPendingMatch(req.authUser!.userId, diff);
    const matchToken = signMatchToken({
      matchId: session.matchId,
      playerId: session.playerId,
      difficulty: session.difficulty,
      issuedAt: session.issuedAt,
      exp: session.expiresAt,
    });

    res.status(201).json({
      matchId: session.matchId,
      matchToken,
      difficulty: session.difficulty,
      expiresAt: session.expiresAt,
    });
  });

  api.post('/matches/events', requireAuth, eventsLimiter, (req: Request, res: Response) => {
    if (req.authUser!.role !== 'player') {
      res.status(403).json({ error: 'Only player accounts can record match events.' });
      return;
    }

    const matchToken = req.body?.matchToken;
    const tokenPayload = typeof matchToken === 'string' ? verifyMatchToken(matchToken) : null;
    if (!tokenPayload) {
      store.recordMatchTamper(
        req.authUser!.username,
        'Rejected event batch with invalid or expired matchToken'
      );
      res.status(400).json({ error: 'Invalid or expired match verification token.' });
      return;
    }

    if (tokenPayload.playerId !== req.authUser!.userId) {
      store.recordMatchTamper(
        req.authUser!.username,
        `Cross-player event upload hijack attempt (${tokenPayload.matchId})`
      );
      res.status(403).json({ error: 'Match token does not belong to the signed-in player.' });
      return;
    }

    const rawTuples = req.body?.compactEvents;
    if (!Array.isArray(rawTuples) || rawTuples.length === 0 || rawTuples.length > 250) {
      res.status(400).json({ error: 'compactEvents must contain 1..250 compact event tuples.' });
      return;
    }

    // Validate per-move damage bounds immediately on ingest
    for (let i = 0; i < rawTuples.length; i++) {
      const decoded = fromCompactEventTuple(rawTuples[i], tokenPayload.matchId);
      if (!decoded) {
        store.recordMatchTamper(req.authUser!.username, 'Malformed compact combat event tuple');
        res.status(422).json({ error: `Malformed compact combat event at batch index ${i}.` });
        return;
      }
      if (decoded.attackType !== 'none' && decoded.damage > 0) {
        const frame = MOVE_DATA[decoded.attackType];
        const maxAllowed = Math.ceil(frame.damage * 1.35);
        if (decoded.damage > maxAllowed) {
          store.recordMatchTamper(
            req.authUser!.username,
            `Tampered event damage ${decoded.damage} > ${maxAllowed} for ${frame.label}`
          );
          res.status(422).json({
            error: `Tampered damage ${decoded.damage} exceeds max ${maxAllowed} for ${frame.label}.`,
          });
          return;
        }
      }
    }

    const appendRes = store.appendMatchEvents(
      tokenPayload.matchId,
      req.authUser!.userId,
      rawTuples as CompactCombatEventTuple[]
    );
    if (!appendRes.ok) {
      if (appendRes.status === 422 || appendRes.status === 403) {
        store.recordMatchTamper(req.authUser!.username, appendRes.reason);
      }
      res.status(appendRes.status).json({ error: appendRes.reason });
      return;
    }

    res.status(201).json({
      matchId: tokenPayload.matchId,
      storedCount: appendRes.storedCount,
      maxSeq: appendRes.maxSeq,
    });
  });

  api.post('/matches/submit', requireAuth, matchLimiter, (req: Request, res: Response) => {
    if (req.authUser!.role !== 'player') {
      res.status(403).json({ error: 'Only player accounts can submit match results.' });
      return;
    }

    const matchToken = req.body?.matchToken;
    const tokenPayload = typeof matchToken === 'string' ? verifyMatchToken(matchToken) : null;
    if (!tokenPayload) {
      store.recordMatchTamper(
        req.authUser!.username,
        'Rejected match submission with invalid or expired matchToken'
      );
      res.status(400).json({ error: 'Invalid or expired match verification token.' });
      return;
    }

    if (tokenPayload.playerId !== req.authUser!.userId) {
      store.recordMatchTamper(
        req.authUser!.username,
        `Cross-player matchToken hijack attempt (${tokenPayload.matchId})`
      );
      res.status(403).json({ error: 'Match token does not belong to the signed-in player.' });
      return;
    }

    // Optional trailing compactEvents batch inside compact summary request
    if (Array.isArray(req.body?.compactEvents) && req.body.compactEvents.length > 0) {
      if (req.body.compactEvents.length > 250) {
        res.status(400).json({ error: 'Trailing compactEvents exceeds 250 events.' });
        return;
      }
      const appendRes = store.appendMatchEvents(
        tokenPayload.matchId,
        req.authUser!.userId,
        req.body.compactEvents as CompactCombatEventTuple[]
      );
      if (!appendRes.ok) {
        if (appendRes.status === 422 || appendRes.status === 403) {
          store.recordMatchTamper(req.authUser!.username, appendRes.reason);
        }
        res.status(appendRes.status).json({ error: appendRes.reason });
        return;
      }
    }

    if (!store.consumePendingMatch(tokenPayload.matchId)) {
      store.recordMatchTamper(
        req.authUser!.username,
        `Duplicate or expired match submission attempt (${tokenPayload.matchId})`
      );
      res.status(409).json({ error: 'Match has already been submitted or expired.' });
      return;
    }

    // Load complete DB-stored event history; fall back to compact inline events only if none streamed
    let eventsToVerify: unknown = store.getStoredMatchEvents(tokenPayload.matchId);
    if ((eventsToVerify as CombatEvent[]).length === 0 && Array.isArray(req.body?.events)) {
      eventsToVerify = req.body.events;
    }

    const verification = verifyAndComputeMatchRecord({
      matchId: tokenPayload.matchId,
      playerId: req.authUser!.userId,
      username: req.authUser!.username,
      difficulty: tokenPayload.difficulty,
      events: eventsToVerify,
      adaptationLevel: req.body?.adaptationLevel,
      aiDefensePct: req.body?.aiDefensePct,
      aiBlockSuccessPct: req.body?.aiBlockSuccessPct,
      aiDodgeSuccessPct: req.body?.aiDodgeSuccessPct,
      aiCounterSuccessPct: req.body?.aiCounterSuccessPct,
      strategyChangesSummary: req.body?.strategyChangesSummary,
    });

    if (!verification.ok) {
      store.recordMatchTamper(req.authUser!.username, verification.reason);
      res.status(422).json({ error: verification.reason });
      return;
    }

    const updatedProfile = store.recordVerifiedMatch(verification.record);
    res.status(201).json({
      record: verification.record,
      profile: updatedProfile,
    });
  });

  // ---------------------------------------------------------------------------
  // Strict Admin-Only Developer Console, Audit Logs & Security Monitoring
  // ---------------------------------------------------------------------------
  api.get('/admin/overview', requireAuth, requireAdmin, adminLimiter, (_req: Request, res: Response) => {
    const auditPage = store.getAdminAuditLogs(1, 25);
    res.json({
      metrics: store.getMetrics(),
      alerts: store.getAlerts(),
      auditLogs: auditPage.logs,
      players: store.listPlayerSummariesForAdmin(),
      aiProfiles: AI_DIFFICULTY_PROFILES,
      aiOverrides: store.getAiConfigOverrides(),
    });
  });

  api.get('/admin/audit-logs', requireAuth, requireAdmin, adminLimiter, (req: Request, res: Response) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 25);
    res.json(
      store.getAdminAuditLogs(
        Number.isFinite(page) ? page : 1,
        Number.isFinite(limit) ? limit : 25
      )
    );
  });

  api.post(
    '/admin/ai-comparison',
    requireAuth,
    requireAdmin,
    adminLimiter,
    (req: Request, res: Response) => {
      const diff = req.body?.difficulty as Difficulty;
      if (!VALID_DIFFICULTIES.has(diff)) {
        res.status(400).json({ error: 'Invalid difficulty for AI comparison suite.' });
        return;
      }
      const results = runAiComparisonSuite(diff);
      store.recordAdminAuditLog({
        adminId: req.authUser!.userId,
        adminUsername: req.authUser!.username,
        action: 'RUN_AI_COMPARISON',
        target: diff,
        detail: `Executed deterministic Tests A/B/C for ${diff}`,
      });
      res.json({ difficulty: diff, results });
    }
  );

  api.put('/admin/ai-config', requireAuth, requireAdmin, adminLimiter, (req: Request, res: Response) => {
    const diff = req.body?.difficulty as Difficulty;
    if (!VALID_DIFFICULTIES.has(diff)) {
      res.status(400).json({ error: 'Invalid difficulty.' });
      return;
    }

    const base = AI_DIFFICULTY_PROFILES[diff];
    const clampNum = (val: unknown, fallback: number, min: number, max: number) => {
      if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
      return Math.min(max, Math.max(min, Number(val.toFixed(2))));
    };

    const override: DifficultyOverride = {
      thinkInterval: clampNum(req.body?.thinkInterval, base.thinkInterval, 0.05, 0.6),
      baseBlock: clampNum(req.body?.baseBlock, base.baseBlock, 0.05, 0.9),
      baseDodge: clampNum(req.body?.baseDodge, base.baseDodge, 0.05, 0.85),
      baseCounter: clampNum(req.body?.baseCounter, base.baseCounter, 0.05, 0.95),
      aggressionBase: clampNum(req.body?.aggressionBase, base.aggressionBase, 0.1, 0.95),
      adaptAuthority: clampNum(req.body?.adaptAuthority, base.adaptAuthority, 0.1, 1.0),
    };

    store.setAiConfigOverride(diff, override);
    store.recordAdminAuditLog({
      adminId: req.authUser!.userId,
      adminUsername: req.authUser!.username,
      action: 'UPDATE_AI_CONFIG',
      target: diff,
      detail: `Updated AI parameters for ${diff} (blk=${override.baseBlock}, ddg=${override.baseDodge})`,
    });
    res.json({ difficulty: diff, override });
  });

  api.delete(
    '/admin/players/:playerId/records',
    requireAuth,
    requireAdmin,
    adminLimiter,
    (req: Request, res: Response) => {
      const playerId = String(req.params.playerId || '');
      if (!/^USR-[a-zA-Z0-9-]{4,24}$/.test(playerId)) {
        res.status(400).json({ error: 'Invalid player ID format.' });
        return;
      }
      if (!store.resetPlayerRecordsByAdmin(playerId)) {
        res.status(404).json({ error: 'Player record not found.' });
        return;
      }
      store.recordAdminAuditLog({
        adminId: req.authUser!.userId,
        adminUsername: req.authUser!.username,
        action: 'RESET_PLAYER_RECORDS',
        target: playerId,
        detail: `Reset XP, match summaries, and event history for ${playerId}`,
      });
      res.json({ ok: true, playerId });
    }
  );

  api.post('/admin/alerts/clear', requireAuth, requireAdmin, adminLimiter, (req: Request, res: Response) => {
    store.clearAlerts();
    store.recordAdminAuditLog({
      adminId: req.authUser!.userId,
      adminUsername: req.authUser!.username,
      action: 'CLEAR_SECURITY_ALERTS',
      target: 'security_alerts',
      detail: 'Cleared active security alert feed',
    });
    res.json({ ok: true });
  });

  // Restrict unknown methods / unknown routes inside /api cleanly
  api.all('/{*splat}', (req: Request, res: Response) => {
    res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
  });

  // Safe error handler (never leaks stack traces or secrets)
  api.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({ error: 'Request payload exceeds 64KB limit.' });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Malformed JSON payload.' });
      return;
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  return api;
}

export function createSecurityApp(store: ServerSecurityStore = securityStore): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use('/api', createApiRouter(store));
  return app;
}
