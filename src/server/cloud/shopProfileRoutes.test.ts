import test from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { createShopProfileRouter } from "./shopProfileRoutes.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";

const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";
const userId = "30000000-0000-4000-8000-000000000001";
const idempotencyKey = "shop-profile-test-0001";

const savedProfile = {
  legal_name: "Pradipayan Stores",
  display_name: "Pradipayan",
  gstin: "",
  address: "Pune",
  state: "Maharashtra",
  city: null,
  pincode: null,
  phone: "",
  email: "",
  signature_text: ""
};

class ShopProfileClient implements CloudPgClient {
  readonly calls: string[] = [];
  released = false;

  constructor(
    private readonly role: string,
    private readonly failOnAudit = false,
    private readonly existingIdempotency?: {
      request_hash: string;
      response_status: number | null;
      response_body: Record<string, unknown> | null;
    }
  ) {}

  async query<Row = unknown>(sql: string, values: readonly unknown[] = []): Promise<CloudQueryResult<Row>> {
    this.calls.push(sql);
    if (sql.startsWith("INSERT INTO public.audit_logs") && this.failOnAudit) {
      throw new Error("simulated shop profile audit persistence failure");
    }

    let rows: unknown[] = [];
    if (sql.includes("has_active_tenant_membership")) rows = [{ allowed: true }];
    else if (sql.includes("has_active_shop_membership")) rows = [{ allowed: true }];
    else if (sql.includes("FROM public.shop_memberships")) rows = [{ role: this.role, permissions: {} }];
    else if (sql.startsWith("INSERT INTO public.idempotency_keys")) {
      rows = this.existingIdempotency ? [] : [{ id: "50000000-0000-4000-8000-000000000001" }];
    } else if (sql.includes("SELECT request_hash, response_status, response_body")) {
      rows = this.existingIdempotency ? [this.existingIdempotency] : [];
    } else if (sql.startsWith("SELECT legal_name, display_name, gstin, address, state, city, pincode")) {
      rows = [];
    } else if (sql.startsWith("INSERT INTO public.business_profiles")) {
      rows = [savedProfile];
    }
    return { rows: rows as Row[], rowCount: rows.length };
  }

  release() { this.released = true; }
}

class ShopProfilePool implements CloudPgPool {
  readonly client: ShopProfileClient;
  constructor(
    role: string,
    failOnAudit = false,
    existingIdempotency?: ShopProfileClient["existingIdempotency"]
  ) {
    this.client = new ShopProfileClient(role, failOnAudit, existingIdempotency);
  }
  async connect() { return this.client; }
}

async function patchProfile(
  role: string,
  options: {
    failOnAudit?: boolean;
    existingIdempotency?: ShopProfileClient["existingIdempotency"];
    tenant?: string;
  } = {}
) {
  const pool = new ShopProfilePool(role, options.failOnAudit, options.existingIdempotency);
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => {
    res.locals.cloudUserId = userId;
    next();
  };
  app.use(createShopProfileRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(
      `http://127.0.0.1:${address.port}/tenants/${options.tenant ?? tenantId}/shops/${shopId}/profile`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
        body: JSON.stringify({ legalName: "Pradipayan Stores", displayName: "Pradipayan" })
      }
    );
    return { status: response.status, body: await response.json(), pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("shop profile update denies a viewer before idempotency or profile writes", async () => {
  const result = await patchProfile("viewer");
  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.idempotency_keys")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.business_profiles")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), false);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.released, true);
});

test("manager profile update commits profile, audit event and idempotency response together", async () => {
  const result = await patchProfile("shop_owner");
  assert.equal(result.status, 200);
  assert.equal((result.body as { profile: { legalName: string } }).profile.legalName, savedProfile.legal_name);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.business_profiles")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.idempotency_keys")), true);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
  assert.equal(result.pool.client.released, true);
});

test("shop profile update rolls back when audit persistence fails", async () => {
  const result = await patchProfile("shop_owner", { failOnAudit: true });
  assert.equal(result.status, 500);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.business_profiles")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), true);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.calls.includes("COMMIT"), false);
  assert.equal(result.pool.client.released, true);
});

test("shop profile update rejects reuse of an idempotency key for a different request", async () => {
  const result = await patchProfile("shop_owner", {
    existingIdempotency: {
      request_hash: "different-request-hash",
      response_status: 200,
      response_body: { profile: { legalName: "Old Profile" } }
    }
  });
  assert.equal(result.status, 409);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.business_profiles")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), false);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
  assert.equal(result.pool.client.released, true);
});

test("shop profile update rejects malformed tenant IDs before opening a transaction", async () => {
  const result = await patchProfile("shop_owner", { tenant: "not-a-uuid" });
  assert.equal(result.status, 400);
  assert.equal(result.pool.client.calls.length, 0);
  assert.equal(result.pool.client.released, false);
});
