import type { NextFunction, Request, Response } from 'express';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix: string;
  message?: string;
}

export interface RateLimitMiddleware {
  (req: Request, res: Response, next: NextFunction): void;
  reset: () => void;
}

function getClientKey(req: Request, keyPrefix: string): string {
  const ip =
    (typeof req.ip === 'string' && req.ip.trim()) ||
    req.socket?.remoteAddress ||
    'unknown';
  return `${keyPrefix}:${ip}`;
}

export function createRateLimiter(options: RateLimitOptions): RateLimitMiddleware {
  const hits = new Map<string, number[]>();
  const message =
    options.message ?? 'Too many requests. Please wait a few minutes and try again.';

  const cleanupIntervalMs = Math.max(options.windowMs, 60_000);
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [key, timestamps] of hits.entries()) {
      const kept = timestamps.filter((ts) => ts > cutoff);
      if (kept.length === 0) {
        hits.delete(key);
      } else {
        hits.set(key, kept);
      }
    }
  }, cleanupIntervalMs);
  cleanupTimer.unref?.();

  const middleware = ((req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const key = getClientKey(req, options.keyPrefix);

    const existing = hits.get(key) ?? [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= options.max) {
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.setHeader('X-RateLimit-Limit', String(options.max));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({ error: message });
      return;
    }

    recent.push(now);
    hits.set(key, recent);
    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.max - recent.length)));
    next();
  }) as RateLimitMiddleware;

  middleware.reset = () => {
    hits.clear();
  };

  return middleware;
}
