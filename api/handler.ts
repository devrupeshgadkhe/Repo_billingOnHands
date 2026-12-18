import type { Request, Response } from "express";
import { createCloudApplication } from "../src/server/cloud/cloudServer.ts";
import { readCloudServerConfig } from "../src/server/cloud/cloudServerConfig.ts";

// Build-time esbuild bundles all internal TypeScript modules into api/handler.mjs.
// Only runtime packages (express, pg, argon2) remain external.
const cloudApplication = createCloudApplication(readCloudServerConfig());

export default function handler(req: Request, res: Response): void {
  // Vercel rewrites route paths through /api/index and carries the original
  // route in __boh_path. Restore that path before Express routing.
  const requestUrl = new URL(req.url || "/", `https://${req.headers.host || "localhost"}`);
  const rewrittenPath = requestUrl.searchParams.get("__boh_path");
  if (rewrittenPath) {
    requestUrl.searchParams.delete("__boh_path");
    req.url = rewrittenPath + (requestUrl.search ? requestUrl.search : "");
  }
  cloudApplication.app(req, res);
}
