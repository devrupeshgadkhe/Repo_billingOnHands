import { createHash } from "node:crypto";
import type {
  SharedRateLimitGate
} from "./authRoutes.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

interface RateLimitRow {
  allowed: boolean;
  retry_after_seconds: number | string;
}

interface RateLimitPolicy {
  maxAttempts: number;
  windowSeconds: number;
  blockSeconds: number;
}

const POLICIES: Readonly<Record<string, RateLimitPolicy>> = Object.freeze({
  "cloud-login:ip:": {
    maxAttempts: 30,
    windowSeconds: 15 * 60,
    blockSeconds: 15 * 60
  },
  "cloud-login:account:": {
    maxAttempts: 10,
    windowSeconds: 15 * 60,
    blockSeconds: 30 * 60
  },
  "cloud-munimji:user:": {
    maxAttempts: 30,
    windowSeconds: 15 * 60,
    blockSeconds: 15 * 60
  }
});

/**
 * Shared, atomic rate limiting using the same PostgreSQL database as cloud auth.
 * Only SHA-256 digests of limiter keys are stored. The runtime role can execute
 * the narrow function but cannot read or mutate the bucket table directly.
 */
export class PostgresCloudRateLimitGate implements SharedRateLimitGate {
  constructor(private readonly pool: CloudPgPool) {}

  async consume(
    key: string
  ): Promise<
    | { allowed: true }
    | { allowed: false; retryAfterSeconds: number }
  > {
    if (typeof key !== "string" || key.length === 0 || key.length > 512) {
      throw new TypeError("A valid rate-limit key is required.");
    }

    const prefix = Object.keys(POLICIES).find(candidate => key.startsWith(candidate));
    if (!prefix) {
      throw new TypeError("Unknown cloud rate-limit key category.");
    }

    const policy = POLICIES[prefix];
    const keyHash = createHash("sha256").update(key, "utf8").digest();
    const client = await this.pool.connect();

    try {
      const result = await client.query<RateLimitRow>(
        "SELECT allowed, retry_after_seconds " +
          "FROM app_private.consume_cloud_rate_limit($1, $2, $3, $4)",
        [
          keyHash,
          policy.maxAttempts,
          policy.windowSeconds,
          policy.blockSeconds
        ]
      );

      const row = result.rows[0];
      if (!row || typeof row.allowed !== "boolean") {
        throw new Error("Cloud rate-limit function returned an invalid result.");
      }

      if (row.allowed) return { allowed: true };

      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Number(row.retry_after_seconds) || 1)
      };
    } finally {
      client.release();
    }
  }
}
