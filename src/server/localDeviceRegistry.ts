import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import type { LocalMetadataAdapter } from "./localSessionStore.js";

export interface LocalDeviceRecord {
  deviceId: string;
  username: string;
  label: string;
  createdAt: number;
  lastSeenAt: number;
  revokedAt: number | null;
}

interface PairingRecord {
  createdBy: string;
  label: string;
  createdAt: number;
  expiresAt: number;
  usedAt: number | null;
  deviceId: string | null;
}

interface RegistryState {
  pairings: Record<string, PairingRecord>;
  devices: Record<string, LocalDeviceRecord>;
}

const DEFAULT_PAIRING_TTL_MS = 10 * 60 * 1000;
const CODE_PATTERN = /^BOH-[A-F0-9]{12}$/;
const EMPTY_STATE: RegistryState = { pairings: {}, devices: {} };

function digest(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function validDevice(value: unknown): value is LocalDeviceRecord {
  if (!isObject(value)) return false;
  return typeof value.deviceId === "string" &&
    typeof value.username === "string" &&
    typeof value.label === "string" &&
    Number.isSafeInteger(value.createdAt) &&
    Number.isSafeInteger(value.lastSeenAt) &&
    (value.revokedAt === null || Number.isSafeInteger(value.revokedAt));
}

/**
 * Local one-time pairing registry. Only SHA-256 digests of pairing codes are
 * persisted. A code expires quickly and can bind exactly one device identity.
 */
export class LocalDeviceRegistry {
  private state: RegistryState | null = null;

  constructor(
    private readonly filePath: string,
    private readonly now: () => number = Date.now,
    private readonly pairingTtlMs = DEFAULT_PAIRING_TTL_MS,
    private readonly metadata?: LocalMetadataAdapter
  ) {}

  private load(): RegistryState {
    if (this.state) return this.state;
    try {
      const stored = this.metadata?.readMetadata("local-devices");
      const legacyExists = fs.existsSync(this.filePath);
      if (stored === null || stored === undefined) {
        if (!legacyExists) {
          this.state = { pairings: {}, devices: {} };
          return this.state;
        }
      }
      const parsed: unknown = stored !== null && stored !== undefined
        ? stored
        : JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      if (!isObject(parsed) || !isObject(parsed.pairings) || !isObject(parsed.devices)) {
        throw new Error("Invalid local device registry.");
      }
      const devices: Record<string, LocalDeviceRecord> = {};
      for (const [id, value] of Object.entries(parsed.devices)) {
        if (validDevice(value) && value.deviceId === id) devices[id] = value;
      }
      const pairings: Record<string, PairingRecord> = {};
      for (const [key, value] of Object.entries(parsed.pairings)) {
        if (!/^[a-f0-9]{64}$/i.test(key) || !isObject(value)) continue;
        if (typeof value.createdBy !== "string" ||
            typeof value.label !== "string" ||
            !Number.isSafeInteger(value.createdAt) ||
            !Number.isSafeInteger(value.expiresAt) ||
            !(value.usedAt === null || Number.isSafeInteger(value.usedAt)) ||
            !(value.deviceId === null || typeof value.deviceId === "string")) continue;
        pairings[key] = value as unknown as PairingRecord;
      }
      this.state = { pairings, devices };
      if (this.metadata && (stored === null || stored === undefined) && legacyExists) this.persist();
      return this.state;
    } catch {
      // Do not silently reset a corrupt registry: that could re-open revoked devices.
      throw new Error("Local device registry is corrupt; device access is blocked until it is repaired.");
    }
  }

  private persist(): void {
    if (this.metadata) {
      this.metadata.writeMetadata("local-devices", this.state || EMPTY_STATE);
      return;
    }
    const directory = path.dirname(this.filePath);
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    const temporaryPath = `${this.filePath}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
    try {
      fs.writeFileSync(temporaryPath, JSON.stringify(this.state || EMPTY_STATE), {
        encoding: "utf8",
        mode: 0o600
      });
      fs.renameSync(temporaryPath, this.filePath);
    } finally {
      if (fs.existsSync(temporaryPath)) fs.rmSync(temporaryPath, { force: true });
    }
  }

  issuePairingCode(createdBy: string, label: string): { code: string; expiresAt: number } {
    const owner = createdBy.trim().toLowerCase();
    const deviceLabel = label.trim();
    if (!owner) throw new Error("An authorized owner username is required.");
    if (deviceLabel.length < 2 || deviceLabel.length > 80) {
      throw new Error("Device label must contain between 2 and 80 characters.");
    }
    const code = `BOH-${randomBytes(6).toString("hex").toUpperCase()}`;
    const createdAt = this.now();
    const expiresAt = createdAt + this.pairingTtlMs;
    const state = this.load();
    state.pairings[digest(code)] = {
      createdBy: owner,
      label: deviceLabel,
      createdAt,
      expiresAt,
      usedAt: null,
      deviceId: null
    };
    this.persist();
    return { code, expiresAt };
  }

  consumePairingCode(code: string, username: string): LocalDeviceRecord | null {
    const normalizedCode = typeof code === "string" ? code.trim().toUpperCase() : "";
    const normalizedUser = typeof username === "string" ? username.trim().toLowerCase() : "";
    if (!CODE_PATTERN.test(normalizedCode) || !normalizedUser) return null;
    const state = this.load();
    const pairing = state.pairings[digest(normalizedCode)];
    const now = this.now();
    if (!pairing || pairing.usedAt !== null || pairing.expiresAt <= now || pairing.createdAt > now + 60_000) {
      return null;
    }

    const deviceId = `device_${randomBytes(16).toString("hex")}`;
    const device: LocalDeviceRecord = {
      deviceId,
      username: normalizedUser,
      label: pairing.label,
      createdAt: now,
      lastSeenAt: now,
      revokedAt: null
    };
    pairing.usedAt = now;
    pairing.deviceId = deviceId;
    state.devices[deviceId] = device;
    this.persist();
    return { ...device };
  }

  listDevices(): LocalDeviceRecord[] {
    return Object.values(this.load().devices)
      .map((device) => ({ ...device }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  revokeDevice(deviceId: string): boolean {
    const state = this.load();
    const device = state.devices[deviceId];
    if (!device || device.revokedAt !== null) return false;
    device.revokedAt = this.now();
    this.persist();
    return true;
  }

  isDeviceActive(deviceId: string): boolean {
    const device = this.load().devices[deviceId];
    return Boolean(device && device.revokedAt === null);
  }

  invalidateCache(): void {
    this.state = null;
  }
}
