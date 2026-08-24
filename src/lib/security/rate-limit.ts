import { errors } from "@/lib/errors";

/**
 * In-memory rate limiting (spec §23).
 *
 * A fixed window per key, held in process memory. For a single-node
 * self-hosted deployment this is sufficient and adds no infrastructure; the
 * interface matches what a Redis-backed limiter would expose, so swapping it
 * later is a one-file change.
 *
 * Limitation, stated rather than hidden: with multiple server instances each
 * enforces its own limit independently.
 */

interface Window {
  count: number;
  resetAt: number;
}

const windows = new Map<string, Window>();

// Bound the map so a flood of distinct keys cannot grow it without limit.
const MAX_TRACKED_KEYS = 10_000;

function sweep(now: number) {
  if (windows.size < MAX_TRACKED_KEYS) return;
  for (const [key, window] of windows) {
    if (window.resetAt <= now) windows.delete(key);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds = 60,
): RateLimitResult {
  const now = Date.now();
  sweep(now);

  const existing = windows.get(key);

  if (!existing || existing.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { allowed: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: limit - existing.count,
    retryAfterSeconds: 0,
  };
}

/** Throws a rate-limit AppError when the caller is over budget. */
export function enforceRateLimit(
  key: string,
  limit: number,
  windowSeconds = 60,
): void {
  const result = checkRateLimit(key, limit, windowSeconds);
  if (!result.allowed) throw errors.rateLimited(result.retryAfterSeconds);
}

/** Test seam. */
export function resetRateLimits(): void {
  windows.clear();
}
