import type { Request } from 'express';

export function isTrustedProxyEnvironment(): boolean {
  return (
    process.env.VERCEL === '1' ||
    Boolean(process.env.RAILWAY_ENVIRONMENT) ||
    Boolean(process.env.K_SERVICE)
  );
}

export function getClientIp(req: Request): string {
  if (isTrustedProxyEnvironment()) {
    const vercelIp = req.headers['x-vercel-forwarded-for'];
    if (typeof vercelIp === 'string' && vercelIp.trim()) {
      return vercelIp.split(',')[0].trim();
    }
    const realIp = req.headers['x-real-ip'];
    if (typeof realIp === 'string' && realIp.trim()) {
      return realIp.trim();
    }
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, BucketEntry>();

export function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const existing = memoryBuckets.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    const next: BucketEntry = { count: 1, resetAt: now + windowMs };
    memoryBuckets.set(bucketKey, next);
    return { allowed: true, remaining: Math.max(0, maxRequests - 1), resetAt: next.resetAt };
  }

  existing.count += 1;
  if (existing.count > maxRequests) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    resetAt: existing.resetAt,
  };
}

export function resetRateLimitsForTests(): void {
  memoryBuckets.clear();
}
