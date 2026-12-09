import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Lightweight sliding-window in-memory rate limiter protecting auth and Gemini intake
 * endpoints against brute-force attacks and API quota exhaustion (zero external bloat).
 */
export function createRateLimiter(options: { windowMs: number; maxRequests: number; label: string }) {
  const buckets = new Map<string, Bucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip || 'local';
    const now = Date.now();

    if (buckets.size > 2000) {
      for (const [bucketKey, bucket] of buckets.entries()) {
        if (now >= bucket.resetAt) buckets.delete(bucketKey);
      }
    }

    const current = buckets.get(key);

    if (!current || now >= current.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (current.count >= options.maxRequests) {
      const retryAfterSec = Math.ceil((current.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded for ${options.label}. Try again in ${retryAfterSec}s.`,
      });
      return;
    }

    current.count += 1;
    next();
  };
}
