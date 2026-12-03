import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AuthUser, ServerUserRecord, UserRole } from './securityTypes.ts';
import { getClientIp } from './rateLimit.ts';
import type { ServerSecurityStore } from './store.ts';
import { securityStore } from './store.ts';

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
      authTokenJti?: string;
      authTokenExp?: number;
    }
  }
}

const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

function resolveSigningSecret(): Buffer {
  const configured = process.env.SESSION_SIGNING_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  return crypto.randomBytes(32);
}

const SIGNING_SECRET = resolveSigningSecret();

export function getSigningSecret(): Buffer {
  return SIGNING_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

// Constant-time dummy hash for anti-enumeration on missing user logins
const DUMMY_PASSWORD_HASH = hashPassword('ShadowClashDummyTimingGuard!1');

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function verifyDummyPassword(password: string): void {
  verifyPassword(password, DUMMY_PASSWORD_HASH);
}

export function isEnvAdminPasscodeConfigured(): boolean {
  const val = process.env.ADMIN_PASSCODE?.trim();
  return Boolean(val && val.length > 0);
}

export function verifyEnvAdminPasscode(candidate: string): boolean {
  const configured = process.env.ADMIN_PASSCODE?.trim();
  if (!configured || !candidate) return false;
  const a = crypto.createHash('sha256').update(configured, 'utf8').digest();
  const b = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

interface TokenClaims {
  sub: string;
  username: string;
  role: UserRole;
  jti: string;
  iat: number;
  exp: number;
}

export function signHmacPayload(payload: object): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyHmacPayload<T>(token: string): T | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function issueSessionToken(user: AuthUser): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const claims: TokenClaims = {
    sub: user.userId,
    username: user.username,
    role: user.role,
    jti: crypto.randomUUID(),
    iat: now,
    exp: expiresAt,
  };
  return {
    token: signHmacPayload(claims),
    expiresAt,
  };
}

export function verifySessionToken(
  token: string,
  store: ServerSecurityStore = securityStore
): { user: AuthUser; jti: string; exp: number } | null {
  const claims = verifyHmacPayload<TokenClaims>(token);
  if (!claims) return null;
  if (
    typeof claims.sub !== 'string' ||
    typeof claims.username !== 'string' ||
    (claims.role !== 'player' && claims.role !== 'admin') ||
    typeof claims.jti !== 'string' ||
    typeof claims.exp !== 'number'
  ) {
    return null;
  }
  if (claims.exp <= Date.now()) return null;
  if (store.isTokenRevoked(claims.jti)) return null;

  return {
    user: {
      userId: claims.sub,
      username: claims.username,
      role: claims.role,
    },
    jti: claims.jti,
    exp: claims.exp,
  };
}

export function createAuthMiddleware(store: ServerSecurityStore = securityStore) {
  const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    const verified = verifySessionToken(token, store);
    if (!verified) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }
    req.authUser = verified.user;
    req.authTokenJti = verified.jti;
    req.authTokenExp = verified.exp;
    next();
  };

  const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.authUser.role !== 'admin') {
      store.recordAdminAccess(
        `${req.authUser.username}@${getClientIp(req)}`,
        `${req.method} ${req.originalUrl}`,
        true
      );
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    store.recordAdminAccess(req.authUser.username, `${req.method} ${req.originalUrl}`, false);
    next();
  };

  return { requireAuth, requireAdmin };
}

const defaultAuth = createAuthMiddleware(securityStore);
export const requireAuth = defaultAuth.requireAuth;
export const requireAdmin = defaultAuth.requireAdmin;

export function validateUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[a-zA-Z0-9_-]{3,24}$/.test(trimmed)) return null;
  return trimmed;
}

export function validatePassword(raw: unknown, minLen = 8): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length < minLen || raw.length > 128) return null;
  return raw;
}

export function validateRegistrationPassword(raw: unknown): string | null {
  const pwd = validatePassword(raw, 8);
  if (!pwd) return null;
  if (!/[a-zA-Z]/.test(pwd) || !/[0-9]/.test(pwd)) return null;
  return pwd;
}

export function createPlayerRecord(username: string, password: string): ServerUserRecord {
  return {
    userId: `USR-${crypto.randomUUID().slice(0, 12)}`,
    username,
    normalizedUsername: username.toLowerCase(),
    role: 'player',
    passwordHash: hashPassword(password),
    createdAt: Date.now(),
  };
}

export function createAdminRecord(password: string): ServerUserRecord {
  return {
    userId: 'ADM-ROOT',
    username: 'ArenaAdmin',
    normalizedUsername: 'arenaadmin',
    role: 'admin',
    passwordHash: hashPassword(password),
    createdAt: Date.now(),
  };
}
