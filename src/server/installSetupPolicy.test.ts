import assert from "node:assert/strict";
import test from "node:test";
import { canReplaceTemporaryFirstRunOwner } from "./installSetupPolicy.ts";

const temporaryAdmin = [{ username: "admin", passwordHash: "admin123", role: "owner" }];

test("allows replacing the documented temporary owner on a pristine blank installation", () => {
  assert.equal(canReplaceTemporaryFirstRunOwner(temporaryAdmin, false), true);
});

test("never replaces a temporary owner after business data exists", () => {
  assert.equal(canReplaceTemporaryFirstRunOwner(temporaryAdmin, true), false);
});

test("never replaces a real owner credential during public first-run setup", () => {
  assert.equal(canReplaceTemporaryFirstRunOwner([
    { username: "owner01", passwordHash: "scrypt$real-hash", role: "owner" }
  ], false), false);
});

test("never replaces credentials when multiple users or a non-owner admin exist", () => {
  assert.equal(canReplaceTemporaryFirstRunOwner([
    ...temporaryAdmin,
    { username: "cashier", passwordHash: "scrypt$cashier", role: "employee" }
  ], false), false);
  assert.equal(canReplaceTemporaryFirstRunOwner([
    { username: "admin", passwordHash: "admin123", role: "employee" }
  ], false), false);
});
