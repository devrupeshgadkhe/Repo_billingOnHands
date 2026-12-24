import express from "express";
import {
  createLocalBackupSnapshot,
  LocalBackupError,
  readLocalBackupSnapshot
} from "./localBackupStore.js";
import type { DatabaseState } from "../types.js";

interface LocalBackupInstallLock { businessModeLocked: boolean; businessType?: unknown; }
interface LocalBackupRouterDependencies {
  backupDirectory: string;
  readCurrentState: () => DatabaseState;
  writeState: (state: DatabaseState) => void;
  readInstallLock: () => LocalBackupInstallLock;
  normalizeDatabaseState: (state: Record<string, unknown>) => DatabaseState;
  generateBackupFileName: (businessName: string) => string;
  createSnapshot?: typeof createLocalBackupSnapshot;
  readSnapshot?: typeof readLocalBackupSnapshot;
  requireAdministration?: express.RequestHandler;
}

export function createLocalBackupRouter(deps: LocalBackupRouterDependencies): express.Router {
  const router = express.Router();
  const createSnapshot = deps.createSnapshot || createLocalBackupSnapshot;
  const readSnapshot = deps.readSnapshot || readLocalBackupSnapshot;
  const requireAdministration: express.RequestHandler = deps.requireAdministration || ((_req, _res, next) => next());

  router.get("/backups/download/:filename", requireAdministration, (req, res) => {
    const { filename } = req.params;
    try {
      const backup = readSnapshot(deps.backupDirectory, filename);
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.send(JSON.stringify(backup, null, 2));
    } catch (error) {
      if (error instanceof LocalBackupError) {
        const status = error.code === "NOT_FOUND" ? 404 : error.code === "TOO_LARGE" ? 413 : error.code === "INVALID_FILENAME" ? 400 : 422;
        return res.status(status).json({ error: error.message });
      }
      return res.status(500).json({ error: "Could not read backup file." });
    }
  });

  router.post("/backups/restore/:filename", requireAdministration, (req, res) => {
    const { filename } = req.params;
    try {
      const parsed = readSnapshot(deps.backupDirectory, filename);
      const lock = deps.readInstallLock();
      const parsedBusiness = parsed.business as Record<string, unknown>;
      const preservedBusinessType = lock.businessModeLocked && lock.businessType ? lock.businessType : parsedBusiness.businessType;
      const normalized = deps.normalizeDatabaseState({
        ...parsed,
        business: { ...parsedBusiness, businessType: preservedBusinessType }
      });
      const currentData = deps.readCurrentState();
      const safetySnapshot = createSnapshot(
        deps.backupDirectory,
        deps.generateBackupFileName(currentData.business?.name || "BillingOnHand"),
        currentData
      );
      deps.writeState(normalized);
      return res.json({
        message: `Database restored successfully from '${filename}'. Previous data was saved as '${safetySnapshot.fileName}'.`,
        business: normalized.business,
        safetyBackup: safetySnapshot
      });
    } catch (error) {
      if (error instanceof LocalBackupError) {
        const status = error.code === "NOT_FOUND" ? 404 : error.code === "TOO_LARGE" ? 413 : error.code === "INVALID_FILENAME" ? 400 : 422;
        return res.status(status).json({ error: error.message });
      }
      return res.status(500).json({ error: "Restore failed: " + (error instanceof Error ? error.message : "Unknown error.") });
    }
  });

  router.post("/db/restore", requireAdministration, (req, res) => {
    try {
      const data = req.body as Record<string, unknown> | null;
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        return res.status(400).json({ error: "Invalid backup file structure." });
      }
      const business = data.business;
      if (!business || typeof business !== "object" || Array.isArray(business) ||
          !Array.isArray(data.items) || !Array.isArray(data.parties) || !Array.isArray(data.invoices)) {
        return res.status(400).json({ error: "The backup structure is invalid or missing required sections (business, items, parties or invoices)." });
      }
      const lock = deps.readInstallLock();
      const preservedBusinessType = lock.businessModeLocked && lock.businessType ? lock.businessType : (business as Record<string, unknown>).businessType;
      const normalized = deps.normalizeDatabaseState({
        ...data,
        business: { ...(business as Record<string, unknown>), businessType: preservedBusinessType }
      });
      const currentData = deps.readCurrentState();
      const safetySnapshot = createSnapshot(
        deps.backupDirectory,
        deps.generateBackupFileName(currentData.business?.name || "BillingOnHand"),
        currentData
      );
      deps.writeState(normalized);
      return res.json({
        message: `Store database restored successfully. Previous data was saved as '${safetySnapshot.fileName}'.`,
        safetyBackup: safetySnapshot
      });
    } catch (error) {
      return res.status(500).json({
        error: "Unable to parse and load the backup file payload: " +
          (error instanceof Error ? error.message : "Unknown error.")
      });
    }
  });
  return router;
}
