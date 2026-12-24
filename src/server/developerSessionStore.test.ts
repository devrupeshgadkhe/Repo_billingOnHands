import assert from "node:assert/strict";
import test from "node:test";
import { DeveloperSessionStore } from "./developerSessionStore.ts";

test("issues and resolves a developer session only while it is registered", () => {
  const store = new DeveloperSessionStore(() => 1_000);
  store.issue("signed-token", "dev:owner", 500);
  assert.equal(store.resolve("signed-token"), "dev:owner");
  assert.equal(store.resolve("unknown-token"), null);
});

test("expires a developer session at its exact expiry boundary", () => {
  let now = 2_000;
  const store = new DeveloperSessionStore(() => now);
  store.issue("expires", "dev:owner", 100);
  now = 2_099;
  assert.equal(store.resolve("expires"), "dev:owner");
  now = 2_100;
  assert.equal(store.resolve("expires"), null);
  assert.equal(store.resolve("expires"), null);
});

test("revokes one developer session without affecting another active session", () => {
  const store = new DeveloperSessionStore(() => 3_000);
  store.issue("first", "dev:first", 1_000);
  store.issue("second", "dev:second", 1_000);
  assert.equal(store.revoke("first"), true);
  assert.equal(store.revoke("first"), false);
  assert.equal(store.resolve("first"), null);
  assert.equal(store.resolve("second"), "dev:second");
});

test("rejects invalid session issuance and prunes expired entries on issue", () => {
  let now = 4_000;
  const store = new DeveloperSessionStore(() => now);
  assert.throws(() => store.issue("", "dev:owner", 1), TypeError);
  assert.throws(() => store.issue("token", "dev:owner", 0), TypeError);
  store.issue("old", "dev:old", 10);
  now = 4_010;
  store.issue("new", "dev:new", 100);
  assert.equal(store.resolve("old"), null);
  assert.equal(store.resolve("new"), "dev:new");
});
