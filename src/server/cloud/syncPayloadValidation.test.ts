import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidSyncClientTimestamp,
  validateBootstrapSnapshot,
  validateSyncPushBody,
  validateSyncJsonObject
} from "./syncPayloadValidation.ts";

test("accepts representative business snapshots and bounded sync mutation payloads", () => {
  assert.equal(validateBootstrapSnapshot({
    business: { name: "Demo Store" },
    items: [{ id: "item-1", name: "Rice", rates: [10, 12] }],
    liquorShop: { products: [], purchases: [] }
  }), null);
  assert.equal(validateSyncPushBody({
    clientId: "BOH-CLIENT-001",
    deviceId: "DEV-COUNTER-01",
    mutations: [{ mutationId: "mutation-valid-0001", entityType: "item", entityId: "item-1", operation: "upsert", payload: { name: "Rice" } }]
  }), null);
});

test("rejects excessive nesting without recursive traversal", () => {
  let value: Record<string, unknown> = {};
  let cursor = value;
  for (let index = 0; index < 45; index += 1) {
    const next: Record<string, unknown> = {};
    cursor.child = next;
    cursor = next;
  }
  assert.match(validateBootstrapSnapshot(value) || "", /nested too deeply/);
});

test("rejects excessive arrays, object properties, strings, and total node counts", () => {
  assert.match(validateSyncJsonObject({ values: new Array(10_001).fill(1) }, {
    maxDepth: 5, maxNodes: 20_000, maxArrayLength: 10_000, maxStringLength: 100, maxObjectKeys: 10
  }) || "", /oversized array/);
  assert.match(validateSyncJsonObject({ values: { a: 1, b: 2, c: 3 } }, {
    maxDepth: 5, maxNodes: 20, maxArrayLength: 10, maxStringLength: 100, maxObjectKeys: 2
  }) || "", /object properties/);
  assert.match(validateSyncJsonObject({ value: "x".repeat(101) }, {
    maxDepth: 5, maxNodes: 20, maxArrayLength: 10, maxStringLength: 100, maxObjectKeys: 2
  }) || "", /oversized string/);
  assert.match(validateSyncJsonObject({ a: { b: { c: 1 } } }, {
    maxDepth: 5, maxNodes: 2, maxArrayLength: 10, maxStringLength: 100, maxObjectKeys: 10
  }) || "", /too many values/);
});

test("accepts ISO client timestamps and rejects ambiguous or oversized values", () => {
  assert.equal(isValidSyncClientTimestamp("2026-12-24T10:00:00.000Z"), true);
  assert.equal(isValidSyncClientTimestamp("2026-12-24T15:30:00+05:30"), true);
  assert.equal(isValidSyncClientTimestamp("yesterday"), false);
  assert.equal(isValidSyncClientTimestamp("2026-12-24"), false);
  assert.equal(isValidSyncClientTimestamp("2".repeat(65)), false);
});
