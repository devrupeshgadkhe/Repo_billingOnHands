import type { Request, RequestHandler } from "express";
import {
  resolveAuthSession
} from "./authRepository.ts";
import {
  hashOpaqueSessionToken
} from "./sessionTokens.ts";
import {
  hasActiveTenantShopMembership
} from "./tenantMembership.ts";
import {
  withCloudTransaction,
  type CloudPgPool
} from "./tenantTransaction.ts";

export interface CloudPrincipal {
  readonly userId: string;
  readonly sessionId: string;
  readonly tenantId: string;
  readonly shopId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      cloudPrincipal?: CloudPrincipal;
    }
  }
}

export interface CloudAuthMiddlewareOptions {
  cookieName?: string;
  idleTimeoutMs?: number;
  requireShop?: boolean;
}

const DEFAULT_COOKIE_NAME = "__Host-boh_session";
const DEFAULT_IDLE_TIMEOUT_MS = 12 * 60 * 60 * 1000;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readCookie(req: Request, cookieName: string): string | null {
  const cookieHeader = req.get("cookie");
  if (!cookieHeader) return null;

  for (const segment of cookieHeader.split(";")) {
    const separator = segment.indexOf("=");
    if (separator < 0) continue;

    const name = segment.slice(0, separator).trim();
    if (name !== cookieName) continue;

    try {
      return decodeURIComponent(segment.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }

  return null;
}

function sendError(
  res: Parameters<RequestHandler>[1],
  status: number,
  error: string
): void {
  res.status(status).json({ error });
}

export function createCloudAuthMiddleware(
  pool: CloudPgPool,
  options: CloudAuthMiddlewareOptions = {}
): RequestHandler {
  const cookieName = options.cookieName ?? DEFAULT_COOKIE_NAME;
  const idleTimeoutMs = options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS;
  const requireShop = options.requireShop ?? true;

  return (req, res, next) => {
    const run = async (): Promise<void> => {
      const token = readCookie(req, cookieName);
      if (!token || !TOKEN_PATTERN.test(token)) {
        sendError(res, 401, "Authentication is required.");
        return;
      }

      const tenantId = req.get("x-tenant-id")?.trim();
      const shopId = req.get("x-shop-id")?.trim() || null;

      if (!tenantId || !UUID_PATTERN.test(tenantId)) {
        sendError(res, 400, "A valid tenant context is required.");
        return;
      }

      if (requireShop && !shopId) {
        sendError(res, 400, "A valid shop context is required.");
        return;
      }

      if (shopId && !UUID_PATTERN.test(shopId)) {
        sendError(res, 400, "A valid shop context is required.");
        return;
      }

      const tokenHash = hashOpaqueSessionToken(token);
      const session = await withCloudTransaction(pool, (client) =>
        resolveAuthSession(
          client,
          tokenHash,
          new Date(Date.now() + idleTimeoutMs)
        )
      );

      if (!session) {
        sendError(res, 401, "Session is invalid or expired.");
        return;
      }

      const context = {
        userId: session.userId,
        tenantId,
        shopId
      };

      const membershipAllowed = await hasActiveTenantShopMembership(
        pool,
        context
      );

      if (!membershipAllowed) {
        sendError(res, 403, "The selected tenant or shop is not accessible.");
        return;
      }

      req.cloudPrincipal = Object.freeze({
        userId: session.userId,
        sessionId: session.sessionId,
        tenantId,
        shopId
      });
    };

    void run().then(() => {
      if (req.cloudPrincipal) next();
      else if (res.headersSent) return;
    }).catch(next);
  };
}
