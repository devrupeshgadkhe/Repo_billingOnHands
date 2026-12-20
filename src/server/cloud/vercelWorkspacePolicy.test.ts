import assert from "node:assert/strict";
import test from "node:test";
import { isLegacyVercelWorkspaceEnabled } from "../vercelWorkspacePolicy.ts";

test("legacy Vercel workspace is disabled when the flag is missing", () => {
  assert.equal(isLegacyVercelWorkspaceEnabled({}), false);
});

test("legacy Vercel workspace requires an explicit true opt-in", () => {
  assert.equal(isLegacyVercelWorkspaceEnabled({ BOH_ENABLE_LEGACY_VERCEL_WORKSPACE: "false" }), false);
  assert.equal(isLegacyVercelWorkspaceEnabled({ BOH_ENABLE_LEGACY_VERCEL_WORKSPACE: "true" }), true);
  assert.equal(isLegacyVercelWorkspaceEnabled({ BOH_ENABLE_LEGACY_VERCEL_WORKSPACE: "1" }), true);
});
