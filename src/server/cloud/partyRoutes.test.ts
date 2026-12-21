import test from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { createPartyRouter } from "./partyRoutes.ts";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";

const tenantId = "10000000-0000-4000-8000-000000000001";
const shopId = "20000000-0000-4000-8000-000000000001";
const userId = "30000000-0000-4000-8000-000000000001";
const partyId = "40000000-0000-4000-8000-000000000001";
const idempotencyKey = "party-test-key-000001";

const partyRow = {
  id: partyId, name: "Acme Stores", party_type: "customer", phone: "9876543210",
  email: "", address: "Pune", state: "Maharashtra", gstin: "",
  credit_limit: null, credit_days: null, is_active: true
};

class PartyRouteClient implements CloudPgClient {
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

  async query<Row = unknown>(sql: string): Promise<CloudQueryResult<Row>> {
    this.calls.push(sql);
    if (sql.startsWith("INSERT INTO public.audit_logs") && this.failOnAudit) {
      throw new Error("simulated party audit persistence failure");
    }
    let rows: unknown[] = [];
    if (sql.includes("has_active_tenant_membership")) rows = [{ allowed: true }];
    else if (sql.includes("has_active_shop_membership")) rows = [{ allowed: true }];
    else if (sql.includes("FROM public.shop_memberships")) rows = [{ role: this.role, permissions: {} }];
    else if (sql.startsWith("INSERT INTO public.idempotency_keys")) {
      rows = this.existingIdempotency ? [] : [{ id: "50000000-0000-4000-8000-000000000001" }];
    } else if (sql.includes("SELECT request_hash, response_status, response_body")) {
      rows = this.existingIdempotency ? [this.existingIdempotency] : [];
    } else if (sql.startsWith("SELECT id, name FROM public.parties")) rows = [{ id: partyId, name: "Acme Stores" }];
    else if (sql.startsWith("SELECT COALESCE(SUM(points_delta), 0)::text AS balance")) rows = [{ balance: "125" }];
    else if (sql.startsWith("SELECT id,entry_date,entry_type,points_delta::text")) rows = [{ id: "50000000-0000-4000-8000-000000000002", entry_date: "2026-12-20", entry_type: "earned", points_delta: "25", points_balance_after: "125", source_reference: "INV-100", description: "Points earned on sale" }];
    else if (sql.startsWith("INSERT INTO public.parties")) rows = [partyRow];
    return { rows: rows as Row[], rowCount: rows.length };
  }

  release() { this.released = true; }
}

class PartyRoutePool implements CloudPgPool {
  readonly client: PartyRouteClient;
  constructor(role: string, failOnAudit = false, existingIdempotency?: PartyRouteClient["existingIdempotency"]) {
    this.client = new PartyRouteClient(role, failOnAudit, existingIdempotency);
  }
  async connect() { return this.client; }
}

async function postParty(
  role: string,
  options: { failOnAudit?: boolean; existingIdempotency?: PartyRouteClient["existingIdempotency"] } = {}
) {
  const pool = new PartyRoutePool(role, options.failOnAudit, options.existingIdempotency);
  const app = express();
  app.use(express.json());
  const testSession: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
  app.use(createPartyRouter(pool, testSession));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error instanceof Error && error.name === "CloudAuthorizationError" ? 403 : 500)
      .json({ error: error instanceof Error ? error.message : "unexpected error" });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/parties`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
      body: JSON.stringify({ name: "Acme Stores", partyType: "customer", phone: "9876543210", address: "Pune", state: "Maharashtra" })
    });
    return { status: response.status, body: await response.json(), pool };
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
}

test("party creation denies a viewer before any party or audit write", async () => {
  const result = await postParty("viewer");
  assert.equal(result.status, 403);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.parties")), false);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), false);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.released, true);
});

test("party creation commits the party, audit event and idempotency response together", async () => {
  const result = await postParty("manager");
  assert.equal(result.status, 201);
  assert.equal((result.body as { party: { id: string } }).party.id, partyId);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.parties")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("UPDATE public.idempotency_keys")), true);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
  assert.equal(result.pool.client.released, true);
});

test("party creation rolls back when audit persistence fails", async () => {
  const result = await postParty("manager", { failOnAudit: true });
  assert.equal(result.status, 500);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.parties")), true);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.audit_logs")), true);
  assert.equal(result.pool.client.calls.at(-1), "ROLLBACK");
  assert.equal(result.pool.client.calls.includes("COMMIT"), false);
  assert.equal(result.pool.client.released, true);
});

test("party creation rejects reuse of an idempotency key for a different request", async () => {
  const result = await postParty("manager", {
    existingIdempotency: { request_hash: "different-request-hash", response_status: 201, response_body: { party: { id: partyId } } }
  });
  assert.equal(result.status, 409);
  assert.equal(result.pool.client.calls.some(sql => sql.startsWith("INSERT INTO public.parties")), false);
  assert.equal(result.pool.client.calls.at(-1), "COMMIT");
  assert.equal(result.pool.client.released, true);
});


test("loyalty history is scoped to the selected shop and returns the stored balance with recent ledger entries", async () => {
  const pool = new PartyRoutePool("manager");
  const app = express();
  const testSession: RequestHandler = (_req, res, next) => { res.locals.cloudUserId = userId; next(); };
  app.use(createPartyRouter(pool, testSession));
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/parties/${partyId}/loyalty`);
    const body = await response.json() as { balance: string; entries: Array<{ points_delta: string; source_reference: string }> };
    assert.equal(response.status, 200);
    assert.equal(body.balance, "125");
    assert.equal(body.entries.length, 1);
    assert.equal(body.entries[0]?.points_delta, "25");
    assert.equal(body.entries[0]?.source_reference, "INV-100");
    assert.ok(pool.client.calls.some(sql => sql.includes("FROM public.loyalty_ledger_entries") && sql.includes("tenant_id=$1 AND shop_id=$2 AND party_id=$3")));
    assert.equal(pool.client.calls.at(-1), "COMMIT");
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
