import assert from "node:assert/strict";
import test from "node:test";
import { LocalPairingRateLimiter } from "./localPairingRateLimit.ts";

test("allows attempts up to the configured sliding-window limit", () => {
  let now = 1_000;
  const limiter = new LocalPairingRateLimiter(3, 10_000, () => now);
  assert.equal(limiter.check("127.0.0.1").allowed, true);
  assert.equal(limiter.check("127.0.0.1").allowed, true);
  assert.equal(limiter.check("127.0.0.1").allowed, true);
  const blocked = limiter.check("127.0.0.1");
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 10);
  now += 10_001;
  assert.equal(limiter.check("127.0.0.1").allowed, true);
});

test("isolates source keys and clears a successfully paired account key", () => {
  const limiter = new LocalPairingRateLimiter(1, 1_000, () => 2_000);
  assert.equal(limiter.check("client-a:cashier").allowed, true);
  assert.equal(limiter.check("client-a:cashier").allowed, false);
  assert.equal(limiter.check("client-b:cashier").allowed, true);
  limiter.clear("client-a:cashier");
  assert.equal(limiter.check("client-a:cashier").allowed, true);
});

test("bounds key cardinality and rejects empty keys safely", () => {
  const limiter = new LocalPairingRateLimiter(2, 60_000, () => 3_000, 1);
  assert.equal(limiter.check("").allowed, false);
  assert.equal(limiter.check("client-a").allowed, true);
  assert.equal(limiter.check("client-b").allowed, false);
});

test("rejects invalid limiter configuration", () => {
  assert.throws(() => new LocalPairingRateLimiter(0));
  assert.throws(() => new LocalPairingRateLimiter(2, 0));
  assert.throws(() => new LocalPairingRateLimiter(2, 1000, Date.now, 0));
});
