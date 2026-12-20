import { randomUUID } from "node:crypto";
import { randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgClient, CloudPgPool } from "./tenantTransaction.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONEY = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/;
const QTY = /^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/;
type DraftLine = { itemId: string; itemName: string; quantity: string; unit: string; unitPrice: string; portionLabel: string; modifiers: unknown[]; kitchenStation: string; notes: string };
function round2(value: number) { return Math.round((value + Number.EPSILON) * 100) / 100; }
function lineSignature(line: { itemId?: string; item_id?: string | null; itemName?: string; item_name_snapshot?: string; quantity: string; unit: string; unitPrice?: string; unit_price?: string; portionLabel?: string | null; portion_label?: string | null; modifiers: unknown; kitchenStation?: string | null; kitchen_station?: string | null; notes: string | null }) { return JSON.stringify([line.itemId ?? line.item_id,line.itemName ?? line.item_name_snapshot,Number(line.quantity),line.unit,Number(line.unitPrice ?? line.unit_price),line.portionLabel ?? line.portion_label,line.modifiers,line.kitchenStation ?? line.kitchen_station,line.notes]); }
export function parseRestaurantDraftLines(input: unknown): DraftLine[] | null {
  if (!Array.isArray(input) || input.length < 1 || input.length > 150) return null;
  const lines: DraftLine[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const v = raw as Record<string, unknown>;
    const itemId = String(v.itemId ?? "");
    const itemName = typeof v.itemName === "string" ? v.itemName.trim() : "";
    const quantity = String(v.quantity ?? "");
    const unit = typeof v.unit === "string" ? v.unit.trim() : "";
    const unitPrice = String(v.unitPrice ?? "");
    const portionLabel = typeof v.portionLabel === "string" ? v.portionLabel.trim() : "";
    const kitchenStation = typeof v.kitchenStation === "string" ? v.kitchenStation.trim() : "";
    const notes = typeof v.notes === "string" ? v.notes.trim() : "";
    const modifiers = Array.isArray(v.modifiers) ? v.modifiers : [];
    if (!UUID.test(itemId) || !itemName || itemName.length > 200 || !QTY.test(quantity) || Number(quantity) <= 0 ||
      !unit || unit.length > 20 || !MONEY.test(unitPrice) || portionLabel.length > 60 ||
      kitchenStation.length > 80 || notes.length > 500 || modifiers.length > 20) return null;
    lines.push({ itemId, itemName, quantity, unit, unitPrice, portionLabel, modifiers, kitchenStation, notes });
  }
  return lines;
}
export function calculateRestaurantDraftTotals(lines: DraftLine[]) {
  const subtotal = round2(lines.reduce((sum, line) => sum + Number(line.quantity) * Number(line.unitPrice), 0));
  return { subtotal: subtotal.toFixed(2), total: subtotal.toFixed(2) };
}
async function isRestaurantShop(client: CloudPgClient, tenantId: string, shopId: string) {
  const result = await client.query<{ business_type: string }>("SELECT business_type FROM public.shops WHERE tenant_id=$1 AND id=$2", [tenantId, shopId]);
  return result.rows[0]?.business_type === "restaurant";
}

export function createRestaurantRouter(pool: CloudPgPool, sessionMiddleware: RequestHandler = createCloudSessionMiddleware(pool)) {
  const router = Router();

  // Public Guest Table Digital Menu (Strictly tenant & shop isolated)
  router.get("/tenants/:tenantId/shops/:shopId/public/table-menu", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      const tableParam = String(req.query.tableId || req.query.table || "").trim();
      if (!UUID.test(tenantId) || !UUID.test(shopId) || !tableParam) {
        res.status(400).json({ error: "Valid tenant, shop and table identifiers are required." });
        return;
      }
      const client = await pool.connect();
      try {
        const shopRes = await client.query<{ name: string; display_name: string | null }>(
          "SELECT s.name, bp.display_name FROM public.shops s LEFT JOIN public.business_profiles bp ON bp.tenant_id = s.tenant_id AND bp.shop_id = s.id WHERE s.tenant_id = $1 AND s.id = $2 AND s.business_type = 'restaurant'",
          [tenantId, shopId]
        );
        if (shopRes.rows.length === 0) {
          res.status(404).json({ error: "Restaurant shop not found." });
          return;
        }
        const restaurantName = shopRes.rows[0].display_name || shopRes.rows[0].name || "Restaurant & Cafe";

        const tableRes = await client.query<{
          id: string;
          table_number: string;
          section: string | null;
          capacity: number;
          status: string;
          active_order_id: string | null;
        }>(
          "SELECT id, table_number, section, capacity, status, active_order_id FROM public.restaurant_tables WHERE tenant_id = $1 AND shop_id = $2 AND (id::text = $3 OR table_number ILIKE $3)",
          [tenantId, shopId, tableParam]
        );
        if (tableRes.rows.length === 0) {
          res.status(404).json({ error: "Table not found." });
          return;
        }
        const table = tableRes.rows[0];

        // STRICT TENANT & SHOP ISOLATION:
        // Only return dishes belonging strictly to this hotel/tenant & shop!
        const dishesRes = await client.query<{
          id: string;
          name: string;
          category: string | null;
          sale_price: string;
          dietary_type: string | null;
          base_unit: string;
        }>(
          "SELECT id, name, category, sale_price::text, dietary_type, base_unit FROM public.items WHERE tenant_id = $1 AND shop_id = $2 AND is_available = true ORDER BY category NULLS LAST, name ASC",
          [tenantId, shopId]
        );

        res.setHeader("Cache-Control", "no-store");
        res.json({
          success: true,
          restaurant: { name: restaurantName },
          table: {
            id: table.id,
            tableNumber: table.table_number,
            section: table.section || "Main Dining",
            status: table.status,
            currentOrderTotal: 0
          },
          dishes: dishesRes.rows.map((d) => ({
            id: d.id,
            name: d.name,
            category: d.category || "General",
            salePrice: Number(d.sale_price) || 0,
            dietaryType: d.dietary_type || "veg",
            unit: d.base_unit || "plate"
          }))
        });
      } finally {
        client.release();
      }
    } catch (error) {
      next(error);
    }
  });

  router.use(sessionMiddleware);

  router.post("/tenants/:tenantId/shops/:shopId/restaurant/tables", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      const body = req.body as Record<string, unknown> | null;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      const tableNumber = typeof body?.tableNumber === "string" ? body.tableNumber.trim() : "";
      const section = typeof body?.section === "string" ? body.section.trim() : "";
      const capacity = Number(body?.capacity ?? 2);
      if (!tableNumber || tableNumber.length > 40 || section.length > 80 || !Number.isSafeInteger(capacity) || capacity < 1 || capacity > 100) {
        res.status(400).json({ error: "Table number, section and capacity must be valid." }); return;
      }
      const result = await withAuthorizedShopTransaction(pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "restaurant.order.manage", async client => {
        if (!await isRestaurantShop(client, tenantId, shopId)) return { status: 404, body: { error: "Restaurant workflows are available only for Restaurant mode." } };
        const inserted = await client.query<{ id: string; table_number: string; section: string | null; capacity: number; status: string; version: number }>("INSERT INTO public.restaurant_tables(tenant_id,shop_id,table_number,section,capacity) VALUES($1,$2,$3,$4,$5) RETURNING id,table_number,section,capacity,status,version", [tenantId, shopId, tableNumber, section || null, capacity]);
        const table = inserted.rows[0];
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'restaurant.table.created','restaurant_table',$4,$5::jsonb,$6)", [tenantId, shopId, String(res.locals.cloudUserId), table.id, JSON.stringify(table), randomUUID()]);
        return { status: 201, body: { table } };
      });
      res.setHeader("Cache-Control", "no-store"); res.status(result.status).json(result.body);
    } catch (error) { if ((error as { code?: string }).code === "23505") { res.status(409).json({ error: "A table with this number already exists." }); return; } next(error); }
  });

  router.patch("/tenants/:tenantId/shops/:shopId/restaurant/tables/:tableId", async (req, res, next) => {
    try {
      const { tenantId, shopId, tableId } = req.params;
      const body = req.body as Record<string, unknown> | null;
      if (![tenantId, shopId, tableId].every(v => UUID.test(v))) { res.status(400).json({ error: "Valid tenant, shop and table IDs are required." }); return; }
      const status = String(body?.status ?? "");
      if (!["available","reserved","cleaning"].includes(status)) { res.status(400).json({ error: "Table status must be available, reserved or cleaning." }); return; }
      const result = await withAuthorizedShopTransaction(pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "restaurant.order.manage", async client => {
        if (!await isRestaurantShop(client, tenantId, shopId)) return { status: 404, body: { error: "Restaurant workflows are available only for Restaurant mode." } };
        const updated = await client.query("UPDATE public.restaurant_tables SET status=$4,version=version+1,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND active_order_id IS NULL RETURNING id,table_number,section,capacity,status,version", [tenantId, shopId, tableId, status]);
        if (!updated.rows[0]) return { status: 409, body: { error: "Table was not found or has an active order. Close the order before changing its status." } };
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'restaurant.table.status_changed','restaurant_table',$4,$5::jsonb,$6)", [tenantId, shopId, String(res.locals.cloudUserId), tableId, JSON.stringify(updated.rows[0]), randomUUID()]);
        return { status: 200, body: { table: updated.rows[0] } };
      });
      res.setHeader("Cache-Control", "no-store"); res.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.get("/tenants/:tenantId/shops/:shopId/restaurant/tables", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      const result = await withAuthorizedShopTransaction(pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "restaurant.order.manage", async client => {
        if (!await isRestaurantShop(client, tenantId, shopId)) return { status: 404, body: { error: "Restaurant workflows are available only for Restaurant mode." } };
        const mode = await client.query<{ business_type: string }>("SELECT business_type FROM public.shops WHERE tenant_id=$1 AND id=$2", [tenantId, shopId]);
        if (mode.rows[0]?.business_type !== "restaurant") return { status: 404, body: { error: "Restaurant workflows are available only for Restaurant mode." } };
        const rows = await client.query("SELECT t.id,t.table_number,t.section,t.capacity,t.status,t.version,t.active_order_id,o.order_number,o.customer_name_snapshot,o.total_amount::text,o.version AS order_version FROM public.restaurant_tables t LEFT JOIN public.restaurant_orders o ON o.tenant_id=t.tenant_id AND o.shop_id=t.shop_id AND o.id=t.active_order_id WHERE t.tenant_id=$1 AND t.shop_id=$2 ORDER BY t.section NULLS FIRST,t.table_number", [tenantId, shopId]);
        return { status: 200, body: { items: rows.rows } };
      });
      res.setHeader("Cache-Control", "no-store"); res.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.get("/tenants/:tenantId/shops/:shopId/restaurant/orders/:orderId", async (req, res, next) => {
    try {
      const { tenantId, shopId, orderId } = req.params;
      if (![tenantId, shopId, orderId].every(v => UUID.test(v))) { res.status(400).json({ error: "Valid tenant, shop and order IDs are required." }); return; }
      const result = await withAuthorizedShopTransaction(pool, { userId: String(res.locals.cloudUserId), tenantId, shopId }, "restaurant.order.manage", async client => {
        if (!await isRestaurantShop(client, tenantId, shopId)) return { status: 404, body: { error: "Restaurant workflows are available only for Restaurant mode." } };
        const order = await client.query("SELECT id,table_id,order_number,order_type,status,customer_party_id,customer_name_snapshot,notes,notes_snapshot,extra_charges,subtotal::text,total_amount::text,version,draft_snapshot,legacy_invoice_number FROM public.restaurant_orders WHERE tenant_id=$1 AND shop_id=$2 AND id=$3", [tenantId, shopId, orderId]);
        if (!order.rows[0]) return { status: 404, body: { error: "Restaurant order was not found." } };
        const lines = await client.query("SELECT id,line_number,item_id,item_name_snapshot,quantity::text,unit,unit_price::text,portion_label,modifiers,kitchen_station,line_status,notes FROM public.restaurant_order_lines WHERE tenant_id=$1 AND shop_id=$2 AND order_id=$3 ORDER BY line_number", [tenantId, shopId, orderId]);
        return { status: 200, body: { order: order.rows[0], lines: lines.rows } };
      });
      res.setHeader("Cache-Control", "no-store"); res.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.put("/tenants/:tenantId/shops/:shopId/restaurant/tables/:tableId/order", async (req, res, next) => {
    try {
      const { tenantId, shopId, tableId } = req.params;
      const body = req.body as Record<string, unknown> | null;
      if (![tenantId, shopId, tableId].every(v => UUID.test(v))) { res.status(400).json({ error: "Valid tenant, shop and table IDs are required." }); return; }
      if (!body || typeof body !== "object" || Array.isArray(body)) { res.status(400).json({ error: "An order draft is required." }); return; }
      const allowed = new Set(["orderId","expectedVersion","orderNumber","orderType","customerPartyId","customerName","notes","lines"]);
      if (Object.keys(body).some(k => !allowed.has(k))) { res.status(400).json({ error: "Order contains unsupported properties." }); return; }
      const expectedVersion = Number(body.expectedVersion);
      const orderId = body.orderId == null || body.orderId === "" ? null : String(body.orderId);
      const orderNumber = typeof body.orderNumber === "string" ? body.orderNumber.trim() : "";
      const orderType = String(body.orderType ?? "dine_in");
      const customerPartyId = body.customerPartyId == null || body.customerPartyId === "" ? null : String(body.customerPartyId);
      const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
      const notes = typeof body.notes === "string" ? body.notes.trim() : "";
      const lines = parseRestaurantDraftLines(body.lines);
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || (orderId && !UUID.test(orderId)) ||
        !orderNumber || orderNumber.length > 80 || !["dine_in","takeaway","delivery"].includes(orderType) ||
        (customerPartyId && !UUID.test(customerPartyId)) || customerName.length > 200 || notes.length > 2000 || !lines) {
        res.status(400).json({ error: "Order number, version, order type and valid cart lines are required." }); return;
      }
      const { subtotal, total } = calculateRestaurantDraftTotals(lines);
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(pool, { userId, tenantId, shopId }, "restaurant.order.manage", async client => {
        if (!await isRestaurantShop(client, tenantId, shopId)) return { status: 404, body: { error: "Restaurant workflows are available only for Restaurant mode." } };
        const table = await client.query<{ id: string; status: string; active_order_id: string | null; version: number }>("SELECT id,status,active_order_id,version FROM public.restaurant_tables WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE", [tenantId, shopId, tableId]);
        if (!table.rows[0]) return { status: 404, body: { error: "Table was not found." } };
        const itemIds = [...new Set(lines.map(line => line.itemId))];
        const catalog = await client.query<{ id: string; name: string; base_unit: string }>("SELECT id,name,base_unit FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=ANY($3::uuid[]) AND is_active=true AND is_available=true", [tenantId, shopId, itemIds]);
        const catalogById = new Map(catalog.rows.map(item => [item.id, item]));
        if (catalogById.size !== itemIds.length) return { status: 409, body: { error: "One or more menu items are inactive or unavailable." } };
        if (lines.some(line => catalogById.get(line.itemId)?.name !== line.itemName || catalogById.get(line.itemId)?.base_unit !== line.unit)) return { status: 400, body: { error: "Menu item name and unit must match the current product master." } };
        let savedId = orderId;
        let nextVersion = 1;
        let previousStatus = new Map<string, string>();
        if (savedId) {
          const locked = await client.query<{ version: number; status: string }>("SELECT version,status FROM public.restaurant_orders WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND table_id=$4 FOR UPDATE", [tenantId, shopId, savedId, tableId]);
          if (!locked.rows[0]) return { status: 404, body: { error: "Order was not found for this table." } };
          if (locked.rows[0].status !== "open" && locked.rows[0].status !== "submitted") return { status: 409, body: { error: "This order is already closed." } };
          if (locked.rows[0].version !== expectedVersion) return { status: 409, body: { error: "This order changed on another device. Reload it before saving.", currentVersion: locked.rows[0].version } };
          nextVersion = locked.rows[0].version + 1;
          await client.query("UPDATE public.restaurant_orders SET customer_party_id=$4,customer_name_snapshot=$5,notes=$6,notes_snapshot=$6,subtotal=$7,total_amount=$8,version=$9,draft_snapshot=$10::jsonb,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3", [tenantId, shopId, savedId, customerPartyId, customerName, notes, subtotal, total, nextVersion, JSON.stringify({ lines, customerPartyId, customerName, notes })]);
          const previousLines = await client.query<{ item_id: string | null; item_name_snapshot: string; quantity: string; unit: string; unit_price: string; portion_label: string | null; modifiers: unknown; kitchen_station: string | null; line_status: string; notes: string | null }>("SELECT item_id,item_name_snapshot,quantity::text,unit,unit_price::text,portion_label,modifiers,kitchen_station,line_status,notes FROM public.restaurant_order_lines WHERE tenant_id=$1 AND shop_id=$2 AND order_id=$3 ORDER BY line_number", [tenantId, shopId, savedId]);
          previousStatus = new Map(previousLines.rows.map(line => [lineSignature(line), line.line_status]));
          await client.query("DELETE FROM public.restaurant_order_lines WHERE tenant_id=$1 AND shop_id=$2 AND order_id=$3", [tenantId, shopId, savedId]);
        } else {
          if (expectedVersion !== 0 || table.rows[0].active_order_id) return { status: 409, body: { error: "This table already has an active order. Reopen that order instead." } };
          const created = await client.query<{ id: string }>("INSERT INTO public.restaurant_orders(tenant_id,shop_id,table_id,order_number,order_type,status,customer_party_id,customer_name_snapshot,notes,notes_snapshot,subtotal,total_amount,version,draft_snapshot,created_by) VALUES($1,$2,$3,$4,$5,'open',$6,$7,$8,$8,$9,$10,1,$11::jsonb,$12) RETURNING id", [tenantId, shopId, tableId, orderNumber, orderType, customerPartyId, customerName, notes, subtotal, total, JSON.stringify({ lines, customerPartyId, customerName, notes }), userId]);
          savedId = created.rows[0]?.id ?? null;
          if (!savedId) throw new Error("Order could not be created.");
          await client.query("UPDATE public.restaurant_tables SET status='occupied',active_order_id=$4,version=version+1,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3", [tenantId, shopId, tableId, savedId]);
        }
        if (!savedId) throw new Error("Order ID is missing.");
        const startLine = await client.query<{ next_line: number }>("SELECT COALESCE(max(line_number),0)::int+1 AS next_line FROM public.restaurant_order_lines WHERE tenant_id=$1 AND shop_id=$2 AND order_id=$3", [tenantId, shopId, savedId]);
        let lineNumber = startLine.rows[0]?.next_line ?? 1;
        for (const line of lines) {
          const lineStatus = previousStatus.get(lineSignature(line)) ?? "pending";
          await client.query("INSERT INTO public.restaurant_order_lines(tenant_id,shop_id,order_id,line_number,item_id,item_name_snapshot,quantity,unit,unit_price,portion_label,modifiers,kitchen_station,line_status,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14)", [tenantId, shopId, savedId, lineNumber++, line.itemId, line.itemName, line.quantity, line.unit, line.unitPrice, line.portionLabel || null, JSON.stringify(line.modifiers), line.kitchenStation || null, lineStatus, line.notes]);
        }
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'restaurant.order.saved','restaurant_order',$4,$5::jsonb,$6)", [tenantId, shopId, userId, savedId, JSON.stringify({ version: nextVersion, total, lineCount: lines.length }), randomUUID()]);
        return { status: 200, body: { orderId: savedId, orderNumber, version: nextVersion, subtotal, total, lines } };
      });
      res.setHeader("Cache-Control", "no-store"); res.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.post("/tenants/:tenantId/shops/:shopId/restaurant/orders/:orderId/kot", async (req, res, next) => {
    try {
      const { tenantId, shopId, orderId } = req.params;
      if (![tenantId, shopId, orderId].every(v => UUID.test(v))) { res.status(400).json({ error: "Valid tenant, shop and order IDs are required." }); return; }
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(pool, { userId, tenantId, shopId }, "restaurant.kot.manage", async client => {
        if (!await isRestaurantShop(client, tenantId, shopId)) return { status: 404, body: { error: "Restaurant workflows are available only for Restaurant mode." } };
        const order = await client.query<{ status: string; version: number }>("SELECT status,version FROM public.restaurant_orders WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE", [tenantId, shopId, orderId]);
        if (!order.rows[0]) return { status: 404, body: { error: "Order was not found." } };
        if (!["open","submitted"].includes(order.rows[0].status)) return { status: 409, body: { error: "Closed orders cannot be sent to kitchen." } };
        const changed = await client.query("UPDATE public.restaurant_order_lines SET line_status='sent_to_kitchen' WHERE tenant_id=$1 AND shop_id=$2 AND order_id=$3 AND line_status='pending' RETURNING id,line_number,item_name_snapshot,quantity::text,unit,portion_label,modifiers,kitchen_station,notes", [tenantId, shopId, orderId]);
        if (!changed.rowCount) return { status: 409, body: { error: "There are no new items waiting for KOT." } };
        await client.query("UPDATE public.restaurant_orders SET status='submitted',version=version+1,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3", [tenantId, shopId, orderId]);
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'restaurant.kot.sent','restaurant_order',$4,$5::jsonb,$6)", [tenantId, shopId, userId, orderId, JSON.stringify({ lines: changed.rows }), randomUUID()]);
        return { status: 200, body: { sent: changed.rows.length, lines: changed.rows } };
      });
      res.setHeader("Cache-Control", "no-store"); res.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  // Kitchen progress is versioned and audited so connected terminals cannot silently overwrite order state.
  router.patch("/tenants/:tenantId/shops/:shopId/restaurant/orders/:orderId/lines/:lineId/kitchen-status", async (req, res, next) => {
    try {
      const { tenantId, shopId, orderId, lineId } = req.params;
      if (![tenantId, shopId, orderId, lineId].every(v => UUID.test(v))) { res.status(400).json({ error: "Valid tenant, shop, order and line IDs are required." }); return; }
      const status = String((req.body as Record<string, unknown> | null)?.status ?? "");
      if (!["prepared", "served", "cancelled"].includes(status)) { res.status(400).json({ error: "Kitchen status must be prepared, served or cancelled." }); return; }
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(pool, { userId, tenantId, shopId }, "restaurant.kot.manage", async client => {
        if (!await isRestaurantShop(client, tenantId, shopId)) return { status: 404, body: { error: "Restaurant workflows are available only for Restaurant mode." } };
        const order = await client.query<{ status: string; version: number }>("SELECT status,version FROM public.restaurant_orders WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE", [tenantId, shopId, orderId]);
        if (!order.rows[0]) return { status: 404, body: { error: "Restaurant order was not found." } };
        if (!["open", "submitted"].includes(order.rows[0].status)) return { status: 409, body: { error: "Closed orders cannot be changed in the kitchen." } };
        const line = await client.query<{ id: string; line_status: string; item_name_snapshot: string; quantity: string; unit: string }>("SELECT id,line_status,item_name_snapshot,quantity::text,unit FROM public.restaurant_order_lines WHERE tenant_id=$1 AND shop_id=$2 AND order_id=$3 AND id=$4 FOR UPDATE", [tenantId, shopId, orderId, lineId]);
        if (!line.rows[0]) return { status: 404, body: { error: "Kitchen order line was not found." } };
        const current = line.rows[0].line_status;
        const allowed = status === "prepared" ? current === "sent_to_kitchen" : status === "served" ? current === "prepared" : current === "pending" || current === "sent_to_kitchen";
        if (!allowed) return { status: 409, body: { error: "Invalid kitchen status transition from " + current + " to " + status + "." } };
        const updated = await client.query<{ id: string; line_status: string }>("UPDATE public.restaurant_order_lines SET line_status=$5 WHERE tenant_id=$1 AND shop_id=$2 AND order_id=$3 AND id=$4 RETURNING id,line_status", [tenantId, shopId, orderId, lineId, status]);
        const version = order.rows[0].version + 1;
        await client.query("UPDATE public.restaurant_orders SET version=$4,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3", [tenantId, shopId, orderId, version]);
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'restaurant.kitchen.status_changed','restaurant_order_line',$4,$5::jsonb,$6::jsonb,$7)", [tenantId, shopId, userId, lineId, JSON.stringify({ lineStatus: current }), JSON.stringify({ lineStatus: status, orderId, version }), randomUUID()]);
        return { status: 200, body: { line: updated.rows[0], orderVersion: version } };
      });
      res.setHeader("Cache-Control", "no-store"); res.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });

  router.post("/tenants/:tenantId/shops/:shopId/restaurant/orders/:orderId/checkout", async (req, res, next) => {
    try {
      const { tenantId, shopId, orderId } = req.params;
      const body = req.body as Record<string, unknown> | null;
      if (![tenantId, shopId, orderId].every(v => UUID.test(v))) { res.status(400).json({ error: "Valid tenant, shop and order IDs are required." }); return; }
      const invoiceNumber = typeof body?.invoiceNumber === "string" ? body.invoiceNumber.trim() : "";
      const invoiceDate = typeof body?.invoiceDate === "string" ? body.invoiceDate : "";
      if (!invoiceNumber || invoiceNumber.length > 80 || !/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate) || Number.isNaN(Date.parse(invoiceDate + "T00:00:00Z"))) { res.status(400).json({ error: "A valid invoice number and date are required." }); return; }
      const userId = String(res.locals.cloudUserId);
      const result = await withAuthorizedShopTransaction(pool, { userId, tenantId, shopId }, "sales.create", async client => {
        if (!await isRestaurantShop(client, tenantId, shopId)) return { status: 404, body: { error: "Restaurant workflows are available only for Restaurant mode." } };
        const orderResult = await client.query<{ id: string; table_id: string | null; order_number: string; order_type: string; status: string; customer_party_id: string | null; customer_name_snapshot: string | null; subtotal: string; version: number; invoice_id: string | null }>("SELECT id,table_id,order_number,order_type,status,customer_party_id,customer_name_snapshot,subtotal::text,version,invoice_id FROM public.restaurant_orders WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE", [tenantId, shopId, orderId]);
        const order = orderResult.rows[0];
        if (!order) return { status: 404, body: { error: "Order was not found." } };
        if (order.invoice_id) return { status: 200, body: { invoiceId: order.invoice_id, alreadyCheckedOut: true } };
        if (!["open","submitted"].includes(order.status)) return { status: 409, body: { error: "Order cannot be checked out in its current state." } };
        const lines = await client.query<{ item_id: string | null; item_name_snapshot: string; quantity: string; unit: string; unit_price: string; line_number: number; notes: string | null }>("SELECT item_id,item_name_snapshot,quantity::text,unit,unit_price::text,line_number,notes FROM public.restaurant_order_lines WHERE tenant_id=$1 AND shop_id=$2 AND order_id=$3 AND line_status<>'cancelled' ORDER BY line_number", [tenantId, shopId, orderId]);
        if (!lines.rows.length) return { status: 409, body: { error: "An empty order cannot be checked out." } };
        const amounts = lines.rows.map(line => ({ ...line, amount: round2(Number(line.quantity) * Number(line.unit_price)) }));
        const subtotal = round2(amounts.reduce((sum, line) => sum + line.amount, 0));
        const taxRows = await client.query<{ item_id: string; hsn: string; gst_rate: string; track_stock: boolean; purchase_price: string; base_unit: string }>("SELECT id AS item_id,hsn,gst_rate::text,track_stock,purchase_price::text,base_unit FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=ANY($3::uuid[]) AND is_active=true", [tenantId, shopId, amounts.map(x => x.item_id).filter(Boolean)]);
        const taxMap = new Map(taxRows.rows.map(row => [row.item_id, row]));
        if (taxMap.size !== new Set(amounts.map(x => x.item_id).filter(Boolean)).size) return { status: 409, body: { error: "An item in this order is no longer active in this shop." } };
        const partyState = order.customer_party_id ? await client.query<{ state: string }>("SELECT state FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3", [tenantId, shopId, order.customer_party_id]) : { rows: [] as { state: string }[] };
        const shopState = await client.query<{ state: string; gstin: string }>("SELECT state,gstin FROM public.business_profiles WHERE tenant_id=$1 AND shop_id=$2", [tenantId, shopId]);
        const gstEnabled = Boolean(shopState.rows[0]?.gstin?.trim());
        const sameState = (shopState.rows[0]?.state ?? "").trim().toLowerCase() === (partyState.rows[0]?.state ?? shopState.rows[0]?.state ?? "").trim().toLowerCase();
        const taxDetails = amounts.map(line => { const item = line.item_id ? taxMap.get(line.item_id) : undefined; const rate = gstEnabled ? Number(item?.gst_rate ?? 0) : 0; const tax = round2(line.amount * rate / 100); const cgst = sameState ? round2(tax / 2) : 0; const sgst = sameState ? round2(tax - cgst) : 0; const igst = sameState ? 0 : tax; return { ...line, hsn: item?.hsn ?? "", rate, tax, cgst, sgst, igst, total: round2(line.amount + tax), item }; });
        const taxTotal = round2(taxDetails.reduce((sum, line) => sum + line.tax, 0));
        const cgstTotal = round2(taxDetails.reduce((sum, line) => sum + line.cgst, 0));
        const sgstTotal = round2(taxDetails.reduce((sum, line) => sum + line.sgst, 0));
        const igstTotal = round2(taxDetails.reduce((sum, line) => sum + line.igst, 0));
        const total = round2(subtotal + taxTotal);
        const required = new Map<string, number>();
        for (const line of taxDetails) if (line.item?.track_stock) required.set(line.item_id!, (required.get(line.item_id!) ?? 0) + Number(line.quantity));
        let godownId: string | null = null;
        if (required.size) {
          const godown = await client.query<{ id: string }>("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND is_default=true LIMIT 1", [tenantId, shopId]);
          godownId = godown.rows[0]?.id ?? null;
          if (!godownId) return { status: 409, body: { error: "Set a default stock location before checking out stock-tracked restaurant items." } };
          for (const [itemId, quantity] of required) {
            const balance = await client.query<{ quantity: string }>("SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL FOR UPDATE", [tenantId, shopId, itemId, godownId]);
            if (Number(balance.rows[0]?.quantity ?? 0) < quantity) return { status: 409, body: { error: "Insufficient stock for " + (taxMap.get(itemId)?.item_id ?? "a restaurant item") + "." } };
          }
        }
        const invoice = await client.query<{ id: string }>("INSERT INTO public.invoices(tenant_id,shop_id,invoice_number,document_type,document_date,party_id,party_name_snapshot,subtotal,tax_total,cgst_total,sgst_total,igst_total,total_amount,paid_amount,remaining_amount,status,payment_type,billing_mode,notes,table_id,order_type,created_by,posted_at) VALUES($1,$2,$3,'sale',$4,$5,$6,$7,$8,$9,$10,$11,$12,0,$12,'posted','unpaid',$13,$14,$15,$16,$17,now()) RETURNING id", [tenantId, shopId, invoiceNumber, invoiceDate, order.customer_party_id, order.customer_name_snapshot ?? "", subtotal, taxTotal, cgstTotal, sgstTotal, igstTotal, total, gstEnabled ? "gst" : "non_gst", "Restaurant order " + order.order_number, order.table_id, order.order_type, userId]);
        const invoiceId = invoice.rows[0]?.id;
        if (!invoiceId) throw new Error("Invoice could not be created.");
        for (let index = 0; index < taxDetails.length; index++) {
          const line = taxDetails[index];
          const cgst = round2(line.tax / 2), sgst = round2(line.tax - cgst);
          const insertedLine = await client.query<{ id: string }>("INSERT INTO public.invoice_lines(tenant_id,shop_id,invoice_id,line_number,item_id,item_name_snapshot,hsn_snapshot,quantity,unit,unit_price,discount_amount,gst_rate,amount_before_tax,tax_amount,cgst_amount,sgst_amount,igst_amount,total_amount,extra_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,$11,$12,$13,$14,$15,$16,$17,$18::jsonb) RETURNING id", [tenantId, shopId, invoiceId, index + 1, line.item_id, line.item_name_snapshot, line.hsn, line.quantity, line.unit, line.unit_price, line.rate, line.amount, line.tax, line.cgst, line.sgst, line.igst, line.total, JSON.stringify({ restaurantOrderId: orderId, sourceLineNumber: line.line_number, notes: line.notes })]);
          const invoiceLineId = insertedLine.rows[0]?.id;
          if (!invoiceLineId) throw new Error("Restaurant invoice line could not be created.");
          if (line.item?.track_stock && godownId && line.item_id) {
            await client.query("UPDATE public.stock_balances SET quantity=quantity-$5,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL", [tenantId, shopId, line.item_id, godownId, line.quantity]);
            await client.query("INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,source_line_id,unit_cost,occurred_at,actor_user_id,reason) VALUES($1,$2,$3,$4,NULL,'sale',$5,$6,'invoice',$7,$8,$9,now(),$10,'Restaurant checkout')", [tenantId, shopId, line.item_id, godownId, (-Number(line.quantity)).toFixed(3), line.item.base_unit, invoiceId, invoiceLineId, line.item.purchase_price, userId]);
          }
        }
        if (order.customer_party_id) {
          await client.query("INSERT INTO public.party_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,debit_amount,credit_amount,signed_amount,source_type,source_id,description,actor_user_id) VALUES($1,$2,$3,$4,'sale_invoice',$5,0,$5,'invoice',$6,$7,$8)", [tenantId, shopId, order.customer_party_id, invoiceDate, total.toFixed(2), invoiceId, "Restaurant invoice " + invoiceNumber, userId]);
        }
        await client.query("UPDATE public.restaurant_orders SET status='billed',invoice_id=$4,legacy_invoice_number=$5,closed_at=now(),version=version+1,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3", [tenantId, shopId, orderId, invoiceId, invoiceNumber]);
        if (order.table_id) await client.query("UPDATE public.restaurant_tables SET status='available',active_order_id=NULL,version=version+1,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND active_order_id=$4", [tenantId, shopId, order.table_id, orderId]);
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'restaurant.order.checked_out','restaurant_order',$4,$5::jsonb,$6)", [tenantId, shopId, userId, orderId, JSON.stringify({ invoiceId, invoiceNumber, total }), randomUUID()]);
        return { status: 201, body: { invoiceId, invoiceNumber, subtotal: subtotal.toFixed(2), taxTotal: taxTotal.toFixed(2), total: total.toFixed(2) } };
      });
      res.setHeader("Cache-Control", "no-store"); res.status(result.status).json(result.body);
    } catch (error) { next(error); }
  });
  return router;
}
