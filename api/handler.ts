import type { Request, Response } from "express";
import {
  assertCloudRuntimeDatabaseRole,
  createCloudApplication
} from "../src/server/cloud/cloudServer.ts";
import { readCloudServerConfig } from "../src/server/cloud/cloudServerConfig.ts";

const cloudApplication = createCloudApplication(readCloudServerConfig());
let databaseRoleCheck: Promise<void> | undefined;

async function verifyDatabaseRuntimeRole(): Promise<void> {
  if (!databaseRoleCheck) {
    databaseRoleCheck = cloudApplication.pool.query("SELECT 1")
      .then(() => assertCloudRuntimeDatabaseRole(cloudApplication.pool))
      .catch(error => {
        databaseRoleCheck = undefined;
        throw error;
      });
  }
  await databaseRoleCheck;
}

export default async function handler(req: Request, res: Response): Promise<void> {
  const requestUrl = new URL(req.url || "/", `https://${req.headers.host || "localhost"}`);
  const rewrittenPath = requestUrl.searchParams.get("__boh_path");
  if (rewrittenPath) {
    requestUrl.searchParams.delete("__boh_path");
    req.url = rewrittenPath + (requestUrl.search ? requestUrl.search : "");
  }

  // Liveness remains available during database outages. All data/API routes
  // require a verified least-privilege PostgreSQL runtime role.
  if (req.url?.split("?")[0] !== "/health") {
    try {
      await verifyDatabaseRuntimeRole();
    } catch (error) {
      console.error("Cloud database readiness check failed:", error instanceof Error ? error.message : "Unknown error");
      res.status(503).json({ status: "not_ready", database: "unavailable" });
      return;
    }
  }

  cloudApplication.app(req, res);
}
