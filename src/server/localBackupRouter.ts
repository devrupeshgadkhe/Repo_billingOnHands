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
  createBackupPayload?: (state: DatabaseState) => Record<string, unknown>;
  prepareSyncBackupRestore?: (value: unknown) => { summary: { outboxEntries: number; inboxEntries: number }; apply(): void } | null;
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
  const createBackupPayload = deps.createBackupPayload || ((state) => state as unknown as Record<string, unknown>);
  const prepareSyncBackupRestore = deps.prepareSyncBackupRestore || (() => null);
  const splitBackupPayload = (value: Record<string, unknown>) => {
    const payload = { ...value };
    const syncBackup = payload.__bohLocalSyncBackup;
    delete payload.__bohLocalSyncBackup;
    return { databasePayload: payload, syncBackup };
  };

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
      const { databasePayload, syncBackup } = splitBackupPayload(parsed);
      let syncRestore: ReturnType<typeof prepareSyncBackupRestore>;
      try {
        syncRestore = prepareSyncBackupRestore(syncBackup);
      } catch (error) {
        return res.status(409).json({
          error: error instanceof Error ? error.message : "Backup sync queues could not be safely reconciled.",
          code: "SYNC_BACKUP_RESTORE_REJECTED"
        });
      }
      const lock = deps.readInstallLock();
      const parsedBusiness = databasePayload.business as Record<string, unknown>;
      const preservedBusinessType = lock.businessModeLocked && lock.businessType ? lock.businessType : parsedBusiness.businessType;
      const normalized = deps.normalizeDatabaseState({
        ...databasePayload,
        business: { ...parsedBusiness, businessType: preservedBusinessType }
      });
      const currentData = deps.readCurrentState();
      const safetySnapshot = createSnapshot(
        deps.backupDirectory,
        deps.generateBackupFileName(currentData.business?.name || "BillingOnHand"),
        createBackupPayload(currentData)
      );
      deps.writeState(normalized);
      try {
        syncRestore?.apply();
      } catch (error) {
        try {
          deps.writeState(currentData);
        } catch (rollbackError) {
          throw new Error(`Restore failed and local database rollback also failed; safety backup is '${safetySnapshot.fileName}'. ${rollbackError instanceof Error ? rollbackError.message : ""}`);
        }
        throw error;
      }
      return res.json({
        message: `Database restored successfully from '${filename}'. Previous data was saved as '${safetySnapshot.fileName}'.`,
        business: normalized.business,
        safetyBackup: safetySnapshot,
        syncQueues: syncRestore?.summary ?? null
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
      const { databasePayload, syncBackup } = splitBackupPayload(data);
      const business = databasePayload.business;
      if (!business || typeof business !== "object" || Array.isArray(business) ||
          !Array.isArray(databasePayload.items) || !Array.isArray(databasePayload.parties) || !Array.isArray(databasePayload.invoices)) {
        return res.status(400).json({ error: "The backup structure is invalid or missing required sections (business, items, parties or invoices)." });
      }
      let syncRestore: ReturnType<typeof prepareSyncBackupRestore>;
      try {
        syncRestore = prepareSyncBackupRestore(syncBackup);
      } catch (error) {
        return res.status(409).json({
          error: error instanceof Error ? error.message : "Backup sync queues could not be safely reconciled.",
          code: "SYNC_BACKUP_RESTORE_REJECTED"
        });
      }
      const lock = deps.readInstallLock();
      const preservedBusinessType = lock.businessModeLocked && lock.businessType ? lock.businessType : (business as Record<string, unknown>).businessType;
      const normalized = deps.normalizeDatabaseState({
        ...databasePayload,
        business: { ...(business as Record<string, unknown>), businessType: preservedBusinessType }
      });
      const currentData = deps.readCurrentState();
      const safetySnapshot = createSnapshot(
        deps.backupDirectory,
        deps.generateBackupFileName(currentData.business?.name || "BillingOnHand"),
        createBackupPayload(currentData)
      );
      deps.writeState(normalized);
      try {
        syncRestore?.apply();
      } catch (error) {
        try {
          deps.writeState(currentData);
        } catch (rollbackError) {
          throw new Error(`Restore failed and local database rollback also failed; safety backup is '${safetySnapshot.fileName}'. ${rollbackError instanceof Error ? rollbackError.message : ""}`);
        }
        throw error;
      }
      return res.json({
        message: `Store database restored successfully. Previous data was saved as '${safetySnapshot.fileName}'.`,
        safetyBackup: safetySnapshot,
        syncQueues: syncRestore?.summary ?? null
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
