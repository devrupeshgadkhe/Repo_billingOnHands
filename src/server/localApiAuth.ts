import type { RequestHandler, Response } from "express";

export const LOCAL_SESSION_COOKIE_NAME = "boh_local_session";
export const LOCAL_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export function readLocalSessionCookie(cookieHeader?: string | null): string {
  if (typeof cookieHeader !== "string" || cookieHeader.length > 8192) return "";
  for (const segment of cookieHeader.split(";")) {
    const separator = segment.indexOf("=");
    if (separator < 0) continue;
    if (segment.slice(0, separator).trim() !== LOCAL_SESSION_COOKIE_NAME) continue;
    try {
      const value = decodeURIComponent(segment.slice(separator + 1).trim());
      return /^sess_[a-z0-9._-]{1,240}$/i.test(value) ? value : "";
    } catch {
      return "";
    }
  }
  return "";
}

export function setLocalSessionCookie(
  response: Response,
  token: string,
  maxAgeSeconds = LOCAL_SESSION_TTL_SECONDS
): void {
  if (!/^sess_[a-z0-9._-]{1,240}$/i.test(token) ||
      !Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 0) {
    throw new TypeError("Invalid local session cookie value.");
  }
  response.setHeader(
    "Set-Cookie",
    `${LOCAL_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}`
  );
}

export function clearLocalSessionCookie(response: Response): void {
  response.setHeader(
    "Set-Cookie",
    `${LOCAL_SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`
  );
}

/**
 * Local QR ordering is intentionally public. Every other local API route must
 * pass the live-session middleware; the exception list is deliberately exact.
 */
export function createLocalApiAuthenticationGate(requireSession: RequestHandler): RequestHandler {
  return (req, res, next) => {
    const publicRead = req.method === "GET" && req.path === "/public/table-menu";
    const publicOrder = req.method === "POST" && req.path === "/public/table-order";
    const health = req.method === "GET" && (req.path === "/health" || req.path === "/version");
    // The developer control plane has its own one-time claim and in-memory
    // developer-token authentication. Do not require a store-owner session
    // here; each protected enrollment/developer handler enforces that token.
    const developerControlPlane =
      req.path === "/enrollment" || req.path.startsWith("/enrollment/") ||
      req.path === "/developer" || req.path.startsWith("/developer/");
    if (publicRead || publicOrder || health || developerControlPlane) return next();
    return requireSession(req, res, next);
  };
}
