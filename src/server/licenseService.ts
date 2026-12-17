/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";

export type LicensePlanTier = "local" | "remote" | "remote_enterprise";
export type LicenseStatus = "active" | "grace" | "suspended" | "cancelled";

export interface SignedLicensePayload {
  v: 1;
  jti: string;
  clientId: string;
  tenantId: string;
  shopId: string;
  licenseKey: string;
  planTier: LicensePlanTier;
  status: LicenseStatus;
  businessType: string;
  operationMode: "retail" | "wholesale" | "both";
  maxShops: number;
  maxDevices: number;
  issuedAt: string;
  expiresAt: string | null;
}

const TOKEN_PREFIX = "BOH1.";
const EPHEMERAL_FALLBACK_SECRET = randomBytes(32);

function getSigningSecret(): string | Buffer {
  const configured = process.env.BOH_LICENSE_SIGNING_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

export function hasConfiguredLicenseSigningSecret(): boolean {
  const configured = process.env.BOH_LICENSE_SIGNING_SECRET?.trim();
  return Boolean(configured && configured.length >= 16);
}

export function signActivationToken(
  input: Omit<SignedLicensePayload, "v" | "jti" | "issuedAt"> & { issuedAt?: string; jti?: string }
): string {
  const payload: SignedLicensePayload = {
    v: 1,
    jti: input.jti || randomUUID(),
    clientId: input.clientId.trim(),
    tenantId: input.tenantId.trim(),
    shopId: input.shopId.trim(),
    licenseKey: input.licenseKey.trim(),
    planTier: input.planTier,
    status: input.status,
    businessType: input.businessType.trim() || "general",
    operationMode: input.operationMode || "both",
    maxShops: Math.max(1, Math.min(100, Number(input.maxShops) || 1)),
    maxDevices: Math.max(1, Math.min(500, Number(input.maxDevices) || 3)),
    issuedAt: input.issuedAt || new Date().toISOString(),
    expiresAt: input.expiresAt ?? null
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getSigningSecret()).update(encoded).digest("base64url");
  return `${TOKEN_PREFIX}${encoded}.${sig}`;
}

export function verifyActivationToken(
  rawToken: string
): { valid: true; payload: SignedLicensePayload } | { valid: false; error: string } {
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  if (!token.startsWith(TOKEN_PREFIX)) {
    return { valid: false, error: "Invalid activation key format. Key must start with BOH1." };
  }
  const rest = token.slice(TOKEN_PREFIX.length);
  const dotIdx = rest.indexOf(".");
  if (dotIdx <= 0) {
    return { valid: false, error: "Malformed activation key structure." };
  }
  const encodedPayload = rest.slice(0, dotIdx);
  const providedSig = rest.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) {
    return { valid: false, error: "Malformed activation key signature." };
  }

  const expectedSig = createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");

  const left = Buffer.from(providedSig, "utf8");
  const right = Buffer.from(expectedSig, "utf8");
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return { valid: false, error: "Activation key signature verification failed." };
  }

  let parsed: Partial<SignedLicensePayload>;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as Partial<SignedLicensePayload>;
  } catch {
    return { valid: false, error: "Activation key payload could not be decoded." };
  }

  if (
    parsed.v !== 1 ||
    typeof parsed.clientId !== "string" ||
    typeof parsed.tenantId !== "string" ||
    typeof parsed.shopId !== "string" ||
    typeof parsed.licenseKey !== "string" ||
    (parsed.planTier !== "local" && parsed.planTier !== "remote" && parsed.planTier !== "remote_enterprise") ||
    (parsed.status !== "active" && parsed.status !== "grace" && parsed.status !== "suspended" && parsed.status !== "cancelled")
  ) {
    return { valid: false, error: "Activation key contains invalid license claims." };
  }

  if (parsed.expiresAt) {
    const expMs = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expMs) || expMs < Date.now()) {
      return { valid: false, error: "Activation key has expired. Request a renewal key from your provider." };
    }
  }

  return {
    valid: true,
    payload: {
      v: 1,
      jti: typeof parsed.jti === "string" ? parsed.jti : "",
      clientId: parsed.clientId,
      tenantId: parsed.tenantId,
      shopId: parsed.shopId,
      licenseKey: parsed.licenseKey,
      planTier: parsed.planTier,
      status: parsed.status,
      businessType: typeof parsed.businessType === "string" ? parsed.businessType : "general",
      operationMode:
        parsed.operationMode === "retail" || parsed.operationMode === "wholesale" || parsed.operationMode === "both"
          ? parsed.operationMode
          : "both",
      maxShops: Math.max(1, Number(parsed.maxShops) || 1),
      maxDevices: Math.max(1, Number(parsed.maxDevices) || 3),
      issuedAt: typeof parsed.issuedAt === "string" ? parsed.issuedAt : new Date().toISOString(),
      expiresAt: parsed.expiresAt ?? null
    }
  };
}

export function computeEntitlementSeal(data: {
  clientId: string;
  tenantId: string;
  shopId: string;
  planTier: string;
  subscriptionStatus: string;
  licensedBusinessType?: string | null;
  maxShops?: number;
  maxDevices?: number;
}): string {
  const canonical = JSON.stringify({
    clientId: data.clientId,
    tenantId: data.tenantId,
    shopId: data.shopId,
    planTier: data.planTier,
    subscriptionStatus: data.subscriptionStatus,
    licensedBusinessType: data.licensedBusinessType || null,
    maxShops: data.maxShops || 1,
    maxDevices: data.maxDevices || 3
  });
  return createHmac("sha256", getSigningSecret()).update(canonical).digest("hex");
}

export function verifyEntitlementSeal(
  data: {
    clientId: string;
    tenantId: string;
    shopId: string;
    planTier: string;
    subscriptionStatus: string;
    licensedBusinessType?: string | null;
    maxShops?: number;
    maxDevices?: number;
  },
  providedSeal?: string | null
): boolean {
  if (!providedSeal || typeof providedSeal !== "string") return false;
  const expected = computeEntitlementSeal(data);
  const left = Buffer.from(providedSeal, "utf8");
  const right = Buffer.from(expected, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

const DEV_SESSION_PREFIX = "dev_1.";

export function signDeveloperSessionToken(actor: string, ttlMs = 12 * 60 * 60 * 1000): string {
  const payload = {
    v: 1,
    actor: actor.trim() || "developer",
    exp: Date.now() + ttlMs,
    jti: randomUUID()
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getSigningSecret()).update(`devsess:${encoded}`).digest("base64url");
  return `${DEV_SESSION_PREFIX}${encoded}.${sig}`;
}

export function verifyDeveloperSessionToken(rawToken: string): { actor: string; expiresAt: number } | null {
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  if (!token.startsWith(DEV_SESSION_PREFIX)) return null;
  const rest = token.slice(DEV_SESSION_PREFIX.length);
  const dotIdx = rest.indexOf(".");
  if (dotIdx <= 0) return null;
  const encoded = rest.slice(0, dotIdx);
  const providedSig = rest.slice(dotIdx + 1);
  if (!encoded || !providedSig) return null;

  const expectedSig = createHmac("sha256", getSigningSecret()).update(`devsess:${encoded}`).digest("base64url");
  const left = Buffer.from(providedSig, "utf8");
  const right = Buffer.from(expectedSig, "utf8");
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as {
      v?: unknown;
      actor?: unknown;
      exp?: unknown;
    };
    if (
      parsed.v !== 1 ||
      typeof parsed.actor !== "string" ||
      !parsed.actor.trim() ||
      typeof parsed.exp !== "number" ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return { actor: parsed.actor.trim(), expiresAt: parsed.exp };
  } catch {
    return null;
  }
}

