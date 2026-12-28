import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import express from "express";
import { Pool } from "pg";
import test from "node:test";
import { hashCloudPassword } from "./passwordService.ts";
import { createCloudAuthRouter } from "./authRoutes.ts";
import { PostgresCloudRateLimitGate } from "./postgresRateLimit.ts";
import { createTenantContextRouter } from "./tenantContextRoutes.ts";
import { createShopProfileRouter } from "./shopProfileRoutes.ts";
import { createPartyRouter } from "./partyRoutes.ts";
import { createCatalogStockRouter } from "./catalogStockRoutes.ts";
import { createLiquorRouter } from "./liquorRoutes.ts";
import { createInvoiceRouter } from "./invoiceRoutes.ts";
import { createFinanceRouter } from "./financeRoutes.ts";
import { createRestaurantRouter } from "./restaurantRoutes.ts";
import { createServiceCentreRouter } from "./serviceCentreRoutes.ts";
import { createStaffRouter } from "./staffRoutes.ts";
import { assertCloudRuntimeDatabaseRole } from "./cloudServer.ts";
import { withAuthorizedShopTransaction, CloudAuthorizationError } from "./tenantTransaction.ts";
import type {
  CloudPgClient,
  CloudPgPool,
  CloudQueryResult
} from "./tenantTransaction.ts";

const adminUrl = process.env.TEST_DATABASE_ADMIN_URL;
const runtimeUrl = process.env.TEST_DATABASE_RUNTIME_URL;
const integrationEnabled = Boolean(adminUrl && runtimeUrl);
const origin = "https://billing-on-hand.integration.test";
const email = "cloud-auth-integration@example.test";
const username = "cloud.auth.integration";
const password = "Cloud-integration-password-2026";
const staffUsername = "cloud.staff.integration";
const staffPassword = "Cloud-staff-integration-password-2026";

function adaptPool(pool: Pool): CloudPgPool {
  return {
    async connect(): Promise<CloudPgClient> {
      const client = await pool.connect();
      return {
        async query<Row = unknown>(
          sql: string,
          values?: readonly unknown[]
        ): Promise<CloudQueryResult<Row>> {
          const result = await client.query(sql, values ? [...values] : undefined);
          return {
            rows: result.rows as Row[],
            rowCount: result.rowCount
          };
        },
        release: () => client.release()
      };
    }
  };
}

function cookieValue(header: string | null, name: string): string {
  const match = new RegExp(`(?:^|[,;]\\s*)${name}=([^;,]+)`).exec(header ?? "");
  if (!match?.[1]) throw new Error(`Missing ${name} cookie.`);
  return match[1];
}

test("real PostgreSQL cloud auth supports login, shared rate limiting and logout", {
  skip: !integrationEnabled,
  timeout: 120_000
}, async () => {
  const adminPool = new Pool({ connectionString: adminUrl, ssl: false, connectionTimeoutMillis: 10_000, query_timeout: 15_000, statement_timeout: 10_000 });
  const runtimePgPool = new Pool({ connectionString: runtimeUrl, ssl: false, max: 5, connectionTimeoutMillis: 10_000, query_timeout: 15_000, statement_timeout: 10_000 });
  const cloudPool = adaptPool(runtimePgPool);
  let server: Server | undefined;

  try {
    await assertCloudRuntimeDatabaseRole(runtimePgPool);
    await adminPool.query(
      "DELETE FROM public.audit_logs WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    await assert.rejects(
      assertCloudRuntimeDatabaseRole(adminPool),
      /dedicated least-privilege/
    );

    await adminPool.query(
      "DELETE FROM public.idempotency_keys WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    await adminPool.query("UPDATE public.restaurant_tables SET active_order_id=NULL WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.restaurant_order_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.restaurant_orders WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.service_warranty_claims WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.service_job_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.service_jobs WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.stock_movements WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.stock_balances WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.item_barcodes WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.misc_transactions WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.party_ledger_entries WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.payment_allocations WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.payments WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.service_warranty_claims WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.service_jobs WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.invoice_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.loyalty_ledger_entries WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.invoices WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2)) AND document_type IN ('sale_return','purchase_return')", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.invoices WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.restaurant_tables WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_daily_closing_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_daily_closings WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_counter_sale_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_counter_sales WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_rate_card_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_rate_cards WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_purchase_charges WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_purchase_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_purchase_receipts WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.item_batches WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_item_profiles WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.items WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.godowns WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query(
      "DELETE FROM public.parties WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    await adminPool.query(
      "DELETE FROM public.business_profiles WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    await adminPool.query("DELETE FROM public.app_sessions WHERE user_id = (SELECT id FROM public.app_users WHERE username = $1)", [staffUsername]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.shop_memberships WHERE user_id = (SELECT id FROM public.app_users WHERE username = $1)", [staffUsername]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.tenant_memberships WHERE user_id = (SELECT id FROM public.app_users WHERE username = $1)", [staffUsername]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.app_users WHERE username = $1", [staffUsername]).catch(() => undefined);
    await adminPool.query(
      "DELETE FROM public.shop_memberships WHERE user_id = " +
      "(SELECT id FROM public.app_users WHERE email = $1)",
      [email]
    );
    await adminPool.query(
      "DELETE FROM public.tenant_memberships WHERE user_id = " +
      "(SELECT id FROM public.app_users WHERE email = $1)",
      [email]
    );
    await adminPool.query(
      "DELETE FROM public.shop_memberships WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    );
    await adminPool.query(
      "DELETE FROM public.tenant_memberships WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    );
    await adminPool.query(
      "DELETE FROM public.shops WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    await adminPool.query(
      "DELETE FROM public.tenants WHERE slug IN ($1, $2)",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    await adminPool.query(
      "DELETE FROM public.app_sessions WHERE user_id = " +
      "(SELECT id FROM public.app_users WHERE email = $1)",
      [email]
    );
    await adminPool.query(
      "DELETE FROM public.app_password_reset_tokens WHERE user_id = " +
      "(SELECT id FROM public.app_users WHERE email = $1)",
      [email]
    );
    await adminPool.query("DELETE FROM public.app_users WHERE email = $1", [email]);

    const passwordHash = await hashCloudPassword(password);
    const userInsert = await adminPool.query<{ id: string }>(
      "INSERT INTO public.app_users(email, username, password_hash, display_name, status) " +
        "VALUES ($1, $2, $3, $4, 'active') RETURNING id",
      [email, username, passwordHash, "Cloud Integration Test"]
    );
    const userId = userInsert.rows[0]?.id;
    assert.ok(userId);

    const tenantInsert = await adminPool.query<{ id: string }>(
      "INSERT INTO public.tenants(name, slug, client_id, status) VALUES ($1, $2, $3, 'active') RETURNING id",
      ["Cloud Auth Tenant", "cloud-auth-tenant-integration", "CL-AUTH-INT-001"]
    );
    const tenantId = tenantInsert.rows[0]?.id;
    assert.ok(tenantId);
    const foreignTenantInsert = await adminPool.query<{ id: string }>(
      "INSERT INTO public.tenants(name, slug, client_id, status) VALUES ($1, $2, $3, 'active') RETURNING id",
      ["Foreign Tenant", "foreign-tenant-integration", "CL-AUTH-INT-002"]
    );
    const foreignTenantId = foreignTenantInsert.rows[0]?.id;
    assert.ok(foreignTenantId);
    const shopInsert = await adminPool.query<{ id: string }>(
      "INSERT INTO public.shops(tenant_id, name, code, business_type, status) " +
        "VALUES ($1, $2, $3, $4, 'active') RETURNING id",
      [tenantId, "Integration Shop", "AUTH-INT", "general"]
    );
    const shopId = shopInsert.rows[0]?.id;
    assert.ok(shopId);
    await adminPool.query(
      "INSERT INTO public.tenant_memberships(tenant_id, user_id, role, status) " +
        "VALUES ($1, $2, 'owner', 'active')",
      [tenantId, userId]
    );
    await adminPool.query(
      "INSERT INTO public.shop_memberships(tenant_id, shop_id, user_id, role, status) " +
        "VALUES ($1, $2, $3, 'cashier', 'active')",
      [tenantId, shopId, userId]
    );
    await adminPool.query(
      "INSERT INTO public.business_profiles(" +
        "tenant_id, shop_id, legal_name, display_name, gstin, address, state, phone, email, signature_text" +
      ") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
      [tenantId, shopId, "Cloud Legal Name", "Cloud Shop", "27AAAAA1111A1Z1",
       "Akot", "Maharashtra", "+919730632481", "shop@example.test", "For Cloud Shop"]
    );
    await adminPool.query(
      "INSERT INTO public.parties(tenant_id, shop_id, name, party_type, phone) " +
        "VALUES ($1, $2, $3, 'customer', $4)",
      [tenantId, shopId, "Seed Customer", "9876543210"]
    );
    const restaurantShopInsert = await adminPool.query<{ id: string }>(
      "INSERT INTO public.shops(tenant_id,name,code,business_type,status) VALUES($1,$2,$3,'restaurant','active') RETURNING id",
      [tenantId, "Restaurant Integration Shop", "REST-INT"]
    );
    const restaurantShopId = restaurantShopInsert.rows[0]?.id;
    assert.ok(restaurantShopId);
    await adminPool.query("INSERT INTO public.shop_memberships(tenant_id,shop_id,user_id,role,status) VALUES($1,$2,$3,'shop_owner','active')", [tenantId, restaurantShopId, userId]);
    const staffTargetShopInsert = await adminPool.query<{ id: string }>(
      "INSERT INTO public.shops(tenant_id,name,code,business_type,status) VALUES($1,$2,$3,'general','active') RETURNING id",
      [tenantId, "Staff Target Integration Shop", "STAFF-TARGET"]
    );
    const staffTargetShopId = staffTargetShopInsert.rows[0]?.id;
    assert.ok(staffTargetShopId);
    await adminPool.query("INSERT INTO public.shop_memberships(tenant_id,shop_id,user_id,role,status) VALUES($1,$2,$3,'shop_owner','active')", [tenantId, staffTargetShopId, userId]);
    await adminPool.query("INSERT INTO public.business_profiles(tenant_id,shop_id,legal_name,display_name,gstin,state) VALUES($1,$2,'Restaurant Legal','Restaurant Test','27AAAAA1111A1Z1','Maharashtra')", [tenantId, restaurantShopId]);
    await adminPool.query("INSERT INTO public.business_profiles(tenant_id,shop_id,legal_name,display_name,state) VALUES($1,$2,'Staff Target Legal','Staff Target Test','Maharashtra')", [tenantId, staffTargetShopId]);
    const restaurantGodown = await adminPool.query<{ id: string }>("INSERT INTO public.godowns(tenant_id,shop_id,name,is_default) VALUES($1,$2,'Restaurant Main',true) RETURNING id", [tenantId, restaurantShopId]);
    const restaurantGodownId = restaurantGodown.rows[0]?.id;
    assert.ok(restaurantGodownId);
    const restaurantItem = await adminPool.query<{ id: string }>("INSERT INTO public.items(tenant_id,shop_id,name,base_unit,purchase_price,sale_price,gst_rate,track_stock,is_available) VALUES($1,$2,'Paneer Tikka','plate',100,180,5,true,true) RETURNING id", [tenantId, restaurantShopId]);
    const restaurantItemId = restaurantItem.rows[0]?.id;
    assert.ok(restaurantItemId);
    await adminPool.query("INSERT INTO public.stock_balances(tenant_id,shop_id,item_id,godown_id,batch_id,quantity) VALUES($1,$2,$3,$4,NULL,10)", [tenantId, restaurantShopId, restaurantItemId, restaurantGodownId]);
    const restaurantTable = await adminPool.query<{ id: string }>("INSERT INTO public.restaurant_tables(tenant_id,shop_id,table_number,section,capacity) VALUES($1,$2,'T1','Indoor',4) RETURNING id", [tenantId, restaurantShopId]);
    const restaurantTableId = restaurantTable.rows[0]?.id;
    assert.ok(restaurantTableId);

    const app = express();
    app.set("trust proxy", 1);
    app.use(express.json());
    app.use("/api/auth", createCloudAuthRouter({
      pool: cloudPool,
      allowedOrigins: [origin],
      rateLimiter: new PostgresCloudRateLimitGate(cloudPool)
    }));
    app.use("/api/context", createTenantContextRouter(cloudPool));
    app.use("/api/v2", createShopProfileRouter(cloudPool));
    app.use("/api/v2", createPartyRouter(cloudPool));
    app.use("/api/v2", createCatalogStockRouter(cloudPool));
    app.use("/api/v2", createLiquorRouter(cloudPool));
    app.use("/api/v2", createInvoiceRouter(cloudPool));
  app.use("/api/v2", createFinanceRouter(cloudPool));
    app.use("/api/v2", createRestaurantRouter(cloudPool));
    app.use("/api/v2", createServiceCentreRouter(cloudPool));
    app.use("/api/v2", createStaffRouter(cloudPool));
    app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (res.headersSent) {
        next(error);
        return;
      }
      if (error instanceof CloudAuthorizationError) {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      res.status(500).json({ error: "Cloud API request failed." });
    });

    server = createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Integration test server did not bind.");
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const commonHeaders = {
      origin,
      "sec-fetch-site": "same-origin",
      "x-forwarded-proto": "https",
      "x-forwarded-for": "192.0.2.77"
    };

    const csrfResponse = await fetch(`${baseUrl}/api/auth/csrf`, {
      headers: commonHeaders
    });
    assert.equal(csrfResponse.status, 200);
    const csrfBody = await csrfResponse.json() as { csrfToken: string };
    const csrfCookie = cookieValue(
      csrfResponse.headers.get("set-cookie"),
      "__Host-boh_csrf"
    );
    assert.equal(csrfCookie, csrfBody.csrfToken);

    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        ...commonHeaders,
        cookie: `__Host-boh_csrf=${csrfCookie}`,
        "x-csrf-token": csrfBody.csrfToken,
        "content-type": "application/json"
      },
      body: JSON.stringify({ email, password: "incorrect-password" })
    });
    assert.equal(badLogin.status, 401);
    assert.deepEqual(await badLogin.json(), {
      error: "Invalid username/email or password."
    });

    const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        ...commonHeaders,
        cookie: `__Host-boh_csrf=${csrfCookie}`,
        "x-csrf-token": csrfBody.csrfToken,
        "content-type": "application/json"
      },
      body: JSON.stringify({ username: ` ${username.toUpperCase()} `, password })
    });
    assert.equal(loginResponse.status, 200);
    const loginBody = await loginResponse.json() as {
      authenticated: boolean;
      csrfToken: string;
    };
    assert.equal(loginBody.authenticated, true);

    const setCookie = loginResponse.headers.get("set-cookie");
    const sessionToken = cookieValue(setCookie, "__Host-boh_session");
    const rotatedCsrf = cookieValue(setCookie, "__Host-boh_csrf");
    assert.equal(rotatedCsrf, loginBody.csrfToken);
    assert.match(sessionToken, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(JSON.stringify(loginBody).includes(sessionToken), false);

    const restaurantApiBase = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + restaurantShopId + "/restaurant";
    const restaurantHeaders = {
      ...commonHeaders,
      cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
      "x-csrf-token": rotatedCsrf,
      "content-type": "application/json"
    };
    // Exercise the real owner -> create staff -> username login -> shop discovery flow.
    const staffCreateResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + restaurantShopId + "/staff",
      { method: "POST", headers: restaurantHeaders, body: JSON.stringify({
        username: staffUsername,
        displayName: "Cloud Staff Integration",
        password: staffPassword,
        role: "cashier"
      }) }
    );
    assert.equal(staffCreateResponse.status, 201);
    const createdStaff = await staffCreateResponse.json() as { staff: { user_id: string; username: string; role: string } };
    assert.equal(createdStaff.staff.username, staffUsername);
    assert.equal(createdStaff.staff.role, "cashier");
    assert.ok(createdStaff.staff.user_id);

    const staffCsrfResponse = await fetch(baseUrl + "/api/auth/csrf", { headers: commonHeaders });
    assert.equal(staffCsrfResponse.status, 200);
    const staffCsrfBody = await staffCsrfResponse.json() as { csrfToken: string };
    const staffCsrfCookie = cookieValue(staffCsrfResponse.headers.get("set-cookie"), "__Host-boh_csrf");
    const staffLoginResponse = await fetch(baseUrl + "/api/auth/login", {
      method: "POST",
      headers: {
        ...commonHeaders,
        cookie: "__Host-boh_csrf=" + staffCsrfCookie,
        "x-csrf-token": staffCsrfBody.csrfToken,
        "content-type": "application/json"
      },
      body: JSON.stringify({ username: staffUsername, password: staffPassword })
    });
    assert.equal(staffLoginResponse.status, 200);
    const staffLoginBody = await staffLoginResponse.json() as { authenticated: boolean; csrfToken: string };
    assert.equal(staffLoginBody.authenticated, true);
    const staffSessionCookie = staffLoginResponse.headers.get("set-cookie");
    const staffSessionToken = cookieValue(staffSessionCookie, "__Host-boh_session");
    const staffRotatedCsrf = cookieValue(staffSessionCookie, "__Host-boh_csrf");
    assert.equal(staffRotatedCsrf, staffLoginBody.csrfToken);

    const staffTenantsResponse = await fetch(baseUrl + "/api/context/tenants", {
      headers: { cookie: "__Host-boh_session=" + staffSessionToken }
    });
    assert.equal(staffTenantsResponse.status, 200);
    const staffTenants = await staffTenantsResponse.json() as { tenants: Array<{ tenant_id: string }> };
    assert.equal(staffTenants.tenants.length, 1);
    assert.equal(staffTenants.tenants[0]?.tenant_id, tenantId);

    const staffShopsResponse = await fetch(baseUrl + "/api/context/tenants/" + tenantId + "/shops", {
      headers: { cookie: "__Host-boh_session=" + staffSessionToken }
    });
    assert.equal(staffShopsResponse.status, 200);
    const staffShops = await staffShopsResponse.json() as { shops: Array<{ shop_id: string; shop_role: string }> };
    assert.equal(staffShops.shops.length, 1);
    assert.equal(staffShops.shops[0]?.shop_id, restaurantShopId);
    assert.equal(staffShops.shops[0]?.shop_role, "cashier");

    // The owner can attach this same employee to another shop in the same tenant,
    // choose a different shop role, and preserve the employee's existing login.
    const generalShopStaffBase = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + staffTargetShopId + "/staff";
    const assignableStaffResponse = await fetch(generalShopStaffBase + "/assignable", {
      headers: restaurantHeaders
    });
    assert.equal(assignableStaffResponse.status, 200);
    const assignableStaff = await assignableStaffResponse.json() as {
      staff: Array<{ user_id: string; username: string; assigned_shop_count: number }>;
    };
    assert.equal(assignableStaff.staff.length, 1);
    assert.equal(assignableStaff.staff[0]?.user_id, createdStaff.staff.user_id);
    assert.equal(assignableStaff.staff[0]?.assigned_shop_count, 1);

    const assignedStaffResponse = await fetch(
      generalShopStaffBase + "/" + createdStaff.staff.user_id + "/assign",
      {
        method: "POST",
        headers: restaurantHeaders,
        body: JSON.stringify({ role: "viewer" })
      }
    );
    assert.equal(assignedStaffResponse.status, 201);
    const assignedStaff = await assignedStaffResponse.json() as { staff: { user_id: string; role: string } };
    assert.equal(assignedStaff.staff.user_id, createdStaff.staff.user_id);
    assert.equal(assignedStaff.staff.role, "viewer");

    const refreshedStaffShopsResponse = await fetch(baseUrl + "/api/context/tenants/" + tenantId + "/shops", {
      headers: { cookie: "__Host-boh_session=" + staffSessionToken }
    });
    assert.equal(refreshedStaffShopsResponse.status, 200);
    const refreshedStaffShops = await refreshedStaffShopsResponse.json() as {
      shops: Array<{ shop_id: string; shop_role: string }>;
    };
    assert.equal(refreshedStaffShops.shops.length, 2);
    assert.ok(refreshedStaffShops.shops.some(shop => shop.shop_id === restaurantShopId && shop.shop_role === "cashier"));
    assert.ok(refreshedStaffShops.shops.some(shop => shop.shop_id === staffTargetShopId && shop.shop_role === "viewer"));

    const assignedShopProfileResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + staffTargetShopId + "/profile",
      { headers: { cookie: "__Host-boh_session=" + staffSessionToken } }
    );
    assert.equal(assignedShopProfileResponse.status, 200);

    // Viewer membership must allow reads but must not allow shop profile writes or staff administration.
    const viewerProfileWrite = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + staffTargetShopId + "/profile",
      {
        method: "PATCH",
        headers: {
          ...commonHeaders,
          cookie: "__Host-boh_session=" + staffSessionToken + "; __Host-boh_csrf=" + staffRotatedCsrf,
          "x-csrf-token": staffRotatedCsrf,
          "content-type": "application/json",
          "idempotency-key": "viewer-profile-write-0001"
        },
        body: JSON.stringify({ displayName: "Unauthorized Viewer Change" })
      }
    );
    assert.equal(viewerProfileWrite.status, 403);

    const viewerStaffAdmin = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + staffTargetShopId + "/staff/assignable",
      { headers: { cookie: "__Host-boh_session=" + staffSessionToken } }
    );
    assert.equal(viewerStaffAdmin.status, 403);

    const restaurantTables = await fetch(restaurantApiBase + "/tables", { headers: restaurantHeaders });
    assert.equal(restaurantTables.status, 200);
    const restaurantTableList = await restaurantTables.json() as { items: Array<{ id: string; status: string }> };
    assert.equal(restaurantTableList.items[0]?.id, restaurantTableId);
    assert.equal(restaurantTableList.items[0]?.status, "available");

    const restaurantDraft = {
      orderId: null,
      expectedVersion: 0,
      orderNumber: "REST-ORDER-001",
      orderType: "dine_in",
      customerName: "Integration Guest",
      notes: "No onion",
      lines: [{
        itemId: restaurantItemId,
        itemName: "Paneer Tikka",
        quantity: "2",
        unit: "plate",
        unitPrice: "180.00",
        portionLabel: "Full",
        modifiers: [],
        kitchenStation: "Tandoor",
        notes: "No onion"
      }]
    };
    const savedRestaurantOrder = await fetch(restaurantApiBase + "/tables/" + restaurantTableId + "/order", {
      method: "PUT", headers: restaurantHeaders, body: JSON.stringify(restaurantDraft)
    });
    assert.equal(savedRestaurantOrder.status, 200);
    const savedRestaurantBody = await savedRestaurantOrder.json() as { orderId: string; version: number };
    assert.ok(savedRestaurantBody.orderId);
    assert.equal(savedRestaurantBody.version, 1);

    const reopenedRestaurantOrder = await fetch(restaurantApiBase + "/orders/" + savedRestaurantBody.orderId, { headers: restaurantHeaders });
    assert.equal(reopenedRestaurantOrder.status, 200);
    const reopenedRestaurantBody = await reopenedRestaurantOrder.json() as { order: { customer_name_snapshot: string; version: number }; lines: Array<{ item_name_snapshot: string; quantity: string; line_status: string }> };
    assert.equal(reopenedRestaurantBody.order.customer_name_snapshot, "Integration Guest");
    assert.equal(reopenedRestaurantBody.lines[0]?.item_name_snapshot, "Paneer Tikka");
    assert.equal(Number(reopenedRestaurantBody.lines[0]?.quantity), 2);

    const staleRestaurantSave = await fetch(restaurantApiBase + "/tables/" + restaurantTableId + "/order", {
      method: "PUT", headers: restaurantHeaders, body: JSON.stringify({ ...restaurantDraft, orderId: savedRestaurantBody.orderId })
    });
    assert.equal(staleRestaurantSave.status, 409);

    const restaurantKot = await fetch(restaurantApiBase + "/orders/" + savedRestaurantBody.orderId + "/kot", {
      method: "POST", headers: restaurantHeaders, body: "{}"
    });
    assert.equal(restaurantKot.status, 200);
    const restaurantKotBody = await restaurantKot.json() as { sent: number };
    assert.equal(restaurantKotBody.sent, 1);
    const restaurantKotDuplicate = await fetch(restaurantApiBase + "/orders/" + savedRestaurantBody.orderId + "/kot", {
      method: "POST", headers: restaurantHeaders, body: "{}"
    });
    assert.equal(restaurantKotDuplicate.status, 409);
    const restaurantKotLineId = (restaurantKotBody as unknown as { lines: Array<{ id: string }> }).lines[0]?.id;
    assert.ok(restaurantKotLineId);
    const kitchenPrepared = await fetch(restaurantApiBase + "/orders/" + savedRestaurantBody.orderId + "/lines/" + restaurantKotLineId + "/kitchen-status", {
      method: "PATCH", headers: restaurantHeaders, body: JSON.stringify({ status: "prepared" })
    });
    assert.equal(kitchenPrepared.status, 200);
    assert.equal((await kitchenPrepared.json() as { line: { line_status: string } }).line.line_status, "prepared");
    const kitchenServed = await fetch(restaurantApiBase + "/orders/" + savedRestaurantBody.orderId + "/lines/" + restaurantKotLineId + "/kitchen-status", {
      method: "PATCH", headers: restaurantHeaders, body: JSON.stringify({ status: "served" })
    });
    assert.equal(kitchenServed.status, 200);
    assert.equal((await kitchenServed.json() as { line: { line_status: string } }).line.line_status, "served");
    const invalidKitchenTransition = await fetch(restaurantApiBase + "/orders/" + savedRestaurantBody.orderId + "/lines/" + restaurantKotLineId + "/kitchen-status", {
      method: "PATCH", headers: restaurantHeaders, body: JSON.stringify({ status: "prepared" })
    });
    assert.equal(invalidKitchenTransition.status, 409);

    const restaurantCheckout = await fetch(restaurantApiBase + "/orders/" + savedRestaurantBody.orderId + "/checkout", {
      method: "POST", headers: restaurantHeaders,
      body: JSON.stringify({ invoiceNumber: "REST-INV-001", invoiceDate: "2026-12-05" })
    });
    assert.equal(restaurantCheckout.status, 201);
    const restaurantCheckoutBody = await restaurantCheckout.json() as { invoiceId: string; total: string };
    assert.ok(restaurantCheckoutBody.invoiceId);
    assert.equal(restaurantCheckoutBody.total, "378.00");
    const restaurantStock = await adminPool.query<{ quantity: string }>("SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL", [tenantId, restaurantShopId, restaurantItemId, restaurantGodownId]);
    assert.equal(Number(restaurantStock.rows[0]?.quantity), 8);
    const duplicateRestaurantCheckout = await fetch(restaurantApiBase + "/orders/" + savedRestaurantBody.orderId + "/checkout", {
      method: "POST", headers: restaurantHeaders,
      body: JSON.stringify({ invoiceNumber: "REST-INV-001", invoiceDate: "2026-12-05" })
    });
    assert.equal(duplicateRestaurantCheckout.status, 200);
    assert.equal((await duplicateRestaurantCheckout.json() as { alreadyCheckedOut: boolean }).alreadyCheckedOut, true);

    const nonWineLiquorList = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/products",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(nonWineLiquorList.status, 404);
    const nonWineReturnSources = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/return-sources?returnType=sale_return",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(nonWineReturnSources.status, 404);


    const sessions = await adminPool.query<{
      token_hash: Buffer;
      revoked_at: Date | null;
    }>(
      "SELECT token_hash, revoked_at FROM public.app_sessions " +
        "WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1",
      [userId]
    );
    assert.equal(sessions.rows.length, 1);
    assert.deepEqual(
      sessions.rows[0].token_hash,
      createHash("sha256").update(sessionToken).digest()
    );
    assert.equal(sessions.rows[0].revoked_at, null);

    const tenantListResponse = await fetch(baseUrl + "/api/context/tenants", {
      headers: { cookie: "__Host-boh_session=" + sessionToken }
    });
    assert.equal(tenantListResponse.status, 200);
    const tenantList = await tenantListResponse.json() as {
      tenants: Array<{ tenant_id: string; tenant_name: string }>;
    };
    assert.equal(tenantList.tenants.length, 1);
    assert.equal(tenantList.tenants[0]?.tenant_id, tenantId);

    const shopListResponse = await fetch(
      baseUrl + "/api/context/tenants/" + tenantId + "/shops",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(shopListResponse.status, 200);
    const shopList = await shopListResponse.json() as {
      shops: Array<{ shop_id: string; shop_name: string }>;
    };
    assert.equal(shopList.shops.length, 3);
    assert.ok(shopList.shops.some(shop => shop.shop_id === shopId));
    assert.ok(shopList.shops.some(shop => shop.shop_id === restaurantShopId));
    assert.ok(shopList.shops.some(shop => shop.shop_id === staffTargetShopId));

    const foreignTenantResponse = await fetch(
      baseUrl + "/api/context/tenants/" + foreignTenantId + "/shops",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(foreignTenantResponse.status, 403);

    const unauthenticatedContextResponse = await fetch(baseUrl + "/api/context/tenants");
    assert.equal(unauthenticatedContextResponse.status, 401);

    const profileResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/profile",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(profileResponse.status, 200);
    const profileBody = await profileResponse.json() as {
      profile: { legalName: string; displayName: string; gstin: string; address: string };
    };
    assert.equal(profileBody.profile.legalName, "Cloud Legal Name");
    assert.equal(profileBody.profile.displayName, "Cloud Shop");
    assert.equal(profileBody.profile.gstin, "27AAAAA1111A1Z1");
    assert.equal(profileBody.profile.address, "Akot");
    assert.equal(JSON.stringify(profileBody).includes("bankDetails"), false);

    const partiesResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/parties?q=Seed",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(partiesResponse.status, 200);
    const partiesBody = await partiesResponse.json() as {
      items: Array<{ name: string; partyType: string }>;
      total: number;
    };
    assert.equal(partiesBody.total, 1);
    assert.equal(partiesBody.items[0]?.name, "Seed Customer");
    assert.equal(partiesBody.items[0]?.partyType, "customer");

    const cashierPartyCreate = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/parties",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf,
          "content-type": "application/json",
          "Idempotency-Key": "party-create-cashier-001"
        },
        body: JSON.stringify({ name: "Cashier Blocked", partyType: "customer" })
      }
    );
    assert.equal(cashierPartyCreate.status, 403);

    const missingCsrfPatch = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/profile",
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken,
          "content-type": "application/json",
          "Idempotency-Key": "profile-patch-no-csrf-001"
        },
        body: JSON.stringify({ displayName: "CSRF Must Block" })
      }
    );
    assert.equal(missingCsrfPatch.status, 403);

    const deniedProfilePatch = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/profile",
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf,
          "content-type": "application/json",
          "Idempotency-Key": "profile-patch-cashier-001"
        },
        body: JSON.stringify({ displayName: "Cashier Must Not Edit" })
      }
    );
    assert.equal(deniedProfilePatch.status, 403);

    const cashierItemCreate = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf,
          "content-type": "application/json",
          "Idempotency-Key": "item-create-cashier-001"
        },
        body: JSON.stringify({ name: "Cashier Blocked Item", baseUnit: "pcs" })
      }
    );
    assert.equal(cashierItemCreate.status, 403);

    const cashierItemUpdate = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/00000000-0000-4000-8000-000000000001",
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "item-update-cashier-001"
        },
        body: JSON.stringify({ name: "Cashier Must Not Edit" })
      }
    );
    assert.equal(cashierItemUpdate.status, 403);

    await adminPool.query(
      "UPDATE public.shop_memberships SET role = 'shop_owner' " +
      "WHERE tenant_id = $1 AND shop_id = $2 AND user_id = $3",
      [tenantId, shopId, userId]
    );

    // Exercise the complete cloud Service Centre path on the existing integration shop.
    await adminPool.query("UPDATE public.shops SET business_type='service_center' WHERE tenant_id=$1 AND id=$2",[tenantId,shopId]);
    const serviceParty = await adminPool.query<{id:string}>("SELECT id FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND name='Seed Customer'",[tenantId,shopId]);
    const servicePartyId = serviceParty.rows[0]?.id; assert.ok(servicePartyId);
    const serviceGodown = await adminPool.query<{id:string}>("INSERT INTO public.godowns(tenant_id,shop_id,name,is_default) VALUES($1,$2,'Service Main',true) RETURNING id",[tenantId,shopId]);
    const serviceGodownId = serviceGodown.rows[0]?.id; assert.ok(serviceGodownId);
    const servicePart = await adminPool.query<{id:string}>("INSERT INTO public.items(tenant_id,shop_id,name,base_unit,purchase_price,sale_price,gst_rate,track_stock,is_available) VALUES($1,$2,'Replacement Display','pcs',80,100,5,true,true) RETURNING id",[tenantId,shopId]);
    const servicePartId = servicePart.rows[0]?.id; assert.ok(servicePartId);
    const serviceLabour = await adminPool.query<{id:string}>("INSERT INTO public.items(tenant_id,shop_id,name,base_unit,purchase_price,sale_price,gst_rate,track_stock,is_available) VALUES($1,$2,'Repair Labour','job',0,500,18,false,true) RETURNING id",[tenantId,shopId]);
    const serviceLabourId = serviceLabour.rows[0]?.id; assert.ok(serviceLabourId);
    await adminPool.query("INSERT INTO public.stock_balances(tenant_id,shop_id,item_id,godown_id,batch_id,quantity) VALUES($1,$2,$3,$4,NULL,10)",[tenantId,shopId,servicePartId,serviceGodownId]);
    const serviceApi = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/service";
    const serviceFetch=(url:string,init:RequestInit={})=>fetch(url,{...init,signal:AbortSignal.timeout(15000)});
    const serviceHeaders = {...commonHeaders,cookie:"__Host-boh_session="+sessionToken+"; __Host-boh_csrf="+rotatedCsrf,"x-csrf-token":rotatedCsrf,"content-type":"application/json"};
    console.log("SERVICE_INTEGRATION: posting job card");
    const serviceJobResponse = await serviceFetch(serviceApi+"/jobs",{method:"POST",headers:{...serviceHeaders,"Idempotency-Key":"service-job-create-001"},body:JSON.stringify({
      jobNumber:"SC-INT-001",customerPartyId:servicePartyId,customerName:"Seed Customer",customerPhone:"9876543210",
      serviceCategory:"Electronics Repair",assetType:"Mobile Phone",assetBrand:"Test Brand",assetModel:"Test Model",assetIdentifier:"IMEI-INT-001",
      complaint:"Display is damaged",diagnosis:"Cracked display",workPerformed:"Replace display assembly",technicianName:"Technician One",expectedAt:"",estimateAmount:"700",advanceAmount:"0",warrantyDays:30,warrantyTerms:"30 day service warranty",internalNotes:"",
      lines:[{lineType:"part",itemId:servicePartId,description:"Replacement Display",quantity:"2",unit:"pcs",unitPrice:"100"},{lineType:"labour",itemId:serviceLabourId,description:"Repair Labour",quantity:"1",unit:"job",unitPrice:"500"}]
    })});
    console.log("SERVICE_INTEGRATION: job response",serviceJobResponse.status,await serviceJobResponse.clone().text());
    assert.equal(serviceJobResponse.status,201);
    const serviceJobBody=await serviceJobResponse.json() as {job:{id:string;estimate_amount:string}};
    assert.equal(Number(serviceJobBody.job.estimate_amount),700);
    const serviceJobId=serviceJobBody.job.id;
    const jobDetails=await serviceFetch(serviceApi+"/jobs/"+serviceJobId,{method:"PATCH",headers:serviceHeaders,body:JSON.stringify({diagnosis:"Confirmed display assembly fault",workPerformed:"Replaced display and tested touch response",technicianName:"Technician Two",expectedAt:"2026-12-06",estimateAmount:"700",warrantyDays:45,warrantyTerms:"45 day repair warranty",internalNotes:"Customer approved estimate"})});
    assert.equal(jobDetails.status,200,await jobDetails.clone().text());
    const jobDetailsBody=await jobDetails.json() as {job:{diagnosis:string;work_performed:string;technician_name:string;warranty_days:number}};
    assert.equal(jobDetailsBody.job.diagnosis,"Confirmed display assembly fault");
    assert.equal(jobDetailsBody.job.work_performed,"Replaced display and tested touch response");
    assert.equal(jobDetailsBody.job.technician_name,"Technician Two");
    assert.equal(Number(jobDetailsBody.job.warranty_days),45);
    console.log("SERVICE_INTEGRATION: job created and details updated",serviceJobId);
    for(const status of ["inspection","approved","in_progress","ready"]){
      const transition=await serviceFetch(serviceApi+"/jobs/"+serviceJobId+"/status",{method:"PATCH",headers:serviceHeaders,body:JSON.stringify({status})});
      assert.equal(transition.status,200);
    }
    console.log("SERVICE_INTEGRATION: job moved to ready");
    const serviceInvoiceResponse=await serviceFetch(baseUrl+"/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/invoices",{method:"POST",headers:{...serviceHeaders,"Idempotency-Key":"service-invoice-create-001"},body:JSON.stringify({
      documentType:"sale",invoiceNumber:"SC-INV-INT-001",invoiceDate:"2026-12-05",partyId:servicePartyId,godownId:serviceGodownId,billingMode:"gst",notes:"Service Job Card SC-INT-001",
      lines:[{itemId:servicePartId,quantity:"2",unitPrice:"100",discountAmount:"0",gstRate:"5"},{itemId:serviceLabourId,quantity:"1",unitPrice:"500",discountAmount:"0",gstRate:"18"}],payments:[]
    })});
    console.log("SERVICE_INTEGRATION: invoice response",serviceInvoiceResponse.status,await serviceInvoiceResponse.clone().text());
    assert.equal(serviceInvoiceResponse.status,201);
    const serviceInvoiceBody=await serviceInvoiceResponse.json() as {invoice:{id:string;invoiceNumber:string;remainingAmount:string}};
    console.log("SERVICE_INTEGRATION: invoice created",serviceInvoiceBody.invoice.id);
    const linkInvoice=await serviceFetch(serviceApi+"/jobs/"+serviceJobId+"/invoice",{method:"POST",headers:serviceHeaders,body:JSON.stringify({invoiceId:serviceInvoiceBody.invoice.id})});
    console.log("SERVICE_INTEGRATION: invoice link response",linkInvoice.status,await linkInvoice.clone().text());
    assert.equal(linkInvoice.status,200);
    const servicePayment=await serviceFetch(baseUrl+"/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/invoices/"+serviceInvoiceBody.invoice.id+"/payments",{method:"POST",headers:{...serviceHeaders,"Idempotency-Key":"service-invoice-settlement-001"},body:JSON.stringify({paymentDate:"2026-12-05",amount:serviceInvoiceBody.invoice.remainingAmount,paymentMode:"upi",referenceNumber:"SC-UPI-INT-001",notes:"Final service job settlement"})});
    assert.equal(servicePayment.status,201,await servicePayment.clone().text());
    const servicePaymentBody=await servicePayment.json() as {payment:{remainingAmount:string;status:string}};
    assert.equal(servicePaymentBody.payment.remainingAmount,"0.00");
    assert.equal(servicePaymentBody.payment.status,"paid");
    const delivered=await serviceFetch(serviceApi+"/jobs/"+serviceJobId+"/status",{method:"PATCH",headers:serviceHeaders,body:JSON.stringify({status:"delivered"})});
    assert.equal(delivered.status,200);
    const serviceStock=await adminPool.query<{quantity:string}>("SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",[tenantId,shopId,servicePartId,serviceGodownId]);
    assert.equal(Number(serviceStock.rows[0]?.quantity),8);
    const warrantyApi=serviceApi+"/jobs/"+serviceJobId+"/warranty-claims";
    console.log("SERVICE_INTEGRATION: delivered and stock verified");
    const claimResponse=await serviceFetch(warrantyApi,{method:"POST",headers:{...serviceHeaders,"Idempotency-Key":"service-warranty-claim-001"},body:JSON.stringify({claimNumber:"WC-INT-001",issueDescription:"Display flickering after repair"})});
    console.log("SERVICE_INTEGRATION: warranty claim response",claimResponse.status,await claimResponse.clone().text());
    assert.equal(claimResponse.status,201);
    const claimBody=await claimResponse.json() as {claim:{id:string;status:string}};
    assert.equal(claimBody.claim.status,"received");
    for(const status of ["inspection","approved","in_progress","resolved"]){
      const update=await serviceFetch(serviceApi+"/warranty-claims/"+claimBody.claim.id,{method:"PATCH",headers:serviceHeaders,body:JSON.stringify({status,resolutionNotes:status==="resolved"?"Replaced display connector under warranty":""})});
      assert.equal(update.status,200);
    }
    const warrantyList=await serviceFetch(warrantyApi,{headers:serviceHeaders});
    assert.equal(warrantyList.status,200);
    assert.equal((await warrantyList.json() as {items:unknown[]}).items.length,1);

    await adminPool.query(
      "UPDATE public.shops SET business_type='wine_shop' WHERE tenant_id=$1 AND id=$2",
      [tenantId,shopId]
    );

    const liquorProductPayload = {
      name: "Integration Whisky 750ml", brand: "Integration Brand", volumeMl: 750,
      bottlesPerCase: 12, productCategory: "Whisky", packDescription: "12 bottle case",
      sku: "LIQ-INT-750", purchasePrice: "500.00", salePrice: "650.00", mrp: "700.00",
      wholesalePrice: "620.00"
    };
    const liquorProductUrl = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/products";
    const liquorProductResponse = await fetch(liquorProductUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-product-create-001"
      },
      body: JSON.stringify(liquorProductPayload)
    });
    assert.equal(liquorProductResponse.status, 201);
    const liquorProductBody = await liquorProductResponse.json() as { product: { id: string; brand: string; volumeMl: number; bottlesPerCase: number; baseUnit: string } };
    assert.equal(liquorProductBody.product.brand, "Integration Brand");
    assert.equal(liquorProductBody.product.volumeMl, 750);
    assert.equal(liquorProductBody.product.bottlesPerCase, 12);
    assert.equal(liquorProductBody.product.baseUnit, "BTL");
    const liquorProductReplay = await fetch(liquorProductUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-product-create-001"
      },
      body: JSON.stringify(liquorProductPayload)
    });
    assert.equal(liquorProductReplay.status, 201);
    assert.deepEqual(await liquorProductReplay.json(), liquorProductBody);
    const duplicateLiquorProduct = await fetch(liquorProductUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-product-duplicate-001"
      },
      body: JSON.stringify({ ...liquorProductPayload, sku: "LIQ-INT-750-DUP" })
    });
    assert.equal(duplicateLiquorProduct.status, 409);
    const liquorProductList = await fetch(liquorProductUrl, {
      headers: { cookie: "__Host-boh_session=" + sessionToken }
    });
    assert.equal(liquorProductList.status, 200);
    const liquorProductListBody = await liquorProductList.json() as { items: Array<{ id: string }> };
    assert.ok(liquorProductListBody.items.some(item => item.id === liquorProductBody.product.id));
    const liquorProductPatch = await fetch(liquorProductUrl + "/" + liquorProductBody.product.id, {
      method: "PATCH",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-product-patch-001"
      },
      body: JSON.stringify({ salePrice: "660.00" })
    });
    assert.equal(liquorProductPatch.status, 200);
    const liquorProductPatchedBody = await liquorProductPatch.json() as { product: { salePrice: string } };
    assert.equal(liquorProductPatchedBody.product.salePrice, "660.00");
    const liquorProductPatchReplay = await fetch(liquorProductUrl + "/" + liquorProductBody.product.id, {
      method: "PATCH",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-product-patch-001"
      },
      body: JSON.stringify({ salePrice: "660.00" })
    });
    assert.equal(liquorProductPatchReplay.status, 200);
    assert.deepEqual(await liquorProductPatchReplay.json(), liquorProductPatchedBody);
    const blockedWineGenericInvoice = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/invoices",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "wine-generic-invoice-block"
        },
        body: JSON.stringify({
          documentType: "sale", invoiceNumber: "WINE-GENERIC-BLOCK", invoiceDate: "2026-12-03",
          partyId: tenantId, godownId: shopId, billingMode: "gst",
          lines: [{ itemId: liquorProductBody.product.id, quantity: "1", unitPrice: "500", gstRate: "0" }]
        })
      }
    );
    assert.equal(blockedWineGenericInvoice.status, 404);



    await adminPool.query(
      "UPDATE public.shops SET business_type='general' WHERE tenant_id=$1 AND id=$2",
      [tenantId,shopId]
    );

    const itemPayload = {
      name: "Integration Rice", sku: "RICE-INT", hsn: "1006", category: "Grocery",
      brand: "Test Brand", baseUnit: "kg", purchasePrice: "30.00", salePrice: "40.00",
      gstRate: "5.000", minStockAlert: "2.000", barcode: "8900000000012",
      barcodeType: "manufacturer"
    };
    const itemCreateResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "item-create-owner-001"
        },
        body: JSON.stringify(itemPayload)
      }
    );
    assert.equal(itemCreateResponse.status, 201);
    const itemCreatedBody = await itemCreateResponse.json() as {
      item: { id: string; name: string; sku: string; baseUnit: string; salePrice: string };
      barcode: { id: string; barcode: string; barcode_type: string; label: string | null; is_primary: boolean } | null;
    };
    assert.equal(itemCreatedBody.item.name, "Integration Rice");
    assert.equal(itemCreatedBody.item.salePrice, "40.00");
    assert.equal(itemCreatedBody.barcode?.barcode, "8900000000012");

    const itemReplayResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "item-create-owner-001"
        },
        body: JSON.stringify(itemPayload)
      }
    );
    assert.equal(itemReplayResponse.status, 201);
    assert.deepEqual(await itemReplayResponse.json(), itemCreatedBody);

    const itemUpdatePayload = { name: "Integration Rice Premium", salePrice: "42.50", mrp: "49.00", category: null };
    const itemUpdateResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id,
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "item-update-owner-001"
        },
        body: JSON.stringify(itemUpdatePayload)
      }
    );
    assert.equal(itemUpdateResponse.status, 200);
    const itemUpdatedBody = await itemUpdateResponse.json() as {
      item: { id: string; name: string; salePrice: string; mrp: string | null; category: string | null; purchasePrice: string };
    };
    assert.equal(itemUpdatedBody.item.id, itemCreatedBody.item.id);
    assert.equal(itemUpdatedBody.item.name, "Integration Rice Premium");
    assert.equal(itemUpdatedBody.item.salePrice, "42.50");
    assert.equal(itemUpdatedBody.item.mrp, "49.00");
    assert.equal(itemUpdatedBody.item.category, null);
    assert.equal(itemUpdatedBody.item.purchasePrice, "30.00");

    const itemUpdateReplay = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id,
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "item-update-owner-001"
        },
        body: JSON.stringify(itemUpdatePayload)
      }
    );
    assert.equal(itemUpdateReplay.status, 200);
    assert.deepEqual(await itemUpdateReplay.json(), itemUpdatedBody);

    const itemUpdateConflict = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id,
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "item-update-owner-001"
        },
        body: JSON.stringify({ name: "Different Payload" })
      }
    );
    assert.equal(itemUpdateConflict.status, 409);

    const emptyItemUpdate = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id,
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "item-update-empty-001"
        },
        body: JSON.stringify({})
      }
    );
    assert.equal(emptyItemUpdate.status, 400);

    const itemSearchResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items?q=Rice",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(itemSearchResponse.status, 200);
    const itemSearch = await itemSearchResponse.json() as { items: Array<{ id: string }>; total: number };
    assert.equal(itemSearch.total, 1);
    assert.equal(itemSearch.items[0]?.id, itemCreatedBody.item.id);

    const barcodeLookup = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/barcode/8900000000012",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(barcodeLookup.status, 200);
    const barcodeBody = await barcodeLookup.json() as { item: { id: string } };
    assert.equal(barcodeBody.item.id, itemCreatedBody.item.id);

    const secondaryBarcodeCreate = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id + "/barcodes",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "barcode-create-secondary-001"
        },
        body: JSON.stringify({ barcode: "8900000000099", barcodeType: "pack", label: "Alternate pack" })
      }
    );
    assert.equal(secondaryBarcodeCreate.status, 201);
    const secondaryBarcode = await secondaryBarcodeCreate.json() as { barcode: { id: string; is_primary: boolean } };
    assert.equal(secondaryBarcode.barcode.is_primary, false);

    const makePrimary = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id + "/barcodes/" + secondaryBarcode.barcode.id + "/primary",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "barcode-primary-001"
        }
      }
    );
    assert.equal(makePrimary.status, 200);
    const primaryBody = await makePrimary.json() as { barcode: { id: string; is_primary: boolean } };
    assert.equal(primaryBody.barcode.id, secondaryBarcode.barcode.id);
    assert.equal(primaryBody.barcode.is_primary, true);

    const barcodeList = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id + "/barcodes",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(barcodeList.status, 200);
    const barcodeListBody = await barcodeList.json() as { items: Array<{ id: string; is_primary: boolean }> };
    assert.equal(barcodeListBody.items.filter(item => item.is_primary).length, 1);

    const oldBarcodeDelete = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id + "/barcodes/" + itemCreatedBody.barcode!.id,
      {
        method: "DELETE",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf,
          "Idempotency-Key": "barcode-delete-old-001"
        }
      }
    );
    assert.equal(oldBarcodeDelete.status, 200);

    const godownCreate = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/godowns",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "godown-create-owner-001"
        },
        body: JSON.stringify({ name: "Main Store" })
      }
    );
    assert.equal(godownCreate.status, 201);
    const godownBody = await godownCreate.json() as { godown: { id: string; is_default: boolean } };
    assert.equal(godownBody.godown.is_default, false);

    const openingStock = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/stock/adjustments",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "stock-opening-owner-001"
        },
        body: JSON.stringify({
          itemId: itemCreatedBody.item.id, godownId: godownBody.godown.id,
          movementType: "opening", quantity: "10.500", unitCost: "30.0000",
          reason: "Initial verified stock"
        })
      }
    );
    assert.equal(openingStock.status, 201);
    const openingBody = await openingStock.json() as { balance: string; movementId: string };
    assert.equal(openingBody.balance, "10.500");
    assert.ok(openingBody.movementId);

    const blockedBaseUnitChange = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id,
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "item-unit-change-guard-001"
        },
        body: JSON.stringify({ baseUnit: "pcs" })
      }
    );
    assert.equal(blockedBaseUnitChange.status, 409);

    const blockedStockTrackingChange = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id,
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "item-stock-tracking-guard-001"
        },
        body: JSON.stringify({ trackStock: false })
      }
    );
    assert.equal(blockedStockTrackingChange.status, 409);

    const openingReplay = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/stock/adjustments",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "stock-opening-owner-001"
        },
        body: JSON.stringify({
          reason: "Initial verified stock", unitCost: "30.0000", quantity: "10.500",
          movementType: "opening", godownId: godownBody.godown.id, itemId: itemCreatedBody.item.id
        })
      }
    );
    assert.equal(openingReplay.status, 201);
    assert.deepEqual(await openingReplay.json(), openingBody);

    await adminPool.query(
      "UPDATE public.shop_memberships SET role = 'stock_operator' WHERE tenant_id=$1 AND shop_id=$2 AND user_id=$3",
      [tenantId, shopId, userId]
    );
    const stockOperatorAdjustment = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/stock/adjustments",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "stock-operator-in-001"
        },
        body: JSON.stringify({
          itemId: itemCreatedBody.item.id, godownId: godownBody.godown.id,
          movementType: "adjustment_in", quantity: "1.000", reason: "Stock operator recount"
        })
      }
    );
    assert.equal(stockOperatorAdjustment.status, 201);
    await adminPool.query(
      "UPDATE public.shop_memberships SET role = 'shop_owner' WHERE tenant_id=$1 AND shop_id=$2 AND user_id=$3",
      [tenantId, shopId, userId]
    );

    const insufficientStock = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/stock/adjustments",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "stock-out-owner-001"
        },
        body: JSON.stringify({
          itemId: itemCreatedBody.item.id, godownId: godownBody.godown.id,
          movementType: "adjustment_out", quantity: "13.000", reason: "Should be rejected"
        })
      }
    );
    assert.equal(insufficientStock.status, 409);

    const stockBalances = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/stock?q=Rice",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(stockBalances.status, 200);
    const stockBalanceBody = await stockBalances.json() as { items: Array<{ quantity: string; item_id: string }> };
    assert.equal(stockBalanceBody.items.length, 1);
    assert.equal(stockBalanceBody.items[0]?.quantity, "11.500");

    const movementHistory = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/stock/movements?itemId=" + itemCreatedBody.item.id,
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(movementHistory.status, 200);
    const movementBody = await movementHistory.json() as { items: Array<{ movement_type: string; quantity_delta: string }> };
    assert.equal(movementBody.items.length, 2);
    assert.ok(movementBody.items.some(row => row.movement_type === "opening" && row.quantity_delta === "10.500"));
    assert.ok(movementBody.items.some(row => row.movement_type === "adjustment_in" && row.quantity_delta === "1.000"));

    const batchCreateResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id + "/batches",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "batch-create-owner-001"
        },
        body: JSON.stringify({
          batchNumber: "RICE-BATCH-001", manufactureDate: "2026-11-01",
          expiryDate: "2027-11-01", purchasePrice: "29.50", salePrice: "40.00", mrp: "45.00"
        })
      }
    );
    assert.equal(batchCreateResponse.status, 201, await batchCreateResponse.clone().text());
    const batchCreated = await batchCreateResponse.json() as { batch: { id: string; batch_number: string; expiry_date: string } };
    assert.equal(batchCreated.batch.batch_number, "RICE-BATCH-001");
    assert.equal(String(batchCreated.batch.expiry_date).slice(0, 10), "2027-11-01");

    const batchUpdatePayload = { batchNumber: "RICE-BATCH-001-REV", expiryDate: "2027-12-01", salePrice: "41.50", mrp: "46.00" };
    const batchUpdateResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id + "/batches/" + batchCreated.batch.id,
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "batch-update-owner-001"
        },
        body: JSON.stringify(batchUpdatePayload)
      }
    );
    assert.equal(batchUpdateResponse.status, 200);
    const batchUpdated = await batchUpdateResponse.json() as { batch: { id: string; batch_number: string; expiry_date: string; sale_price: string; mrp: string } };
    assert.equal(batchUpdated.batch.id, batchCreated.batch.id);
    assert.equal(batchUpdated.batch.batch_number, "RICE-BATCH-001-REV");
    assert.equal(String(batchUpdated.batch.expiry_date).slice(0, 10), "2027-12-01");
    assert.equal(batchUpdated.batch.sale_price, "41.50");
    assert.equal(batchUpdated.batch.mrp, "46.00");

    const batchUpdateReplay = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id + "/batches/" + batchCreated.batch.id,
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "batch-update-owner-001"
        },
        body: JSON.stringify(batchUpdatePayload)
      }
    );
    assert.equal(batchUpdateReplay.status, 200);
    assert.deepEqual(await batchUpdateReplay.json(), batchUpdated);

    const invalidBatchUpdate = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id + "/batches/" + batchCreated.batch.id,
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "batch-update-invalid-001"
        },
        body: JSON.stringify({ manufactureDate: "2027-12-31", expiryDate: "2027-01-01" })
      }
    );
    assert.equal(invalidBatchUpdate.status, 400);

    const batchListResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id + "/batches",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(batchListResponse.status, 200);
    const batchList = await batchListResponse.json() as { items: Array<{ id: string }> };
    assert.ok(batchList.items.some(batch => batch.id === batchCreated.batch.id));

    const secondGodownResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/godowns",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "godown-create-owner-002"
        },
        body: JSON.stringify({ name: "Secondary Store" })
      }
    );
    assert.equal(secondGodownResponse.status, 201);
    const secondGodown = await secondGodownResponse.json() as { godown: { id: string } };

    const supplierPartyUrl = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/parties";
    const supplierPartyPayload = { name: "Integration Liquor Supplier", partyType: "supplier", phone: "9000000001", state: "Maharashtra" };
    const supplierPartyResponse = await fetch(supplierPartyUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "party-create-supplier-001"
      },
      body: JSON.stringify(supplierPartyPayload)
    });
    assert.equal(supplierPartyResponse.status, 201, await supplierPartyResponse.clone().text());
    const supplierPartyBody = await supplierPartyResponse.json() as { party: { id: string; partyType: string } };
    assert.equal(supplierPartyBody.party.partyType, "supplier");
    const supplierPartyReplay = await fetch(supplierPartyUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "party-create-supplier-001"
      },
      body: JSON.stringify(supplierPartyPayload)
    });
    assert.equal(supplierPartyReplay.status, 201);
    assert.deepEqual(await supplierPartyReplay.json(), supplierPartyBody);

    const supplierPartyUpdatePayload = { name:"Integration Liquor Supplier Updated",partyType:"supplier",phone:"9000000002",email:"",address:"",state:"Maharashtra",gstin:"",creditLimit:null,creditDays:null,isActive:true };
    const supplierPartyUpdateUrl = supplierPartyUrl + "/" + supplierPartyBody.party.id;
    const supplierPartyUpdate = await fetch(supplierPartyUpdateUrl,{method:"PATCH",headers:{
      cookie:"__Host-boh_session="+sessionToken+"; __Host-boh_csrf="+rotatedCsrf,
      "x-csrf-token":rotatedCsrf,"content-type":"application/json","Idempotency-Key":"party-update-supplier-001"
    },body:JSON.stringify(supplierPartyUpdatePayload)});
    assert.equal(supplierPartyUpdate.status,200,await supplierPartyUpdate.clone().text());
    const supplierPartyUpdatedBody = await supplierPartyUpdate.json() as {party:{id:string;name:string;phone:string}};
    assert.equal(supplierPartyUpdatedBody.party.name,"Integration Liquor Supplier Updated");
    assert.equal(supplierPartyUpdatedBody.party.phone,"9000000002");
    const supplierPartyUpdateReplay = await fetch(supplierPartyUpdateUrl,{method:"PATCH",headers:{
      cookie:"__Host-boh_session="+sessionToken+"; __Host-boh_csrf="+rotatedCsrf,
      "x-csrf-token":rotatedCsrf,"content-type":"application/json","Idempotency-Key":"party-update-supplier-001"
    },body:JSON.stringify(supplierPartyUpdatePayload)});
    assert.equal(supplierPartyUpdateReplay.status,200);
    assert.deepEqual(await supplierPartyUpdateReplay.json(),supplierPartyUpdatedBody);



    await adminPool.query(
      "UPDATE public.shops SET business_type='wine_shop' WHERE tenant_id=$1 AND id=$2",
      [tenantId,shopId]
    );
    const liquorPurchaseUrl = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/purchases";
    const liquorPurchasePayload = {
      receiptNumber: "LIQ-INT-PUR-001", receiptDate: "2026-12-03",
      supplierName: "Integration Supplier", godownId: godownBody.godown.id,
      lines: [{ itemId: liquorProductBody.product.id, caseQuantity: "1", looseBottles: "2", rateBasis: "bottle", unitRate: "500.00" }],
      charges: [
        { category: "freight", amount: "120.00", allocationMethod: "value", taxTreatment: "non_creditable", description: "Freight" },
        { category: "tcs", amount: "10.00", allocationMethod: "value", taxTreatment: "withheld_receivable", componentCode: "TCS", taxableBase: "7000.00", description: "Tax collected at source" }
      ]
    };
    const liquorPurchaseResponse = await fetch(liquorPurchaseUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-purchase-create-001"
      },
      body: JSON.stringify(liquorPurchasePayload)
    });
    assert.equal(liquorPurchaseResponse.status, 201, await liquorPurchaseResponse.clone().text());
    const liquorPurchaseBody = await liquorPurchaseResponse.json() as { receipt: { id: string; subtotal: string; chargesTotal: string; taxTotal: string; grandTotal: string; lines: Array<{ receivedBottles: number; landedCostPerBottle: number }> } };
    assert.equal(liquorPurchaseBody.receipt.subtotal, "7000.00");
    assert.equal(liquorPurchaseBody.receipt.chargesTotal, "130.00");
    assert.equal(liquorPurchaseBody.receipt.taxTotal, "10.00");
    assert.equal(liquorPurchaseBody.receipt.grandTotal, "7130.00");
    assert.equal(liquorPurchaseBody.receipt.lines[0]?.receivedBottles, 14);
    assert.equal(liquorPurchaseBody.receipt.lines[0]?.landedCostPerBottle, 508.5714);
    const tcsCharge = await adminPool.query<{ component_code: string; taxable_base: string; tax_treatment: string }>(
      "SELECT component_code,taxable_base::text,tax_treatment FROM public.liquor_purchase_charges WHERE tenant_id=$1 AND shop_id=$2 AND receipt_id=$3 AND charge_category='tcs'",
      [tenantId,shopId,liquorPurchaseBody.receipt.id]
    );
    assert.equal(tcsCharge.rows[0]?.component_code, "TCS");
    assert.equal(tcsCharge.rows[0]?.taxable_base, "7000.00");
    assert.equal(tcsCharge.rows[0]?.tax_treatment, "withheld_receivable");
    const lockedLiquorConversion = await fetch(liquorProductUrl + "/" + liquorProductBody.product.id, {
      method: "PATCH",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-product-conversion-lock"
      },
      body: JSON.stringify({ volumeMl: 1000 })
    });
    assert.equal(lockedLiquorConversion.status, 409);
    const liquorPurchaseReplay = await fetch(liquorPurchaseUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-purchase-create-001"
      },
      body: JSON.stringify(liquorPurchasePayload)
    });
    assert.equal(liquorPurchaseReplay.status, 201);
    assert.deepEqual(await liquorPurchaseReplay.json(), liquorPurchaseBody);
    const liquorPurchaseStock = await adminPool.query<{ quantity: string }>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,liquorProductBody.product.id,godownBody.godown.id]
    );
    assert.equal(liquorPurchaseStock.rows[0]?.quantity, "14.000");
    const liquorRateCardUrl = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/rate-cards";
    const liquorRateCardPayload = {
      name: "Integration Wholesale Rates", effectiveFrom: "2026-12-03", partyId: null,
      lines: [
        { itemId: liquorProductBody.product.id, rateBasis: "bottle", unitRate: "610.00" },
        { itemId: liquorProductBody.product.id, rateBasis: "case", unitRate: "7200.00" }
      ]
    };
    const liquorRateCardResponse = await fetch(liquorRateCardUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-rate-card-001"
      },
      body: JSON.stringify(liquorRateCardPayload)
    });
    assert.equal(liquorRateCardResponse.status, 201, await liquorRateCardResponse.clone().text());
    const liquorRateCardBody = await liquorRateCardResponse.json() as { rateCard: { id: string; lines: Array<{ rateBasis: string; bottlesPerCaseSnapshot: number | null }> } };
    assert.equal(liquorRateCardBody.rateCard.lines.length, 2);
    assert.equal(liquorRateCardBody.rateCard.lines.find(x => x.rateBasis === "case")?.bottlesPerCaseSnapshot, 12);
    const liquorRateCardReplay = await fetch(liquorRateCardUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-rate-card-001"
      },
      body: JSON.stringify(liquorRateCardPayload)
    });
    assert.equal(liquorRateCardReplay.status, 201);
    assert.deepEqual(await liquorRateCardReplay.json(), liquorRateCardBody);
    const liquorCounterSaleUrl = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/counter-sales";
    const liquorCounterSalePayload = {
      saleNumber: "LIQ-COUNTER-001", businessDate: "2026-12-03", shiftName: "DAY",
      godownId: godownBody.godown.id,
      lines: [{ itemId: liquorProductBody.product.id, bottleQuantity: "2", unitRate: "660.00", paymentMode: "cash" }]
    };
    const liquorCounterSaleResponse = await fetch(liquorCounterSaleUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-counter-sale-001"
      },
      body: JSON.stringify(liquorCounterSalePayload)
    });
    assert.equal(liquorCounterSaleResponse.status, 201, await liquorCounterSaleResponse.clone().text());
    const liquorCounterSaleBody = await liquorCounterSaleResponse.json() as { sale: { grandTotal: string; cashTotal: string } };
    assert.equal(liquorCounterSaleBody.sale.grandTotal, "1320.00");
    assert.equal(liquorCounterSaleBody.sale.cashTotal, "1320.00");
    const liquorCounterSaleReplay = await fetch(liquorCounterSaleUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-counter-sale-001"
      },
      body: JSON.stringify(liquorCounterSalePayload)
    });
    assert.equal(liquorCounterSaleReplay.status, 201);
    assert.deepEqual(await liquorCounterSaleReplay.json(), liquorCounterSaleBody);
    const liquorStockAfterCounter = await adminPool.query<{ quantity: string }>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,liquorProductBody.product.id,godownBody.godown.id]
    );
    assert.equal(liquorStockAfterCounter.rows[0]?.quantity, "12.000");
    const wholesaleParty = await adminPool.query<{ id: string }>(
      "SELECT id FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND name='Seed Customer' LIMIT 1",
      [tenantId,shopId]
    );
    assert.ok(wholesaleParty.rows[0]?.id);
    const liquorWholesaleUrl = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/wholesale-sales";
    const liquorWholesalePayload = {
      invoiceNumber: "LIQ-WH-001", invoiceDate: "2026-12-03",
      partyId: wholesaleParty.rows[0]!.id, godownId: godownBody.godown.id,
      lines: [{ itemId: liquorProductBody.product.id, caseQuantity: "0", looseBottles: "1", rateBasis: "bottle" }]
    };
    await adminPool.query(
      "UPDATE public.shop_memberships SET role='cashier',permissions='{}'::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND user_id=$3",
      [tenantId,shopId,userId]
    );
    const deniedLiquorOverride = await fetch(liquorWholesaleUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-rate-override-denied-001"
      },
      body: JSON.stringify({
        ...liquorWholesalePayload,
        invoiceNumber: "LIQ-WH-DENIED-001",
        lines: [{ ...liquorWholesalePayload.lines[0], unitRate: "620.00", overrideReason: "Unauthorized cashier override attempt" }]
      })
    });
    assert.equal(deniedLiquorOverride.status, 400, await deniedLiquorOverride.clone().text());
    const deniedOverrideInvoice = await adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND invoice_number='LIQ-WH-DENIED-001'",
      [tenantId,shopId]
    );
    assert.equal(deniedOverrideInvoice.rows[0]?.count, "0");
    const stockAfterDeniedOverride = await adminPool.query<{ quantity: string }>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,liquorProductBody.product.id,godownBody.godown.id]
    );
    assert.equal(stockAfterDeniedOverride.rows[0]?.quantity, "12.000");
    await adminPool.query(
      "UPDATE public.shop_memberships SET role='shop_owner',permissions='{}'::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND user_id=$3",
      [tenantId,shopId,userId]
    );
    const liquorWholesaleResponse = await fetch(liquorWholesaleUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-wholesale-sale-001"
      },
      body: JSON.stringify(liquorWholesalePayload)
    });
    assert.equal(liquorWholesaleResponse.status, 201, await liquorWholesaleResponse.clone().text());
    const liquorWholesaleBody = await liquorWholesaleResponse.json() as { invoice: { totalAmount: string; rateCardId: string | null; lines: Array<{ unitRate: string; bottleQuantity: number }> } };
    assert.equal(liquorWholesaleBody.invoice.totalAmount, "610.00");
    assert.equal(liquorWholesaleBody.invoice.rateCardId, liquorRateCardBody.rateCard.id);
    assert.equal(liquorWholesaleBody.invoice.lines[0]?.unitRate, "610.00");
    assert.equal(liquorWholesaleBody.invoice.lines[0]?.bottleQuantity, 1);
    const liquorWholesaleReplay = await fetch(liquorWholesaleUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-wholesale-sale-001"
      },
      body: JSON.stringify(liquorWholesalePayload)
    });
    assert.equal(liquorWholesaleReplay.status, 201);
    assert.deepEqual(await liquorWholesaleReplay.json(), liquorWholesaleBody);
    const wholesaleInvoiceLookup = await adminPool.query<{ id: string }>(
      "SELECT id FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND invoice_number='LIQ-WH-001'",
      [tenantId,shopId]
    );
    const liquorWholesaleLedger = await adminPool.query<{ signed_amount: string }>(
      "SELECT signed_amount::text FROM public.party_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND source_type='liquor_wholesale_invoice' AND source_id=$3",
      [tenantId,shopId,wholesaleInvoiceLookup.rows[0]?.id]
    );
    assert.equal(liquorWholesaleLedger.rows[0]?.signed_amount, "610.00");
    const liquorStockAfterWholesale = await adminPool.query<{ quantity: string }>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,liquorProductBody.product.id,godownBody.godown.id]
    );
    assert.equal(liquorStockAfterWholesale.rows[0]?.quantity, "11.000");
    const liquorStockEventUrl = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/stock-events";
    const liquorStockEventPayload = {
      eventType: "breakage", eventDate: "2026-12-03", godownId: godownBody.godown.id,
      reason: "Broken bottle during shift", reference: "BREAK-001",
      lines: [{ itemId: liquorProductBody.product.id, bottleQuantity: "1" }]
    };
    const liquorStockEventResponse = await fetch(liquorStockEventUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-stock-event-001"
      },
      body: JSON.stringify(liquorStockEventPayload)
    });
    assert.equal(liquorStockEventResponse.status, 201, await liquorStockEventResponse.clone().text());
    const liquorStockEventBody = await liquorStockEventResponse.json() as { event: { eventType: string; lines: Array<{ quantityDelta: string }> } };
    assert.equal(liquorStockEventBody.event.eventType, "breakage");
    assert.equal(liquorStockEventBody.event.lines[0]?.quantityDelta, "-1.000");

    const invalidReturnStockEvent = await fetch(liquorStockEventUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-return-stock-event-invalid"
      },
      body: JSON.stringify({ ...liquorStockEventPayload, eventType: "sale_return" })
    });
    assert.equal(invalidReturnStockEvent.status, 400);

    const liquorStockEventReplay = await fetch(liquorStockEventUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-stock-event-001"
      },
      body: JSON.stringify(liquorStockEventPayload)
    });
    assert.equal(liquorStockEventReplay.status, 201);
    assert.deepEqual(await liquorStockEventReplay.json(), liquorStockEventBody);
    const liquorStockAfterBreakage = await adminPool.query<{ quantity: string }>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,liquorProductBody.product.id,godownBody.godown.id]
    );
    assert.equal(liquorStockAfterBreakage.rows[0]?.quantity, "10.000");
    const liquorClosingUrl = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/closings";
    const liquorClosingPayload = {
      businessDate: "2026-12-03", shiftName: "DAY", godownId: godownBody.godown.id,
      physicalCounts: [{ itemId: liquorProductBody.product.id, physicalBottles: "9" }],
      notes: "Integration daily close"
    };
    const liquorClosingResponse = await fetch(liquorClosingUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-closing-001"
      },
      body: JSON.stringify(liquorClosingPayload)
    });
    assert.equal(liquorClosingResponse.status, 201, await liquorClosingResponse.clone().text());
    const liquorClosingBody = await liquorClosingResponse.json() as { closing: { id: string; shiftName: string; status: string; calculatedClosingValue: string; physicalClosingValue: string; varianceValue: string; items: Array<{ calculated: number; physical: number; variance: number }> } };
    assert.equal(liquorClosingBody.closing.status, "finalized");
    assert.equal(liquorClosingBody.closing.shiftName, "FULL_DAY");
    assert.equal(liquorClosingBody.closing.items[0]?.calculated, 10);
    assert.equal(liquorClosingBody.closing.items[0]?.physical, 9);
    assert.equal(liquorClosingBody.closing.items[0]?.variance, -1);
    assert.equal(liquorClosingBody.closing.calculatedClosingValue, "5085.71");
    assert.equal(liquorClosingBody.closing.physicalClosingValue, "4577.14");
    assert.equal(liquorClosingBody.closing.varianceValue, "-508.57");
    const liquorClosingReplay = await fetch(liquorClosingUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-closing-001"
      },
      body: JSON.stringify(liquorClosingPayload)
    });
    assert.equal(liquorClosingReplay.status, 201);
    assert.deepEqual(await liquorClosingReplay.json(), liquorClosingBody);
    const blockedSaleAfterClose = await fetch(liquorCounterSaleUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-counter-closed-date-001"
      },
      body: JSON.stringify({
        saleNumber: "LIQ-COUNTER-CLOSED-001", businessDate: "2026-12-03", shiftName: "DAY",
        godownId: godownBody.godown.id,
        lines: [{ itemId: liquorProductBody.product.id, bottleQuantity: "1", unitRate: "1.00", paymentMode: "cash" }]
      })
    });
    assert.equal(blockedSaleAfterClose.status, 409);
    const liquorReportResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/reports/summary?from=2026-12-03&to=2026-12-03",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(liquorReportResponse.status, 200, await liquorReportResponse.clone().text());
    const liquorReportBody = await liquorReportResponse.json() as { purchases: Array<{ grand_total: string }>; counterSales: Array<{ grand_total: string }>; wholesaleSales: Array<{ total_amount: string }>; partySales: Array<{ sales_total: string; outstanding_total: string }>; stock: Array<{ stock_bottles: string; unit_cost: string; stock_value: string }>; closings: Array<{ status: string }>; taxComponents: Array<{ component_code: string; tax_amount: string }>; monthly: Array<{ purchases: string; counter_sales: string; wholesale_sales: string }>; profitAndLoss: { sales_revenue: string; cost_of_goods_sold: string; breakage_expense: string; gross_profit: string; net_after_breakage: string } };
    assert.equal(liquorReportBody.purchases[0]?.grand_total, "7130.00");
    assert.equal(liquorReportBody.counterSales[0]?.grand_total, "1320.00");
    assert.equal(liquorReportBody.wholesaleSales[0]?.total_amount, "610.00");
    assert.equal(liquorReportBody.partySales[0]?.sales_total, "610.00");
    assert.equal(liquorReportBody.partySales[0]?.outstanding_total, "610.00");
    assert.equal(liquorReportBody.stock[0]?.stock_bottles, "10.000");
    assert.equal(liquorReportBody.stock[0]?.unit_cost, "508.5714");
    assert.equal(liquorReportBody.stock[0]?.stock_value, "5085.71");
    assert.equal(liquorReportBody.taxComponents[0]?.component_code, "TCS");
    assert.equal(liquorReportBody.taxComponents[0]?.tax_amount, "10.00");
    assert.equal(liquorReportBody.monthly[0]?.purchases, "7130.00");
    assert.equal(liquorReportBody.monthly[0]?.counter_sales, "1320.00");
    assert.equal(liquorReportBody.monthly[0]?.wholesale_sales, "610.00");
    assert.equal(liquorReportBody.profitAndLoss.sales_revenue, "1930.00");
    assert.equal(liquorReportBody.profitAndLoss.cost_of_goods_sold, "1525.71");
    assert.equal(liquorReportBody.profitAndLoss.gross_profit, "404.29");
    assert.equal(liquorReportBody.profitAndLoss.breakage_expense, "508.57");
    assert.equal(liquorReportBody.profitAndLoss.net_after_breakage, "-104.29");
    assert.equal(liquorReportBody.closings[0]?.status, "finalized");
    const reverseClosingUrl = liquorClosingUrl + "/" + liquorClosingBody.closing.id + "/reverse";
    const reverseClosingPayload = { reason: "Supervisor approved correction after physical recount" };
    const reverseClosingResponse = await fetch(reverseClosingUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-closing-reverse-001"
      },
      body: JSON.stringify(reverseClosingPayload)
    });
    assert.equal(reverseClosingResponse.status, 200, await reverseClosingResponse.clone().text());
    const reversedClosingBody = await reverseClosingResponse.json() as { closing: { status: string; reversalReason: string } };
    assert.equal(reversedClosingBody.closing.status, "reversed");
    assert.equal(reversedClosingBody.closing.reversalReason, reverseClosingPayload.reason);
    const reverseClosingReplay = await fetch(reverseClosingUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-closing-reverse-001"
      },
      body: JSON.stringify(reverseClosingPayload)
    });
    assert.equal(reverseClosingReplay.status, 200);
    assert.deepEqual(await reverseClosingReplay.json(), reversedClosingBody);

    // Seed one audited bottle in the secondary godown for this isolated date; the NIGHT sale consumes it.
    const nightOnlyOpeningStock = await fetch(liquorStockEventUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-night-only-opening-stock-001"
      },
      body: JSON.stringify({
        eventType: "adjustment_in", eventDate: "2026-12-10", godownId: secondGodown.godown.id,
        reason: "Seed test stock for night-only closing",
        lines: [{ itemId: liquorProductBody.product.id, bottleQuantity: "1" }]
      })
    });
    assert.equal(nightOnlyOpeningStock.status, 201, await nightOnlyOpeningStock.clone().text());

    // A NIGHT-only trading date must still produce one FULL_DAY close with the full-day cash totals.
    const nightOnlySaleResponse = await fetch(liquorCounterSaleUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-counter-night-only-001"
      },
      body: JSON.stringify({
        saleNumber: "LIQ-NIGHT-ONLY-001", businessDate: "2026-12-10", shiftName: "NIGHT",
        godownId: secondGodown.godown.id,
        lines: [{ itemId: liquorProductBody.product.id, bottleQuantity: "1", unitRate: "50.00", paymentMode: "cash" }]
      })
    });
    assert.equal(nightOnlySaleResponse.status, 201, await nightOnlySaleResponse.clone().text());
    const nightOnlySaleBody = await nightOnlySaleResponse.json() as { sale: { shiftName: string; cashTotal: string } };
    assert.equal(nightOnlySaleBody.sale.shiftName, "NIGHT");
    assert.equal(nightOnlySaleBody.sale.cashTotal, "50.00");

    const nightOnlyClosingResponse = await fetch(liquorClosingUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-full-day-night-only-close-001"
      },
      body: JSON.stringify({
        businessDate: "2026-12-10", shiftName: "NIGHT", godownId: secondGodown.godown.id,
        physicalCounts: [{ itemId: liquorProductBody.product.id, physicalBottles: "0" }],
        notes: "Full-day close must include NIGHT-only trading"
      })
    });
    assert.equal(nightOnlyClosingResponse.status, 201, await nightOnlyClosingResponse.clone().text());
    const nightOnlyClosingBody = await nightOnlyClosingResponse.json() as {
      closing: { shiftName: string; calculatedClosingValue: string; cashTotal: string; items: Array<{ calculated: number; physical: number }> };
    };
    assert.equal(nightOnlyClosingBody.closing.shiftName, "FULL_DAY");
    assert.equal(nightOnlyClosingBody.closing.items[0]?.calculated, 0);
    assert.equal(nightOnlyClosingBody.closing.items[0]?.physical, 0);
    assert.equal(nightOnlyClosingBody.closing.cashTotal, "50.00");

    const blockedNightSaleAfterFullDayClose = await fetch(liquorCounterSaleUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-counter-night-after-full-day-close-001"
      },
      body: JSON.stringify({
        saleNumber: "LIQ-NIGHT-AFTER-CLOSE-001", businessDate: "2026-12-10", shiftName: "NIGHT",
        godownId: secondGodown.godown.id,
        lines: [{ itemId: liquorProductBody.product.id, bottleQuantity: "1", unitRate: "50.00", paymentMode: "cash" }]
      })
    });
    assert.equal(blockedNightSaleAfterFullDayClose.status, 409);

    const saleReturnSources = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/return-sources?returnType=sale_return",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(saleReturnSources.status, 200);
    const saleReturnSourcesBody = await saleReturnSources.json() as { items: Array<{ id: string; lines: Array<{ id: string; remaining: string }> }> };
    const saleReturnSource = saleReturnSourcesBody.items.find(x => x.id === wholesaleInvoiceLookup.rows[0]?.id);
    assert.ok(saleReturnSource?.lines[0]?.id);
    const saleReturnUrl = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/returns";
    const saleReturnPayload = {
      returnType: "sale_return", returnNumber: "LIQ-SR-001", returnDate: "2026-12-03",
      originalDocumentId: wholesaleInvoiceLookup.rows[0]!.id, godownId: godownBody.godown.id,
      reason: "Customer returned sealed bottle", notes: "Integration sale return",
      lines: [{ originalLineId: saleReturnSource!.lines[0]!.id, bottleQuantity: "1" }]
    };
    const saleReturnResponse = await fetch(saleReturnUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-sale-return-001"
      },
      body: JSON.stringify(saleReturnPayload)
    });
    assert.equal(saleReturnResponse.status, 201, await saleReturnResponse.clone().text());
    const saleReturnBody = await saleReturnResponse.json() as { returnDocument: { id: string; totalAmount: string; returnType: string } };
    assert.equal(saleReturnBody.returnDocument.returnType, "sale_return");
    assert.equal(saleReturnBody.returnDocument.totalAmount, "610.00");
    const saleReturnReplay = await fetch(saleReturnUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-sale-return-001"
      },
      body: JSON.stringify(saleReturnPayload)
    });
    assert.equal(saleReturnReplay.status, 201);
    assert.deepEqual(await saleReturnReplay.json(), saleReturnBody);

    const excessSaleReturnResponse = await fetch(saleReturnUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-sale-return-excess-001"
      },
      body: JSON.stringify({ ...saleReturnPayload, returnNumber: "LIQ-SR-EXCESS-001" })
    });
    assert.equal(excessSaleReturnResponse.status, 409);

    const saleReturnLedger = await adminPool.query<{ signed_amount: string }>(
      "SELECT signed_amount::text FROM public.party_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND source_type='liquor_return_document' AND source_id=$3",
      [tenantId,shopId,saleReturnBody.returnDocument.id]
    );
    assert.equal(saleReturnLedger.rows[0]?.signed_amount, "-610.00");

    const supplierId = supplierPartyBody.party.id;
    const supplierPurchaseResponse = await fetch(liquorPurchaseUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-purchase-supplier-001"
      },
      body: JSON.stringify({
        receiptNumber: "LIQ-INT-PUR-SUP-001", receiptDate: "2026-12-03",
        supplierPartyId: supplierId, supplierName: "Integration Liquor Supplier",
        godownId: godownBody.godown.id,
        lines: [{ itemId: liquorProductBody.product.id, caseQuantity: "0", looseBottles: "1", rateBasis: "bottle", unitRate: "400.00" }],
        charges: []
      })
    });
    assert.equal(supplierPurchaseResponse.status, 201, await supplierPurchaseResponse.clone().text());
    const supplierPurchaseBody = await supplierPurchaseResponse.json() as { receipt: { id: string } };
    const purchaseLedger = await adminPool.query<{ signed_amount: string }>(
      "SELECT signed_amount::text FROM public.party_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND source_type='liquor_purchase_receipt' AND source_id=$3",
      [tenantId,shopId,supplierPurchaseBody.receipt.id]
    );
    assert.equal(purchaseLedger.rows[0]?.signed_amount, "-400.00");
    const purchaseReturnSources = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/return-sources?returnType=purchase_return",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(purchaseReturnSources.status, 200);
    const purchaseReturnSourcesBody = await purchaseReturnSources.json() as { items: Array<{ id: string; lines: Array<{ id: string }> }> };
    const purchaseReturnSource = purchaseReturnSourcesBody.items.find(x => x.id === supplierPurchaseBody.receipt.id);
    assert.ok(purchaseReturnSource?.lines[0]?.id);
    const purchaseReturnPayload = {
      returnType: "purchase_return", returnNumber: "LIQ-PR-001", returnDate: "2026-12-03",
      originalDocumentId: supplierPurchaseBody.receipt.id, godownId: godownBody.godown.id,
      reason: "Damaged bottle returned to supplier", notes: "Integration purchase return",
      lines: [{ originalLineId: purchaseReturnSource!.lines[0]!.id, bottleQuantity: "1" }]
    };
    const purchaseReturnResponse = await fetch(saleReturnUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-purchase-return-001"
      },
      body: JSON.stringify(purchaseReturnPayload)
    });
    assert.equal(purchaseReturnResponse.status, 201, await purchaseReturnResponse.clone().text());
    const purchaseReturnBody = await purchaseReturnResponse.json() as { returnDocument: { id: string; totalAmount: string; returnType: string } };
    assert.equal(purchaseReturnBody.returnDocument.returnType, "purchase_return");
    assert.equal(purchaseReturnBody.returnDocument.totalAmount, "400.00");
    const purchaseReturnLedger = await adminPool.query<{ signed_amount: string }>(
      "SELECT signed_amount::text FROM public.party_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND source_type='liquor_return_document' AND source_id=$3",
      [tenantId,shopId,purchaseReturnBody.returnDocument.id]
    );
    assert.equal(purchaseReturnLedger.rows[0]?.signed_amount, "400.00");
    const returnedStock = await adminPool.query<{ quantity: string }>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,liquorProductBody.product.id,godownBody.godown.id]
    );
    assert.equal(returnedStock.rows[0]?.quantity, "11.000");

    const recloseResponse = await fetch(liquorClosingUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-closing-reclose-001"
      },
      body: JSON.stringify(liquorClosingPayload)
    });
    assert.equal(recloseResponse.status, 201, await recloseResponse.clone().text());
    const reclosedBody = await recloseResponse.json() as { closing: { status: string; reversalOf: string | null } };
    assert.equal(reclosedBody.closing.status, "finalized");
    assert.equal(reclosedBody.closing.reversalOf, liquorClosingBody.closing.id);

    const returnsReportResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/reports/summary?from=2026-12-03&to=2026-12-03",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(returnsReportResponse.status, 200);
    const returnsReportBody = await returnsReportResponse.json() as { returns: Array<{ document_type: string; total_amount: string }>; profitAndLoss: { sales_revenue: string; cost_of_goods_sold: string; gross_profit: string } };
    assert.equal(returnsReportBody.returns.length, 2);
    assert.equal(returnsReportBody.profitAndLoss.sales_revenue, "1320.00");
    assert.equal(returnsReportBody.profitAndLoss.cost_of_goods_sold, "1017.14");
    const configuredSaleTaxRules = [{
      id: "integration-vat-5", name: "Integration VAT 5%", kind: "vat", ratePercent: 5,
      productTypes: ["whisky"], appliesTo: ["counter_sale"], effectiveFrom: "2026-12-04",
      enabled: true, priceInclusive: false, collectFromBuyer: true
    }];
    await adminPool.query(
      "INSERT INTO public.shop_settings(tenant_id,shop_id,setting_key,setting_value,schema_version,updated_at) VALUES($1,$2,'liquor_tax_rules',$3::jsonb,1,clock_timestamp()) ON CONFLICT(tenant_id,shop_id,setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,schema_version=1,updated_at=clock_timestamp()",
      [tenantId,shopId,JSON.stringify(configuredSaleTaxRules)]
    );
    const taxedCounterPayload = {
      saleNumber: "LIQ-COUNTER-TAX-001", businessDate: "2026-12-04", shiftName: "DAY",
      godownId: godownBody.godown.id,
      lines: [{ itemId: liquorProductBody.product.id, bottleQuantity: "2", unitRate: "100.00", paymentMode: "upi" }]
    };
    const taxedCounterResponse = await fetch(liquorCounterSaleUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-counter-tax-001"
      },
      body: JSON.stringify(taxedCounterPayload)
    });
    assert.equal(taxedCounterResponse.status, 201, await taxedCounterResponse.clone().text());
    const taxedCounterBody = await taxedCounterResponse.json() as { sale: { id: string; grandTotal: string; taxTotal: string; taxToCollectTotal: string; lines: Array<{ id: string }> } };
    assert.equal(taxedCounterBody.sale.grandTotal, "210.00");
    assert.equal(taxedCounterBody.sale.taxTotal, "10.00");
    assert.equal(taxedCounterBody.sale.taxToCollectTotal, "10.00");
    const persistedSaleTax = await adminPool.query<{ tax_snapshot: { lines: Array<{ kind: string; amount: number; ratePercent: number }> } }>(
      "SELECT tax_snapshot FROM public.liquor_counter_sale_lines WHERE tenant_id=$1 AND shop_id=$2 AND counter_sale_id=$3",
      [tenantId,shopId,taxedCounterBody.sale.id]
    );
    assert.equal(persistedSaleTax.rows[0]?.tax_snapshot.lines[0]?.kind, "vat");
    assert.equal(persistedSaleTax.rows[0]?.tax_snapshot.lines[0]?.amount, 10);
    const taxedCounterReport = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/reports/summary?from=2026-12-04&to=2026-12-04",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(taxedCounterReport.status, 200, await taxedCounterReport.clone().text());
    const taxedCounterReportBody = await taxedCounterReport.json() as { counterSales: Array<{ grand_total: string }>; taxComponents: Array<{ source: string; component_code: string; tax_amount: string }> };
    assert.equal(taxedCounterReportBody.counterSales[0]?.grand_total, "210.00");
    const counterTaxRegisterLine = taxedCounterReportBody.taxComponents.find(line => line.source === "counter_sale");
    assert.equal(counterTaxRegisterLine?.component_code, "Integration VAT 5%");
    assert.equal(counterTaxRegisterLine?.tax_amount, "10.00");

    const counterReturnSourcesResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/return-sources?returnType=sale_return",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(counterReturnSourcesResponse.status, 200);
    const counterReturnSourcesBody = await counterReturnSourcesResponse.json() as { items: Array<{ id: string; source_type: string; lines: Array<{ id: string; remaining: string }> }> };
    const counterReturnSource = counterReturnSourcesBody.items.find(item => item.id === taxedCounterBody.sale.id && item.source_type === "counter_sale");
    assert.equal(counterReturnSource?.lines[0]?.remaining, "2.000");
    const counterReturnPayload = {
      returnType: "sale_return", returnNumber: "LIQ-CSR-001", returnDate: "2026-12-04",
      originalDocumentId: taxedCounterBody.sale.id, originalSourceType: "counter_sale", settlementMode: "cash",
      godownId: godownBody.godown.id, reason: "Counter customer returned one sealed bottle",
      lines: [{ originalLineId: counterReturnSource!.lines[0]!.id, bottleQuantity: "1" }]
    };
    const counterReturnResponse = await fetch(saleReturnUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-counter-return-001"
      },
      body: JSON.stringify(counterReturnPayload)
    });
    assert.equal(counterReturnResponse.status, 201, await counterReturnResponse.clone().text());
    const counterReturnBody = await counterReturnResponse.json() as { returnDocument: { id: string; totalAmount: string; taxReversed: string; partyId: string | null; settlementMode: string; originalSourceType: string } };
    assert.equal(counterReturnBody.returnDocument.totalAmount, "105.00");
    assert.equal(counterReturnBody.returnDocument.taxReversed, "5.00");
    assert.equal(counterReturnBody.returnDocument.partyId, null);
    assert.equal(counterReturnBody.returnDocument.settlementMode, "cash");
    assert.equal(counterReturnBody.returnDocument.originalSourceType, "counter_sale");
    const counterReturnReplay = await fetch(saleReturnUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-counter-return-001"
      },
      body: JSON.stringify(counterReturnPayload)
    });
    assert.equal(counterReturnReplay.status, 201);
    assert.deepEqual(await counterReturnReplay.json(), counterReturnBody);
    const stockAfterCounterReturn = await adminPool.query<{ quantity: string }>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,liquorProductBody.product.id,godownBody.godown.id]
    );
    assert.equal(stockAfterCounterReturn.rows[0]?.quantity, "10.000");
    const persistedCounterReturn = await adminPool.query<{ original_counter_sale_id: string; liquor_return_settlement_mode: string; party_id: string | null }>(
      "SELECT original_counter_sale_id,liquor_return_settlement_mode,party_id FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",
      [tenantId,shopId,counterReturnBody.returnDocument.id]
    );
    assert.equal(persistedCounterReturn.rows[0]?.original_counter_sale_id, taxedCounterBody.sale.id);
    assert.equal(persistedCounterReturn.rows[0]?.liquor_return_settlement_mode, "cash");
    assert.equal(persistedCounterReturn.rows[0]?.party_id, null);
    const counterReturnLedger = await adminPool.query<{ id: string }>(
      "SELECT id FROM public.party_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND source_type='liquor_return_document' AND source_id=$3",
      [tenantId,shopId,counterReturnBody.returnDocument.id]
    );
    assert.equal(counterReturnLedger.rows.length, 0);
    const concurrentCounterReturnPayload = (returnNumber: string, settlementMode: "cash" | "upi" | "bank") => ({
      ...counterReturnPayload,
      returnNumber,
      settlementMode,
      lines: [{ originalLineId: counterReturnSource!.lines[0]!.id, bottleQuantity: "1" }]
    });
    const concurrentCounterReturnResponses = await Promise.all([
      fetch(saleReturnUrl, {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "liquor-counter-return-race-a"
        },
        body: JSON.stringify(concurrentCounterReturnPayload("LIQ-CSR-RACE-A", "upi"))
      }),
      fetch(saleReturnUrl, {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "liquor-counter-return-race-b"
        },
        body: JSON.stringify(concurrentCounterReturnPayload("LIQ-CSR-RACE-B", "bank"))
      })
    ]);
    assert.deepEqual(concurrentCounterReturnResponses.map(response => response.status).sort((a,b)=>a-b), [201,409]);
    const concurrentCounterReturnBodies = await Promise.all(concurrentCounterReturnResponses.map(response => response.json() as Promise<{ returnDocument?: { id: string; settlementMode: string } }>));
    const successfulCounterReturn = concurrentCounterReturnBodies[concurrentCounterReturnResponses.findIndex(response => response.status === 201)]?.returnDocument;
    assert.ok(successfulCounterReturn?.id);
    assert.ok(["upi","bank"].includes(successfulCounterReturn?.settlementMode || ""));
    const concurrentCounterReturnLedger = await adminPool.query<{ id: string }>(
      "SELECT id FROM public.party_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND source_type='liquor_return_document' AND source_id=$3",
      [tenantId,shopId,successfulCounterReturn!.id]
    );
    assert.equal(concurrentCounterReturnLedger.rows.length, 0);
    const stockAfterConcurrentCounterReturns = await adminPool.query<{ quantity: string }>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,liquorProductBody.product.id,godownBody.godown.id]
    );
    assert.equal(stockAfterConcurrentCounterReturns.rows[0]?.quantity, "11.000");
    const excessiveCounterReturn = await fetch(saleReturnUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-counter-return-excess-001"
      },
      body: JSON.stringify({ ...counterReturnPayload, returnNumber: "LIQ-CSR-EXCESS-001", lines: [{ originalLineId: counterReturnSource!.lines[0]!.id, bottleQuantity: "2" }] })
    });
    assert.equal(excessiveCounterReturn.status, 409);
    const counterReturnsReport = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/liquor/reports/summary?from=2026-12-04&to=2026-12-04",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(counterReturnsReport.status, 200);
    const counterReturnsReportBody = await counterReturnsReport.json() as { returns: Array<{ document_type: string; total_amount: string }>; profitAndLoss: { sales_revenue: string }; taxComponents: Array<{ source: string; tax_amount: string }> };
    const postedCounterReturns = counterReturnsReportBody.returns.filter(item => item.document_type === "sale_return");
    assert.equal(postedCounterReturns.length, 2);
    assert.equal(postedCounterReturns.reduce((sum,item)=>sum+Number(item.total_amount),0).toFixed(2), "210.00");
    assert.equal(counterReturnsReportBody.profitAndLoss.sales_revenue, "0.00");
    const reversedCounterTaxTotal = counterReturnsReportBody.taxComponents.filter(line => line.source === "sale_return").reduce((sum,line)=>sum+Number(line.tax_amount),0);
    assert.equal(reversedCounterTaxTotal.toFixed(2), "-10.00");

    const concurrentCounterPayload = (saleNumber: string) => ({
      saleNumber, businessDate: "2026-12-05", shiftName: "RACE", godownId: godownBody.godown.id,
      lines: [{ itemId: liquorProductBody.product.id, bottleQuantity: "6", unitRate: "1.00", paymentMode: "cash" }]
    });
    const postConcurrentCounterSale = (saleNumber: string, idempotencyKey: string) => fetch(liquorCounterSaleUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": idempotencyKey
      },
      body: JSON.stringify(concurrentCounterPayload(saleNumber))
    });
    const concurrentCounterResults = await Promise.all([
      postConcurrentCounterSale("LIQ-COUNTER-RACE-A", "liquor-counter-race-a-001"),
      postConcurrentCounterSale("LIQ-COUNTER-RACE-B", "liquor-counter-race-b-001")
    ]);
    assert.deepEqual(concurrentCounterResults.map(response => response.status).sort(), [201,409]);
    const stockAfterConcurrentCounter = await adminPool.query<{ quantity: string }>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,liquorProductBody.product.id,godownBody.godown.id]
    );
    assert.equal(stockAfterConcurrentCounter.rows[0]?.quantity, "5.000");

    const secondaryLiquorPurchase = await fetch(liquorPurchaseUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-secondary-godown-purchase-001"
      },
      body: JSON.stringify({
        ...liquorPurchasePayload,
        receiptNumber: "LIQ-INT-PUR-G2",
        receiptDate: "2026-12-05",
        godownId: secondGodown.godown.id,
        lines: [{ itemId: liquorProductBody.product.id, caseQuantity: "0", looseBottles: "2", rateBasis: "bottle", unitRate: "500.00" }],
        charges: []
      })
    });
    assert.equal(secondaryLiquorPurchase.status, 201, await secondaryLiquorPurchase.clone().text());
    const nightShiftSale = await fetch(liquorCounterSaleUrl, {
      method: "POST",
      headers: {
        cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
        "x-csrf-token": rotatedCsrf, "content-type": "application/json",
        "Idempotency-Key": "liquor-secondary-godown-night-sale-001"
      },
      body: JSON.stringify({
        saleNumber: "LIQ-COUNTER-NIGHT-G2",
        businessDate: "2026-12-05",
        shiftName: "NIGHT",
        godownId: secondGodown.godown.id,
        lines: [{ itemId: liquorProductBody.product.id, bottleQuantity: "1", unitRate: "660.00", paymentMode: "upi" }]
      })
    });
    assert.equal(nightShiftSale.status, 201, await nightShiftSale.clone().text());
    const nightShiftSaleBody = await nightShiftSale.json() as { sale: { id: string; shiftName: string } };
    assert.equal(nightShiftSaleBody.sale.shiftName, "NIGHT");
    const secondaryGodownStock = await adminPool.query<{ quantity: string }>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,liquorProductBody.product.id,secondGodown.godown.id]
    );
    assert.equal(secondaryGodownStock.rows[0]?.quantity, "1.000");
    const nightShiftMovement = await adminPool.query<{ godown_id: string; source_id: string }>(
      "SELECT godown_id,source_id FROM public.stock_movements WHERE tenant_id=$1 AND shop_id=$2 AND source_type='liquor_counter_sale' AND source_id=$3",
      [tenantId,shopId,nightShiftSaleBody.sale.id]
    );
    assert.equal(nightShiftMovement.rows[0]?.godown_id, secondGodown.godown.id);

    await adminPool.query(
      "UPDATE public.shops SET business_type='general' WHERE tenant_id=$1 AND id=$2",
      [tenantId,shopId]
    );

    const batchOpeningResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/stock/adjustments",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "stock-batch-opening-001"
        },
        body: JSON.stringify({
          itemId: itemCreatedBody.item.id, godownId: godownBody.godown.id,
          batchId: batchCreated.batch.id, movementType: "opening", quantity: "5.000",
          reason: "Batch opening stock"
        })
      }
    );
    assert.equal(batchOpeningResponse.status, 201);

    const blockedBatchCostChange = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/items/" + itemCreatedBody.item.id + "/batches/" + batchCreated.batch.id,
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "batch-update-cost-guard-001"
        },
        body: JSON.stringify({ purchasePrice: "31.00" })
      }
    );
    assert.equal(blockedBatchCostChange.status, 409);

    const transferResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/stock/transfers",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "stock-transfer-owner-001"
        },
        body: JSON.stringify({
          itemId: itemCreatedBody.item.id, fromGodownId: godownBody.godown.id,
          toGodownId: secondGodown.godown.id, batchId: batchCreated.batch.id,
          quantity: "2.000", reason: "Move batch to secondary store"
        })
      }
    );
    assert.equal(transferResponse.status, 201);
    const transferBody = await transferResponse.json() as { transferId: string; movementIds: string[] };
    assert.equal(transferBody.movementIds.length, 2);

    const transferReplay = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/stock/transfers",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf, "content-type": "application/json",
          "Idempotency-Key": "stock-transfer-owner-001"
        },
        body: JSON.stringify({
          reason: "Move batch to secondary store", quantity: "2.000",
          batchId: batchCreated.batch.id, toGodownId: secondGodown.godown.id,
          fromGodownId: godownBody.godown.id, itemId: itemCreatedBody.item.id
        })
      }
    );
    assert.equal(transferReplay.status, 201);
    assert.deepEqual(await transferReplay.json(), transferBody);

    const transferMovements = await adminPool.query<{ movement_type: string; quantity_delta: string }>(
      "SELECT movement_type,quantity_delta::text FROM public.stock_movements WHERE tenant_id=$1 AND shop_id=$2 AND source_type='stock_transfer' AND source_id=$3 ORDER BY movement_type",
      [tenantId, shopId, transferBody.transferId]
    );
    assert.equal(transferMovements.rows.length, 2);
    assert.ok(transferMovements.rows.some(row => row.movement_type === "transfer_out" && row.quantity_delta === "-2.000"));
    assert.ok(transferMovements.rows.some(row => row.movement_type === "transfer_in" && row.quantity_delta === "2.000"));

    const partyCreateResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/parties",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf,
          "content-type": "application/json",
          "Idempotency-Key": "party-create-owner-001"
        },
        body: JSON.stringify({
          name: "New Cloud Customer",
          partyType: "customer",
          phone: "9123456789",
          email: "customer@example.test",
          creditLimit: "12500.50",
          creditDays: 30
        })
      }
    );
    assert.equal(partyCreateResponse.status, 201);
    const createdPartyBody = await partyCreateResponse.json() as {
      party: { id: string; name: string; creditLimit: string; creditDays: number };
    };
    const createdParty = createdPartyBody;
    assert.equal(createdParty.party.name, "New Cloud Customer");
    assert.equal(createdParty.party.creditLimit, "12500.50");
    assert.equal(createdParty.party.creditDays, 30);

    const partyReplayResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/parties",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf,
          "content-type": "application/json",
          "Idempotency-Key": "party-create-owner-001"
        },
        body: JSON.stringify({
          creditDays: 30,
          creditLimit: "12500.50",
          email: "customer@example.test",
          phone: "9123456789",
          partyType: "customer",
          name: "New Cloud Customer"
        })
      }
    );
    assert.equal(partyReplayResponse.status, 201);
    assert.deepEqual(await partyReplayResponse.json(), createdPartyBody);

    const partyConflictResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/parties",
      {
        method: "POST",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf,
          "content-type": "application/json",
          "Idempotency-Key": "party-create-owner-001"
        },
        body: JSON.stringify({ name: "Different Customer", partyType: "customer" })
      }
    );
    assert.equal(partyConflictResponse.status, 409);

    const createdPartyAudit = await adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.audit_logs " +
      "WHERE tenant_id = $1 AND shop_id = $2 AND action = 'party.created' AND entity_id = $3",
      [tenantId, shopId, createdPartyBody.party.id]
    );
    assert.equal(Number(createdPartyAudit.rows[0]?.count ?? 0), 1);

    const partyListAfterCreate = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/parties?q=New%20Cloud",
      { headers: { cookie: "__Host-boh_session=" + sessionToken } }
    );
    assert.equal(partyListAfterCreate.status, 200);
    const partyListAfterBody = await partyListAfterCreate.json() as {
      items: Array<{ id: string; name: string }>;
      total: number;
    };
    assert.equal(partyListAfterBody.total, 1);
    assert.equal(partyListAfterBody.items[0]?.id, createdParty.party.id);

    const profilePatchResponse = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/profile",
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf,
          "content-type": "application/json",
          "Idempotency-Key": "profile-patch-owner-001"
        },
        body: JSON.stringify({
          displayName: "Updated Cloud Shop",
          signatureText: "For Updated Cloud Shop"
        })
      }
    );
    assert.equal(profilePatchResponse.status, 200);
    const updatedProfile = await profilePatchResponse.json() as {
      profile: { displayName: string; signatureText: string };
    };
    assert.equal(updatedProfile.profile.displayName, "Updated Cloud Shop");
    assert.equal(updatedProfile.profile.signatureText, "For Updated Cloud Shop");

    const replayedProfilePatch = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/profile",
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf,
          "content-type": "application/json",
          "Idempotency-Key": "profile-patch-owner-001"
        },
        body: JSON.stringify({
          signatureText: "For Updated Cloud Shop",
          displayName: "Updated Cloud Shop"
        })
      }
    );
    assert.equal(replayedProfilePatch.status, 200);
    assert.deepEqual(
      await replayedProfilePatch.json(),
      { profile: updatedProfile.profile }
    );

    const conflictingProfilePatch = await fetch(
      baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/profile",
      {
        method: "PATCH",
        headers: {
          cookie: "__Host-boh_session=" + sessionToken + "; __Host-boh_csrf=" + rotatedCsrf,
          "x-csrf-token": rotatedCsrf,
          "content-type": "application/json",
          "Idempotency-Key": "profile-patch-owner-001"
        },
        body: JSON.stringify({ displayName: "Different Payload" })
      }
    );
    assert.equal(conflictingProfilePatch.status, 409);

    const profileAudit = await adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.audit_logs " +
      "WHERE tenant_id = $1 AND shop_id = $2 AND action = 'shop.profile.updated'",
      [tenantId, shopId]
    );
    assert.equal(Number(profileAudit.rows[0]?.count ?? 0), 1);


    const genericInvoiceUrl = baseUrl + "/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/invoices";
    const stockBeforeInvoices = await adminPool.query<{quantity:string}>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,itemCreatedBody.item.id,godownBody.godown.id]
    );
    const generalSalePayload = {
      documentType:"sale",invoiceNumber:"GEN-SALE-001",invoiceDate:"2026-12-03",
      partyId:createdPartyBody.party.id,godownId:godownBody.godown.id,billingMode:"gst",
      notes:"General cloud sales integration",lines:[{itemId:itemCreatedBody.item.id,quantity:"1.500",unitPrice:"50.00",discountAmount:"5.00",gstRate:"5.000"}],
      payments:[{amount:"50.00",paymentMode:"cash",referenceNumber:"",notes:"Counter payment"}]
    };
    const generalSaleResponse=await fetch(genericInvoiceUrl,{method:"POST",headers:{
      cookie:"__Host-boh_session="+sessionToken+"; __Host-boh_csrf="+rotatedCsrf,
      "x-csrf-token":rotatedCsrf,"content-type":"application/json","Idempotency-Key":"general-sale-invoice-001"
    },body:JSON.stringify(generalSalePayload)});
    assert.equal(generalSaleResponse.status,201,await generalSaleResponse.clone().text());
    const generalSaleBody=await generalSaleResponse.json() as {invoice:{id:string;totalAmount:string;paidAmount:string;remainingAmount:string;status:string}};
    assert.equal(generalSaleBody.invoice.totalAmount,"73.50");
    assert.equal(generalSaleBody.invoice.paidAmount,"50.00");
    assert.equal(generalSaleBody.invoice.remainingAmount,"23.50");
    assert.equal(generalSaleBody.invoice.status,"part_paid");
    const generalSaleReplay=await fetch(genericInvoiceUrl,{method:"POST",headers:{
      cookie:"__Host-boh_session="+sessionToken+"; __Host-boh_csrf="+rotatedCsrf,
      "x-csrf-token":rotatedCsrf,"content-type":"application/json","Idempotency-Key":"general-sale-invoice-001"
    },body:JSON.stringify(generalSalePayload)});
    assert.equal(generalSaleReplay.status,201);
    assert.deepEqual(await generalSaleReplay.json(),generalSaleBody);

    const generalPurchasePayload = {
      documentType:"purchase",invoiceNumber:"GEN-PUR-001",invoiceDate:"2026-12-03",
      partyId:supplierPartyBody.party.id,godownId:godownBody.godown.id,billingMode:"gst",
      notes:"General cloud purchase integration",lines:[{itemId:itemCreatedBody.item.id,quantity:"2.000",unitPrice:"30.00",discountAmount:"0.00",gstRate:"5.000"}],
      payments:[{amount:"20.00",paymentMode:"upi",referenceNumber:"UPI-TEST-1",notes:"Part payment"}]
    };
    const generalPurchaseResponse=await fetch(genericInvoiceUrl,{method:"POST",headers:{
      cookie:"__Host-boh_session="+sessionToken+"; __Host-boh_csrf="+rotatedCsrf,
      "x-csrf-token":rotatedCsrf,"content-type":"application/json","Idempotency-Key":"general-purchase-invoice-001"
    },body:JSON.stringify(generalPurchasePayload)});
    assert.equal(generalPurchaseResponse.status,201,await generalPurchaseResponse.clone().text());
    const generalPurchaseBody=await generalPurchaseResponse.json() as {invoice:{id:string;totalAmount:string;paidAmount:string;remainingAmount:string;status:string}};
    assert.equal(generalPurchaseBody.invoice.totalAmount,"63.00");
    assert.equal(generalPurchaseBody.invoice.paidAmount,"20.00");
    assert.equal(generalPurchaseBody.invoice.remainingAmount,"43.00");
    assert.equal(generalPurchaseBody.invoice.status,"part_paid");

    const genericInvoiceList=await fetch(genericInvoiceUrl+"?documentType=sale",{headers:{cookie:"__Host-boh_session="+sessionToken}});
    assert.equal(genericInvoiceList.status,200);
    const genericInvoiceListBody=await genericInvoiceList.json() as {items:Array<{id:string;invoice_number:string}>};
    assert.ok(genericInvoiceListBody.items.some(x=>x.id===generalSaleBody.invoice.id));

    const salePaymentUrl=genericInvoiceUrl+"/"+generalSaleBody.invoice.id+"/payments";
    const salePaymentPayload={paymentDate:"2026-12-03",amount:"23.50",paymentMode:"upi",referenceNumber:"UPI-SALE-SETTLE",notes:"Final sale settlement"};
    const salePaymentResponse=await fetch(salePaymentUrl,{method:"POST",headers:{
      cookie:"__Host-boh_session="+sessionToken+"; __Host-boh_csrf="+rotatedCsrf,
      "x-csrf-token":rotatedCsrf,"content-type":"application/json","Idempotency-Key":"general-sale-settlement-001"
    },body:JSON.stringify(salePaymentPayload)});
    assert.equal(salePaymentResponse.status,201,await salePaymentResponse.clone().text());
    const salePaymentBody=await salePaymentResponse.json() as {payment:{id:string;remainingAmount:string;status:string}};
    assert.equal(salePaymentBody.payment.remainingAmount,"0.00");
    assert.equal(salePaymentBody.payment.status,"paid");
    const salePaymentReplay=await fetch(salePaymentUrl,{method:"POST",headers:{
      cookie:"__Host-boh_session="+sessionToken+"; __Host-boh_csrf="+rotatedCsrf,
      "x-csrf-token":rotatedCsrf,"content-type":"application/json","Idempotency-Key":"general-sale-settlement-001"
    },body:JSON.stringify(salePaymentPayload)});
    assert.equal(salePaymentReplay.status,201);
    assert.deepEqual(await salePaymentReplay.json(),salePaymentBody);
    const purchasePaymentUrl=genericInvoiceUrl+"/"+generalPurchaseBody.invoice.id+"/payments";
    const purchasePaymentResponse=await fetch(purchasePaymentUrl,{method:"POST",headers:{
      cookie:"__Host-boh_session="+sessionToken+"; __Host-boh_csrf="+rotatedCsrf,
      "x-csrf-token":rotatedCsrf,"content-type":"application/json","Idempotency-Key":"general-purchase-settlement-001"
    },body:JSON.stringify({paymentDate:"2026-12-03",amount:"43.00",paymentMode:"bank",referenceNumber:"BANK-PUR-SETTLE",notes:"Final supplier settlement"})});
    assert.equal(purchasePaymentResponse.status,201,await purchasePaymentResponse.clone().text());
    const purchasePaymentBody=await purchasePaymentResponse.json() as {payment:{remainingAmount:string;status:string}};
    assert.equal(purchasePaymentBody.payment.remainingAmount,"0.00");
    assert.equal(purchasePaymentBody.payment.status,"paid");


    const saleLedger=await adminPool.query<{signed_amount:string}>(
      "SELECT signed_amount::text FROM public.party_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND source_type='invoice' AND source_id=$3",
      [tenantId,shopId,generalSaleBody.invoice.id]
    );
    assert.equal(saleLedger.rows[0]?.signed_amount,"73.50");
    const genericPurchaseLedger=await adminPool.query<{signed_amount:string}>(
      "SELECT signed_amount::text FROM public.party_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND source_type='invoice' AND source_id=$3",
      [tenantId,shopId,generalPurchaseBody.invoice.id]
    );
    assert.equal(genericPurchaseLedger.rows[0]?.signed_amount,"-63.00");
    const stockAfterInvoices=await adminPool.query<{quantity:string}>(
      "SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",
      [tenantId,shopId,itemCreatedBody.item.id,godownBody.godown.id]
    );
    assert.equal(Number(stockAfterInvoices.rows[0]?.quantity),Number(stockBeforeInvoices.rows[0]?.quantity)+0.5);

    const generalReportResponse=await fetch(baseUrl+"/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/reports/summary?from=2026-12-03&to=2026-12-03",{headers:{cookie:"__Host-boh_session="+sessionToken}});
    assert.equal(generalReportResponse.status,200,await generalReportResponse.clone().text());
    const generalReportBody=await generalReportResponse.json() as {invoiceTotals:Array<{document_type:string;total_amount:string}>;taxSummary:Array<{document_type:string;total_tax:string}>;paymentSummary:Array<{direction:string;amount:string}>;outstanding:Array<{party_id:string;balance:string}>;stockValuation:Array<{item_id:string;stock_value:string}>;profitAndLoss:{salesRevenue:string;purchaseAmount:string;costOfGoodsSold:string;grossProfit:string}};
    assert.ok(generalReportBody.invoiceTotals.some(x=>x.document_type==="sale"));
    assert.ok(generalReportBody.invoiceTotals.some(x=>x.document_type==="purchase"));
    assert.ok(generalReportBody.taxSummary.some(x=>x.document_type==="sale"));
    assert.ok(generalReportBody.paymentSummary.some(x=>x.direction==="received"));
    assert.ok(generalReportBody.paymentSummary.some(x=>x.direction==="paid"));
    assert.ok(generalReportBody.stockValuation.some(x=>x.item_id===itemCreatedBody.item.id));
    assert.ok(Number(generalReportBody.profitAndLoss.salesRevenue)>0);

    const financeUrl=baseUrl+"/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/transactions";
    const expensePayload={transactionDate:"2026-12-03",transactionType:"expense",category:"Utilities",amount:"125.50",paymentMode:"upi",notes:"Cloud finance integration"};
    const expenseResponse=await fetch(financeUrl,{method:"POST",headers:{
      cookie:"__Host-boh_session="+sessionToken+"; __Host-boh_csrf="+rotatedCsrf,
      "x-csrf-token":rotatedCsrf,"content-type":"application/json","Idempotency-Key":"general-expense-001"
    },body:JSON.stringify(expensePayload)});
    assert.equal(expenseResponse.status,201,await expenseResponse.clone().text());
    const expenseBody=await expenseResponse.json() as {transaction:{id:string;category:string;amount:string}};
    assert.equal(expenseBody.transaction.category,"Utilities");
    assert.equal(expenseBody.transaction.amount,"125.50");
    const expenseReplay=await fetch(financeUrl,{method:"POST",headers:{
      cookie:"__Host-boh_session="+sessionToken+"; __Host-boh_csrf="+rotatedCsrf,
      "x-csrf-token":rotatedCsrf,"content-type":"application/json","Idempotency-Key":"general-expense-001"
    },body:JSON.stringify(expensePayload)});
    assert.equal(expenseReplay.status,201);
    assert.deepEqual(await expenseReplay.json(),expenseBody);
    const financeList=await fetch(financeUrl+"?from=2026-12-03&to=2026-12-03&type=expense",{headers:{cookie:"__Host-boh_session="+sessionToken}});
    assert.equal(financeList.status,200);
    const financeListBody=await financeList.json() as {items:Array<{id:string}>};
    assert.ok(financeListBody.items.some(x=>x.id===expenseBody.transaction.id));

    const reportAfterFinance=await fetch(baseUrl+"/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/reports/summary?from=2026-12-03&to=2026-12-03",{headers:{cookie:"__Host-boh_session="+sessionToken}});
    assert.equal(reportAfterFinance.status,200,await reportAfterFinance.clone().text());
    const reportAfterFinanceBody=await reportAfterFinance.json() as {miscTransactions:Array<{transaction_type:string;category:string;amount:string}>;profitAndLoss:{expenses:string;netProfit:string}};
    assert.ok(reportAfterFinanceBody.miscTransactions.some(x=>x.transaction_type==="expense"&&x.category==="Utilities"));
    assert.equal(reportAfterFinanceBody.profitAndLoss.expenses,"125.50");




    await adminPool.query(
      "UPDATE public.shop_memberships SET role = 'cashier' " +
      "WHERE tenant_id = $1 AND shop_id = $2 AND user_id = $3",
      [tenantId, shopId, userId]
    );

    const authorizedShopContext = {
      userId,
      tenantId,
      shopId
    };
    const permittedSale = await withAuthorizedShopTransaction(
      cloudPool,
      authorizedShopContext,
      "sales.create",
      async client => {
        const result = await client.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM public.shop_memberships WHERE tenant_id=$1 AND shop_id=$2",
          [tenantId, shopId]
        );
        return Number(result.rows[0]?.count ?? 0);
      }
    );
    assert.equal(permittedSale, 1);

    await assert.rejects(
      withAuthorizedShopTransaction(
        cloudPool,
        authorizedShopContext,
        "sales.cancel_posted",
        async () => "must not run"
      ),
      CloudAuthorizationError
    );

    const rateBuckets = await adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM app_private.cloud_rate_limit_buckets"
    );
    assert.ok(Number(rateBuckets.rows[0]?.count ?? 0) >= 2);

    const logoutResponse = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: {
        ...commonHeaders,
        cookie: `__Host-boh_session=${sessionToken}; __Host-boh_csrf=${rotatedCsrf}`,
        "x-csrf-token": rotatedCsrf
      }
    });
    assert.equal(logoutResponse.status, 200);
    assert.deepEqual(await logoutResponse.json(), { authenticated: false });

    const revoked = await adminPool.query<{ revoked_at: Date | null }>(
      "SELECT revoked_at FROM public.app_sessions WHERE user_id = $1",
      [userId]
    );
    assert.ok(revoked.rows[0]?.revoked_at);
  } finally {
    server?.closeAllConnections();
    try {
      await adminPool.query(
      "DELETE FROM public.audit_logs WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    await adminPool.query(
      "DELETE FROM public.misc_transactions WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    );
    await adminPool.query(
      "DELETE FROM public.idempotency_keys WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    await adminPool.query("UPDATE public.restaurant_tables SET active_order_id=NULL WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.restaurant_order_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.restaurant_orders WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.restaurant_tables WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.service_warranty_claims WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.service_job_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.service_jobs WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.stock_movements WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.stock_balances WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.item_barcodes WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.party_ledger_entries WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.payment_allocations WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]);
    await adminPool.query("DELETE FROM public.payments WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]);
    await adminPool.query("DELETE FROM public.invoice_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.loyalty_ledger_entries WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.invoices WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.restaurant_tables WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_daily_closing_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_daily_closings WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_counter_sale_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_counter_sales WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_rate_card_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_rate_cards WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_purchase_charges WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_purchase_lines WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_purchase_receipts WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.item_batches WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.liquor_item_profiles WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.items WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query("DELETE FROM public.godowns WHERE tenant_id IN (SELECT id FROM public.tenants WHERE slug IN ($1,$2))", ["cloud-auth-tenant-integration","foreign-tenant-integration"]).catch(() => undefined);
    await adminPool.query(
      "DELETE FROM public.parties WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    await adminPool.query(
      "DELETE FROM public.business_profiles WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    await adminPool.query(
      "DELETE FROM public.shop_memberships WHERE user_id = " +
      "(SELECT id FROM public.app_users WHERE email = $1)",
      [email]
    );
    await adminPool.query(
      "DELETE FROM public.tenant_memberships WHERE user_id = " +
      "(SELECT id FROM public.app_users WHERE email = $1)",
      [email]
    );
    await adminPool.query(
      "DELETE FROM public.shops WHERE tenant_id IN " +
      "(SELECT id FROM public.tenants WHERE slug IN ($1, $2))",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    await adminPool.query(
      "DELETE FROM public.tenants WHERE slug IN ($1, $2)",
      ["cloud-auth-tenant-integration", "foreign-tenant-integration"]
    ).catch(() => undefined);
    } finally {
      if (server) {
        server.closeAllConnections();
        await new Promise<void>(resolve => server!.close(() => resolve()));
      }
      await runtimePgPool.end();
      await adminPool.query("DELETE FROM public.app_sessions WHERE user_id = (SELECT id FROM public.app_users WHERE username = $1)", [staffUsername]).catch(() => undefined);
      await adminPool.query("DELETE FROM public.shop_memberships WHERE user_id = (SELECT id FROM public.app_users WHERE username = $1)", [staffUsername]).catch(() => undefined);
      await adminPool.query("DELETE FROM public.tenant_memberships WHERE user_id = (SELECT id FROM public.app_users WHERE username = $1)", [staffUsername]).catch(() => undefined);
      await adminPool.query("DELETE FROM public.app_users WHERE username = $1", [staffUsername]).catch(() => undefined);
      await adminPool.query(
        "DELETE FROM public.app_sessions WHERE user_id = " +
        "(SELECT id FROM public.app_users WHERE email = $1)",
        [email]
      ).catch(() => undefined);
      await adminPool.query("DELETE FROM public.app_users WHERE email = $1", [email])
        .catch(() => undefined);
      await adminPool.end();
    }
  }
});