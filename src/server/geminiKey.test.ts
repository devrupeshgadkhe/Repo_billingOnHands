import test from "node:test";
import assert from "node:assert/strict";
import { getConfiguredGeminiApiKey } from "./geminiKey.ts";

test("shared Gemini resolver reads only the existing server environment variable", () => {
  const previous = process.env.GEMINI_API_KEY;
  try {
    process.env.GEMINI_API_KEY = "  test-existing-gemini-key-123456  ";
    assert.equal(getConfiguredGeminiApiKey(), "test-existing-gemini-key-123456");
    process.env.GEMINI_API_KEY = "MY_GEMINI_API_KEY";
    assert.equal(getConfiguredGeminiApiKey(), null);
    process.env.GEMINI_API_KEY = "short";
    assert.equal(getConfiguredGeminiApiKey(), null);
    delete process.env.GEMINI_API_KEY;
    assert.equal(getConfiguredGeminiApiKey(), null);
  } finally {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  }
});
