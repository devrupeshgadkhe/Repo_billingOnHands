import assert from "node:assert/strict";
import test from "node:test";
import { resolveBootstrapSyncCursor } from "./localSyncReadiness.ts";

test("uses the nested bootstrap sequence as the initial pull cursor", () => {
  assert.equal(resolveBootstrapSyncCursor(0, { bootstrap: { syncSeq: 42 } }), 42);
});

test("does not use a top-level sequence or push acknowledgement as a pull cursor", () => {
  assert.equal(resolveBootstrapSyncCursor(7, { syncSeq: 99 } as never), 7);
  assert.equal(resolveBootstrapSyncCursor(7, {}), 7);
  assert.equal(resolveBootstrapSyncCursor(7, null), 7);
});

test("never moves the pull cursor backwards", () => {
  assert.equal(resolveBootstrapSyncCursor(50, { bootstrap: { syncSeq: 42 } }), 50);
});

test("ignores invalid, negative, fractional, and unsafe bootstrap sequences", () => {
  for (const syncSeq of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, "42", null]) {
    assert.equal(resolveBootstrapSyncCursor(9, { bootstrap: { syncSeq } }), 9);
  }
});

test("normalizes an invalid local cursor to zero", () => {
  assert.equal(resolveBootstrapSyncCursor(-3, { bootstrap: { syncSeq: 0 } }), 0);
  assert.equal(resolveBootstrapSyncCursor(Number.POSITIVE_INFINITY, undefined), 0);
});
