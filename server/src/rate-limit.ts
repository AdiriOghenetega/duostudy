export interface RateLimitCheckResult {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

export interface SlidingWindowRateLimiterOptions {
  readonly maxRequests?: number;
  readonly windowMs?: number;
  readonly nowMs?: () => number;
}

export class SlidingWindowRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly nowMs: () => number;
  private readonly hitsByKey = new Map<string, number[]>();

  constructor(options: SlidingWindowRateLimiterOptions = {}) {
    this.maxRequests = options.maxRequests ?? 10;
    this.windowMs = options.windowMs ?? 3_600_000;
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  checkAndRecord(clientKey: string): RateLimitCheckResult {
    const now = this.nowMs();
    const cutoff = now - this.windowMs;
    const key = clientKey.trim().length > 0 ? clientKey.trim() : 'anonymous';

    if (this.hitsByKey.size > 2_000) {
      this.pruneExpired(cutoff);
    }

    const existing = this.hitsByKey.get(key) ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      this.hitsByKey.set(key, active);
      const oldest = active[0] ?? now;
      const retryMs = Math.max(1_000, oldest + this.windowMs - now);
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(retryMs / 1_000),
      };
    }

    active.push(now);
    this.hitsByKey.set(key, active);
    return {
      allowed: true,
      retryAfterSeconds: 0,
    };
  }

  private pruneExpired(cutoff: number): void {
    for (const [key, timestamps] of this.hitsByKey.entries()) {
      const remaining = timestamps.filter((ts) => ts > cutoff);
      if (remaining.length === 0) {
        this.hitsByKey.delete(key);
      } else {
        this.hitsByKey.set(key, remaining);
      }
    }
  }
}
