import type { NextFunction, Request, Response } from 'express';
import { securityStore } from './store.ts';

interface WindowBucket {
  timestamps: number[];
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

/**
 * Recursively detects prototype pollution or NoSQL-style `$` operator injection keys.
 */
export function hasDangerousObjectKeys(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return false;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (hasDangerousObjectKeys(value[i], depth + 1)) return true;
    }
    return false;
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (
      key.startsWith('$') ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype'
    ) {
      return true;
    }
    if (hasDangerousObjectKeys(obj[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

export interface RateLimiterOptions {
  name: string;
  windowMs: number;
  maxRequests: number;
  keyFn?: (req: Request) => string;
  store?: typeof securityStore;
}

export function createSlidingRateLimiter(opts: RateLimiterOptions) {
  const buckets = new Map<string, WindowBucket>();
  const targetStore = opts.store ?? securityStore;

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = opts.keyFn ? opts.keyFn(req) : getClientIp(req);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      buckets.set(key, bucket);
    }

    const cutoff = now - opts.windowMs;
    while (bucket.timestamps.length > 0 && bucket.timestamps[0] <= cutoff) {
      bucket.timestamps.shift();
    }

    if (bucket.timestamps.length >= opts.maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + opts.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      targetStore.recordRateLimitHit(key, `${opts.name}:${req.path}`);
      res.status(429).json({
        error: 'Too many requests. Please wait briefly before trying again.',
        retryAfterSec,
      });
      return;
    }

    bucket.timestamps.push(now);

    if (buckets.size > 5000) {
      for (const [k, b] of buckets.entries()) {
        if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] <= cutoff) {
          buckets.delete(k);
        }
      }
    }

    next();
  };
}
