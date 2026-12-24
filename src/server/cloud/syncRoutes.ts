import { Router } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import {
  withAuthorizedShopTransaction,
  withAuthorizedRemoteSyncTransaction,
  type CloudPgPool
} from "./tenantTransaction.ts";
import {
  CLIENT_ID_PATTERN,
  DEVICE_ID_PATTERN,
  IDEMPOTENCY_PATTERN,
  UUID_PATTERN,
  executeBootstrapInTransaction,
  getSyncStatusInTransaction,
  getLatestShopSnapshotInTransaction,
  pullSyncDeltaInTransaction,
  pushSyncBatchInTransaction,
  registerDeviceInTransaction,
  type SyncOperation,
  type SyncOutboxMutationInput
} from "./syncService.ts";
import { isValidSyncClientTimestamp, validateBootstrapSnapshot, validateSyncPushBody } from "./syncPayloadValidation.ts";

const VALID_PLATFORMS = new Set(["desktop", "web", "mobile", "server"]);
const VALID_OPERATIONS = new Set<SyncOperation>(["upsert", "post", "void", "adjust", "bootstrap"]);

export function createSyncRouter(pool: CloudPgPool) {
  const router = Router();
  router.use(createCloudSessionMiddleware(pool));

  // Entitlement & sync readiness discovery (accessible even before remote upgrade so client knows plan state)
  router.get("/tenants/:tenantId/shops/:shopId/sync/status", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }
      const userId = String(res.locals.cloudUserId);
      const status = await withAuthorizedShopTransaction(
        pool,
        { userId, tenantId, shopId },
        "shop.profile.read",
        client => getSyncStatusInTransaction(client, tenantId, shopId)
      );
      res.setHeader("Cache-Control", "no-store");
      res.json(status);
    } catch (error) {
      next(error);
    }
  });

  // Register terminal device for active remote subscribers only
  router.post("/tenants/:tenantId/shops/:shopId/sync/devices/register", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        res.status(400).json({ error: "Device registration payload is required." });
        return;
      }
      const clientId = typeof body.clientId === "string" ? body.clientId.trim() : "";
      const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
      const deviceName = typeof body.deviceName === "string" ? body.deviceName.trim() : "";
      const platformRaw = body.platform === undefined ? "desktop" : typeof body.platform === "string" ? body.platform.trim() : "";
      const appVersion = typeof body.appVersion === "string" ? body.appVersion.trim() : "";
      if (body.appVersion !== undefined && body.appVersion !== null &&
          (typeof body.appVersion !== "string" || appVersion.length > 40)) {
        res.status(400).json({ error: "appVersion must be 40 characters or fewer." });
        return;
      }

      if (!CLIENT_ID_PATTERN.test(clientId)) {
        res.status(400).json({ error: "A valid clientId is required." });
        return;
      }
      if (!DEVICE_ID_PATTERN.test(deviceId) || !deviceName || deviceName.length > 100) {
        res.status(400).json({ error: "A valid deviceId and deviceName are required." });
        return;
      }
      if (!VALID_PLATFORMS.has(platformRaw)) {
        res.status(400).json({ error: "Unsupported device platform." });
        return;
      }

      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedRemoteSyncTransaction(
        pool,
        { userId, tenantId, shopId },
        "sync.push",
        client =>
          registerDeviceInTransaction(client, tenantId, shopId, {
            clientId,
            deviceId,
            deviceName,
            platform: platformRaw as "desktop" | "web" | "mobile" | "server",
            appVersion
          })
      );
      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  });

  // One-time whole-database bootstrap sync when a tenant upgrades to Remote Cloud Plan
  router.post("/tenants/:tenantId/shops/:shopId/sync/bootstrap", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      const idempotencyKey = req.get("idempotency-key");
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }
      if (!idempotencyKey || !IDEMPOTENCY_PATTERN.test(idempotencyKey)) {
        res.status(400).json({ error: "A valid Idempotency-Key header is required." });
        return;
      }

      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        res.status(400).json({ error: "Bootstrap payload object is required." });
        return;
      }

      const clientId = typeof body.clientId === "string" ? body.clientId.trim() : "";
      const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
      if (!CLIENT_ID_PATTERN.test(clientId) || !DEVICE_ID_PATTERN.test(deviceId)) {
        res.status(400).json({ error: "Valid clientId and deviceId are required." });
        return;
      }
      if (!body.snapshot || typeof body.snapshot !== "object" || Array.isArray(body.snapshot)) {
        res.status(400).json({ error: "A snapshot object containing store data is required." });
        return;
      }
      const snapshotValidation = validateBootstrapSnapshot(body.snapshot);
      if (snapshotValidation) {
        res.status(400).json({ error: `Bootstrap snapshot ${snapshotValidation}.`, code: "INVALID_SNAPSHOT_SHAPE" });
        return;
      }

      const platformRaw = body.platform === undefined ? "desktop" : typeof body.platform === "string" ? body.platform.trim() : "";
      if (!VALID_PLATFORMS.has(platformRaw)) {
        res.status(400).json({ error: "Unsupported device platform." });
        return;
      }

      if (body.expectedCounts !== undefined && body.expectedCounts !== null &&
          (typeof body.expectedCounts !== "object" || Array.isArray(body.expectedCounts))) {
        res.status(400).json({ error: "expectedCounts must be an object of non-negative integer counts." });
        return;
      }
      const expectedCounts = body.expectedCounts as Record<string, number> | undefined;
      if (body.sourceChecksum !== undefined && body.sourceChecksum !== null &&
          (typeof body.sourceChecksum !== "string" || !/^[a-f0-9]{64}$/i.test(body.sourceChecksum.trim()))) {
        res.status(400).json({ error: "sourceChecksum must be a 64-character SHA-256 hex digest.", code: "INVALID_CHECKSUM" });
        return;
      }
      if (body.deviceName !== undefined &&
          (typeof body.deviceName !== "string" || !body.deviceName.trim() || body.deviceName.trim().length > 100)) {
        res.status(400).json({ error: "deviceName must contain 1 to 100 characters." });
        return;
      }
      if (body.appVersion !== undefined && body.appVersion !== null &&
          (typeof body.appVersion !== "string" || body.appVersion.trim().length > 40)) {
        res.status(400).json({ error: "appVersion must be 40 characters or fewer." });
        return;
      }

      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedRemoteSyncTransaction(
        pool,
        { userId, tenantId, shopId },
        "sync.bootstrap",
        client =>
          executeBootstrapInTransaction(
            client,
            { userId, tenantId, shopId, idempotencyKey },
            {
              clientId,
              deviceId,
              deviceName: typeof body.deviceName === "string" ? body.deviceName.trim().slice(0, 100) : "Primary Terminal",
              platform: platformRaw as "desktop" | "web" | "mobile" | "server",
              appVersion: typeof body.appVersion === "string" ? body.appVersion.trim().slice(0, 40) : "",
              sourceChecksum: typeof body.sourceChecksum === "string" ? body.sourceChecksum.trim() : undefined,
              expectedCounts,
              snapshot: body.snapshot as Record<string, unknown>
            }
          )
      );

      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  });

  // Idempotent outbox mutation batch push
  router.post("/tenants/:tenantId/shops/:shopId/sync/push", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }

      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        res.status(400).json({ error: "Sync push payload object is required." });
        return;
      }
      const bodyValidation = validateSyncPushBody(body);
      if (bodyValidation) {
        res.status(400).json({ error: `Sync push payload ${bodyValidation}.`, code: "INVALID_SYNC_PAYLOAD" });
        return;
      }

      const clientId = typeof body.clientId === "string" ? body.clientId.trim() : "";
      const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
      if (!CLIENT_ID_PATTERN.test(clientId) || !DEVICE_ID_PATTERN.test(deviceId)) {
        res.status(400).json({ error: "Valid clientId and deviceId are required." });
        return;
      }

      if (!Array.isArray(body.mutations) || body.mutations.length === 0 || body.mutations.length > 200) {
        res.status(400).json({ error: "Between 1 and 200 outbox mutations are required per batch." });
        return;
      }

      const mutations: SyncOutboxMutationInput[] = [];
      for (let i = 0; i < body.mutations.length; i++) {
        const raw = body.mutations[i];
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
          res.status(400).json({ error: `Mutation at index ${i} is invalid.` });
          return;
        }
        const m = raw as Record<string, unknown>;
        const mutationId = typeof m.mutationId === "string" ? m.mutationId.trim() : "";
        const entityType = typeof m.entityType === "string" ? m.entityType.trim() : "";
        const entityId = typeof m.entityId === "string" ? m.entityId.trim() : "";
        const operation = typeof m.operation === "string" ? m.operation.trim() : "";

        if (!IDEMPOTENCY_PATTERN.test(mutationId)) {
          res.status(400).json({ error: `Mutation at index ${i} has an invalid mutationId.` });
          return;
        }
        if (!/^[a-z][a-z0-9_.-]{0,79}$/.test(entityType) ||
            !entityId || entityId.length > 120 || /[\\u0000-\\u001f\\u007f]/.test(entityId)) {
          res.status(400).json({ error: `Mutation at index ${i} needs valid entityType and entityId.` });
          return;
        }
        if (!VALID_OPERATIONS.has(operation as SyncOperation)) {
          res.status(400).json({ error: `Mutation at index ${i} has an unsupported operation.` });
          return;
        }
        if (!m.payload || typeof m.payload !== "object" || Array.isArray(m.payload)) {
          res.status(400).json({ error: `Mutation at index ${i} requires an object payload.` });
          return;
        }
        let baseVersion: number | null = null;
        if (m.baseVersion !== undefined && m.baseVersion !== null) {
          if (typeof m.baseVersion !== "number" || !Number.isSafeInteger(m.baseVersion) || m.baseVersion < 0) {
            res.status(400).json({ error: `Mutation at index ${i} has an invalid baseVersion.` });
            return;
          }
          baseVersion = m.baseVersion;
        }
        if (m.clientTimestamp !== undefined && m.clientTimestamp !== null &&
            (typeof m.clientTimestamp !== "string" || !isValidSyncClientTimestamp(m.clientTimestamp))) {
          res.status(400).json({ error: `Mutation at index ${i} has an invalid clientTimestamp.` });
          return;
        }
        mutations.push({
          mutationId,
          entityType,
          entityId,
          operation: operation as SyncOperation,
          baseVersion,
          payload: m.payload as Record<string, unknown>,
          clientTimestamp: typeof m.clientTimestamp === "string" ? m.clientTimestamp : null
        });
      }

      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedRemoteSyncTransaction(
        pool,
        { userId, tenantId, shopId },
        "sync.push",
        client => pushSyncBatchInTransaction(client, { userId, tenantId, shopId }, { clientId, deviceId, mutations })
      );

      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  });

  // Retrieve the immutable bootstrap snapshot for a registered secondary device.
  router.get("/tenants/:tenantId/shops/:shopId/sync/snapshot", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }
      const deviceId = typeof req.query.deviceId === "string" ? req.query.deviceId.trim() : "";
      if (!DEVICE_ID_PATTERN.test(deviceId)) {
        res.status(400).json({ error: "A valid registered deviceId query parameter is required." });
        return;
      }
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedRemoteSyncTransaction(
        pool, { userId, tenantId, shopId }, "sync.read",
        client => getLatestShopSnapshotInTransaction(client, { tenantId, shopId }, deviceId)
      );
      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  });

  // Incremental delta pull by monotonic sync_seq
  router.get("/tenants/:tenantId/shops/:shopId/sync/pull", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }

      const afterSeqText = req.query.afterSeq === undefined ? "0" : req.query.afterSeq;
      const limitText = req.query.limit === undefined ? "200" : req.query.limit;
      if (typeof afterSeqText !== "string" || !/^\d+$/.test(afterSeqText)) {
        res.status(400).json({ error: "afterSeq must be a non-negative integer." });
        return;
      }
      if (typeof limitText !== "string" || !/^\d+$/.test(limitText)) {
        res.status(400).json({ error: "limit must be an integer between 1 and 500." });
        return;
      }
      const afterSeqRaw = Number(afterSeqText);
      const limitRaw = Number(limitText);
      if (!Number.isSafeInteger(afterSeqRaw) || afterSeqRaw < 0) {
        res.status(400).json({ error: "afterSeq must be a non-negative integer." });
        return;
      }
      if (!Number.isSafeInteger(limitRaw) || limitRaw < 1 || limitRaw > 500) {
        res.status(400).json({ error: "limit must be an integer between 1 and 500." });
        return;
      }

      const deviceId = typeof req.query.deviceId === "string" ? req.query.deviceId.trim() : "";
      if (!DEVICE_ID_PATTERN.test(deviceId)) {
        res.status(400).json({ error: "A valid registered deviceId query parameter is required." });
        return;
      }
      const excludeSelf = req.query.excludeSelf === "1" || req.query.excludeSelf === "true";

      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedRemoteSyncTransaction(
        pool,
        { userId, tenantId, shopId },
        "sync.read",
        client =>
          pullSyncDeltaInTransaction(
            client,
            { tenantId, shopId },
            { afterSeq: afterSeqRaw, limit: limitRaw, deviceId, excludeSelf }
          )
      );

      res.setHeader("Cache-Control", "no-store");
      res.status(result.status).json(result.body);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
