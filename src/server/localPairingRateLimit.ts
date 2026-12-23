export interface LocalPairingRateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Process-local sliding-window limiter for the unauthenticated device-pair
 * endpoint. LAN hosting remains disabled; a future multi-process/LAN server
 * must replace this with shared, atomic storage before enabling remote access.
 */
export class LocalPairingRateLimiter {
  private readonly attempts = new Map<string, number[]>();

  constructor(
    private readonly maxAttempts = 8,
    private readonly windowMs = 15 * 60 * 1000,
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 10_000
  ) {
    if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 ||
        !Number.isSafeInteger(windowMs) || windowMs < 1 ||
        !Number.isSafeInteger(maxKeys) || maxKeys < 1) {
      throw new Error("Invalid local pairing rate-limit configuration.");
    }
  }

  check(key: string): LocalPairingRateLimitDecision {
    const normalizedKey = typeof key === "string" ? key.trim().slice(0, 256) : "";
    if (!normalizedKey) return { allowed: false, retryAfterSeconds: Math.ceil(this.windowMs / 1000) };

    const now = this.now();
    const cutoff = now - this.windowMs;
    const recent = (this.attempts.get(normalizedKey) || []).filter((timestamp) => timestamp > cutoff);

    if (recent.length >= this.maxAttempts) {
      this.attempts.set(normalizedKey, recent);
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((recent[0] + this.windowMs - now) / 1000))
      };
    }

    if (!this.attempts.has(normalizedKey) && this.attempts.size >= this.maxKeys) {
      for (const [existingKey, timestamps] of this.attempts) {
        const active = timestamps.filter((timestamp) => timestamp > cutoff);
        if (active.length === 0) this.attempts.delete(existingKey);
        else this.attempts.set(existingKey, active);
      }
      if (this.attempts.size >= this.maxKeys) {
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(this.windowMs / 1000)) };
      }
    }

    recent.push(now);
    this.attempts.set(normalizedKey, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  clear(key: string): void {
    const normalizedKey = typeof key === "string" ? key.trim().slice(0, 256) : "";
    if (normalizedKey) this.attempts.delete(normalizedKey);
  }
}
