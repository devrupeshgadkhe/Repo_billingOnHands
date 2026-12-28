/**
 * Shared Cloud Gemini credential source.
 * Cloud features consume only the existing server-side GEMINI_API_KEY environment
 * variable. Never persist credentials to Postgres, browser storage, or a new file.
 */
export function getConfiguredGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim() || "";
  return key.length >= 20 && !key.includes("MY_GEMINI_API_KEY") ? key : null;
}
