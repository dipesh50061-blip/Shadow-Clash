import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { AI_DIFFICULTY_PROFILES } from '../src/game/ai.ts';
import { runAiComparisonSuite } from '../src/game/aiTestRunner.ts';
import type { Difficulty } from '../src/game/types.ts';
import {
  createAdminRecord,
  createPlayerRecord,
  isEnvAdminPasscodeConfigured,
  issueSessionToken,
  requireAdmin,
  requireAuth,
  validatePassword,
  validateUsername,
  verifyEnvAdminPasscode,
  verifyPassword,
} from './auth.ts';
import { signMatchToken, verifyAndComputeMatchRecord, verifyMatchToken } from './matchVerifier.ts';
import { createSlidingRateLimiter, getClientIp, hasDangerousObjectKeys } from './rateLimit.ts';
import type { DifficultyOverride } from './securityTypes.ts';
import { securityStore } from './store.ts';

const VALID_DIFFICULTIES = new Set<Difficulty>(['easy', 'medium', 'hard', 'expert']);

function isOriginAllowed(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Same-origin non-CORS or server test client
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

export function createApiRouter(): express.Router {
  const api = express.Router();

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

    securityStore.incrementApiRequest();
    next();
  });

  // Strict JSON body size limit (64KB)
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
    maxRequests: 120,
  });
  const authLimiter = createSlidingRateLimiter({
    name: 'auth_api',
    windowMs: 60_000,
    maxRequests: 12,
  });
  const matchLimiter = createSlidingRateLimiter({
    name: 'match_submit',
    windowMs: 60_000,
    maxRequests: 10,
    keyFn: (req) => `${req.authUser?.userId ?? 'anon'}:${getClientIp(req)}`,
  });
  const adminLimiter = createSlidingRateLimiter({
    name: 'admin_api',
    windowMs: 60_000,
    maxRequests: 30,
    keyFn: (req) => `${req.authUser?.userId ?? 'anon'}:${getClientIp(req)}`,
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
      securityStore.revokeToken(req.authTokenJti, req.authTokenExp);
    }
    res.json({ ok: true });
  });

  api.post('/auth/register', authLimiter, (req: Request, res: Response) => {
    const username = validateUsername(req.body?.username);
    const password = validatePassword(req.body?.password, 8);
    if (!username || !password) {
      res.status(400).json({
        error: 'Username must be 3-24 alphanumeric/_/- characters and password 8-128 characters.',
      });
      return;
    }

    // Explicitly assign least-privilege 'player' role on the server regardless of input
    const user = createPlayerRecord(username, password);
    if (!securityStore.createPlayerAccount(user)) {
      res.status(409).json({ error: 'Username is already registered.' });
      return;
    }

    securityStore.recordAuthSuccess();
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
      securityStore.recordAuthFailure(getClientIp(req), 'Invalid player login format');
      res.status(400).json({ error: 'Valid username and password are required.' });
      return;
    }

    const user = securityStore.getUserByUsername(username);
    if (!user || user.role !== 'player' || !verifyPassword(password, user.passwordHash)) {
      securityStore.recordAuthFailure(
        `${username}@${getClientIp(req)}`,
        `Failed player login attempt for ${username}`
      );
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    securityStore.recordAuthSuccess();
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
    const claimed = securityStore.hasAdminAccount();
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
    if (securityStore.hasAdminAccount()) {
      securityStore.recordAuthFailure(getClientIp(req), 'Duplicate admin claim attempt blocked');
      res.status(403).json({ error: 'Administrator account has already been claimed.' });
      return;
    }

    const password = validatePassword(req.body?.password, 10);
    if (!password) {
      res.status(400).json({ error: 'Administrator password must be 10-128 characters.' });
      return;
    }

    const admin = createAdminRecord(password);
    if (!securityStore.setAdminAccountAtomic(admin)) {
      res.status(403).json({ error: 'Administrator account has already been claimed.' });
      return;
    }

    securityStore.recordAuthSuccess();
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
      securityStore.recordAuthFailure(getClientIp(req), 'Empty admin login attempt');
      res.status(400).json({ error: 'Administrator passcode is required.' });
      return;
    }

    const envActive = isEnvAdminPasscodeConfigured();
    let verified = false;
    if (envActive) {
      verified = verifyEnvAdminPasscode(password);
    } else {
      const admin = securityStore.getAdminAccount();
      verified = Boolean(admin && verifyPassword(password, admin.passwordHash));
    }

    if (!verified) {
      securityStore.recordAuthFailure(getClientIp(req), 'Failed administrator sign-in attempt');
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }

    securityStore.recordAuthSuccess();
    const authUser = { userId: 'ADM-ROOT', username: 'ArenaAdmin', role: 'admin' as const };
    const session = issueSessionToken(authUser);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: authUser,
    });
  });

  // ---------------------------------------------------------------------------
  // Player Profile, Leaderboard & Competitive Match Verification
  // ---------------------------------------------------------------------------
  api.get('/leaderboard', (_req: Request, res: Response) => {
    res.json({ leaderboard: securityStore.getLeaderboard(20) });
  });

  api.get('/player/profile', requireAuth, (req: Request, res: Response) => {
    const profile = securityStore.getProfile(req.authUser!.userId);
    if (!profile) {
      res.status(404).json({ error: 'Player profile not found for this account.' });
      return;
    }
    res.json({ profile });
  });

  api.get('/player/matches', requireAuth, (req: Request, res: Response) => {
    const matches = securityStore.getPlayerMatches(req.authUser!.userId);
    res.json({ matches });
  });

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

    const session = securityStore.createPendingMatch(req.authUser!.userId, diff);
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

  api.post('/matches/submit', requireAuth, matchLimiter, (req: Request, res: Response) => {
    if (req.authUser!.role !== 'player') {
      res.status(403).json({ error: 'Only player accounts can submit match results.' });
      return;
    }

    const matchToken = req.body?.matchToken;
    const tokenPayload = typeof matchToken === 'string' ? verifyMatchToken(matchToken) : null;
    if (!tokenPayload) {
      securityStore.recordMatchTamper(
        req.authUser!.username,
        'Rejected match submission with invalid or expired matchToken'
      );
      res.status(400).json({ error: 'Invalid or expired match verification token.' });
      return;
    }

    if (tokenPayload.playerId !== req.authUser!.userId) {
      securityStore.recordMatchTamper(
        req.authUser!.username,
        `Cross-player matchToken hijack attempt (${tokenPayload.matchId})`
      );
      res.status(403).json({ error: 'Match token does not belong to the signed-in player.' });
      return;
    }

    if (!securityStore.consumePendingMatch(tokenPayload.matchId)) {
      securityStore.recordMatchTamper(
        req.authUser!.username,
        `Duplicate or expired match submission attempt (${tokenPayload.matchId})`
      );
      res.status(409).json({ error: 'Match has already been submitted or expired.' });
      return;
    }

    const verification = verifyAndComputeMatchRecord({
      matchId: tokenPayload.matchId,
      playerId: req.authUser!.userId,
      username: req.authUser!.username,
      difficulty: tokenPayload.difficulty,
      events: req.body?.events,
      adaptationLevel: req.body?.adaptationLevel,
      aiDefensePct: req.body?.aiDefensePct,
      aiBlockSuccessPct: req.body?.aiBlockSuccessPct,
      aiDodgeSuccessPct: req.body?.aiDodgeSuccessPct,
      aiCounterSuccessPct: req.body?.aiCounterSuccessPct,
      strategyChangesSummary: req.body?.strategyChangesSummary,
    });

    if (!verification.ok) {
      securityStore.recordMatchTamper(req.authUser!.username, verification.reason);
      res.status(422).json({ error: verification.reason });
      return;
    }

    const updatedProfile = securityStore.recordVerifiedMatch(verification.record);
    res.status(201).json({
      record: verification.record,
      profile: updatedProfile,
    });
  });

  // ---------------------------------------------------------------------------
  // Strict Admin-Only Developer Console & Security Monitoring Endpoints
  // ---------------------------------------------------------------------------
  api.get('/admin/overview', requireAuth, requireAdmin, adminLimiter, (_req: Request, res: Response) => {
    res.json({
      metrics: securityStore.getMetrics(),
      alerts: securityStore.getAlerts(),
      players: securityStore.listPlayerSummariesForAdmin(),
      aiProfiles: AI_DIFFICULTY_PROFILES,
      aiOverrides: securityStore.getAiConfigOverrides(),
    });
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

    securityStore.setAiConfigOverride(diff, override);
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
      if (!securityStore.resetPlayerRecordsByAdmin(playerId)) {
        res.status(404).json({ error: 'Player record not found.' });
        return;
      }
      res.json({ ok: true, playerId });
    }
  );

  api.post('/admin/alerts/clear', requireAuth, requireAdmin, adminLimiter, (_req: Request, res: Response) => {
    securityStore.clearAlerts();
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

export function createSecurityApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use('/api', createApiRouter());
  return app;
}
