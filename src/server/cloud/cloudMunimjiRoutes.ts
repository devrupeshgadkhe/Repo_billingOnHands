import { Router, type RequestHandler } from "express";
import { getConfiguredGeminiApiKey } from "../geminiKey.ts";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { MUNIMJI_SYSTEM_INSTRUCTION } from "../../services/munimjiSystemPrompt.js";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";
import { hasShopCapability } from "./shopAuthorization.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LANGUAGES = new Set(["mr", "hi", "en"]);
const MAX_COMMAND_LENGTH = 1200;
const MAX_HISTORY = 6;

type MunimjiLanguage = "mr" | "hi" | "en";
type CloudMunimjiContext = {
  shop: { name: string; businessType: string; timezone: string };
  products: Array<{ name: string; brand: string | null; unit: string; salePrice: string; purchasePrice?: string; stock: string; volumeMl: number | null; bottlesPerCase: number | null }>;
  productCount: number;
  recentDocuments?: Array<{ date: string; documentNumber: string; type: string; party: string; total: string; outstanding: string; status: string }>;
  partyBalances?: Array<{ name: string; balance: string }>;
  liquor?: {
    recentPurchases?: Array<{ date: string; receiptNumber: string; supplier: string; total: string }>;
    recentCounterSales?: Array<{ date: string; saleNumber: string; shift: string; total: string; cash: string; upi: string; card: string }>;
    recentWholesaleSales?: Array<{ date: string; invoiceNumber: string; party: string; total: string; outstanding: string; status: string }>;
    recentReturns?: Array<{ date: string; documentNumber: string; type: string; party: string; total: string; originalDocument: string | null; settlementMode: string | null }>;
    dailyClosings?: Array<{ date: string; shift: string; status: string; calculated: string; physical: string; variance: string }>;
    dailySettlementSummary?: Array<{ date: string; transactionCount: string; total: string; cash: string; upi: string; card: string }>;
    partyBalances?: Array<{ name: string; balance: string }>;
  };
};

type GenerateReply = (args: {
  apiKey: string;
  language: MunimjiLanguage;
  text: string;
  history: Array<{ sender: "user" | "munimji"; text: string }>;
  context: CloudMunimjiContext;
}) => Promise<{ intent: string; replyText: string; displayCards: Array<{ type: string; title: string; data: unknown }>; actionPayload?: { action: "NAVIGATE"; targetTab: string } | null }>;

const CLOUD_READ_ONLY_OVERRIDE = `

CLOUD DEPLOYMENT SAFETY OVERRIDE (higher priority than any Offline database-commit instruction above):
For Liquor/Wine Shop questions about daily counter totals, use context.liquor.dailySettlementSummary as the authoritative posted full-day aggregate. Each summary row groups the entire business date across DAY and NIGHT shifts; do not calculate a whole-day total from the limited recentCounterSales sample. Explain cash, UPI and card separately when asked. A finalized Liquor closing is one FULL_DAY close for the whole business date.
This request is running in the multi-tenant Cloud workspace, not the Offline Electron app. The Offline app's action executor and local JSON database are unavailable and MUST NOT be invoked or simulated. You are strictly READ-ONLY for business data. You may populate actionPayload ONLY for safe navigation with exactly { action: "NAVIGATE", targetTab: "<Cloud tab id>" }. Never populate create/update/delete/post/return/close/transfer/payment actions, never claim a database write occurred, and never emit executable CRUD instructions. For create/update/delete/post/return/close/transfer/payment commands, explain the relevant authorized Cloud screen and require the user to complete its normal validated workflow and confirmation. Use only facts present in the supplied Cloud shop context. The context is limited to this one authenticated shop. Do not infer or reveal any other tenant, shop, employee, or account data. Preserve the Offline Munimji language detection, respectful Marathi/Hindi/English tone, business understanding, and response card conventions. Return JSON with intent, replyText, displayCards, and actionPayload only when using the whitelisted NAVIGATE action. Allowed targetTab IDs: overview, products, parties, stock, invoices, transactions, purchases, ratecards, wholesale, counter, stockevents, returns, closing, reports, taxsettings, restaurant, service, staff, quotations, challans, offers.
`;


export function parseCloudMunimjiResponse(raw: string, fallbackText: string) {
  let value: unknown;
  try { value = JSON.parse(raw.trim()); }
  catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("Munimji returned an invalid response.");
    value = JSON.parse(match[0]);
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Munimji returned an invalid response.");
  const parsed = value as Record<string, unknown>;
  const allowedIntents = new Set(["PRICE_QUERY", "PRODUCT_LIST", "STOCK_QUERY", "BUSINESS_AUDIT", "NAVIGATE", "GENERAL_CHAT"]);
  const intent = typeof parsed.intent === "string" && allowedIntents.has(parsed.intent) ? parsed.intent : "GENERAL_CHAT";
  const replyText = typeof parsed.replyText === "string" ? parsed.replyText.trim().slice(0, 4000) : "";
  const allowedCardTypes = new Set(["mini_bill", "price_guide", "supplier_comparison", "stock_alert", "leakage_report", "test_report", "product_list", "party_list", "table_list", "offer_card"]);
  const cards = Array.isArray(parsed.displayCards) ? parsed.displayCards.slice(0, 4).flatMap(card => {
    if (!card || typeof card !== "object" || Array.isArray(card)) return [];
    const item = card as Record<string, unknown>;
    if (typeof item.type !== "string" || !allowedCardTypes.has(item.type) ||
        typeof item.title !== "string" || !item.title.trim()) return [];
    const data = item.data ?? {};
    try {
      if (JSON.stringify(data).length > 5000) return [];
    } catch { return []; }
    return [{ type: item.type, title: item.title.trim().slice(0, 120), data }];
  }) : [];
  const navigationTargets = new Set(["overview","products","parties","stock","invoices","transactions","purchases","ratecards","wholesale","counter","stockevents","returns","closing","reports","taxsettings","restaurant","service","staff","quotations","challans","offers"]);
  const action = parsed.actionPayload && typeof parsed.actionPayload === "object" && !Array.isArray(parsed.actionPayload)
    ? parsed.actionPayload as Record<string, unknown> : null;
  const actionPayload = intent === "NAVIGATE" && action?.action === "NAVIGATE" &&
    typeof action.targetTab === "string" && navigationTargets.has(action.targetTab)
      ? { action: "NAVIGATE" as const, targetTab: action.targetTab }
      : null;
  return { intent, replyText: replyText || fallbackText, displayCards: cards, actionPayload };
}

export const generateCloudMunimjiReply: GenerateReply = async ({ apiKey, language, text, history, context }) => {
  const client = new GoogleGenAI({ apiKey });
  const languageName = language === "mr" ? "Marathi" : language === "hi" ? "Hindi" : "English";
  const parts = history.map(entry => ({ text: (entry.sender === "user" ? "Merchant: " : "Munimji: ") + entry.text }));
  parts.push({ text: "Latest merchant command: " + text + "\nReply language: " + languageName + "\nLIVE CLOUD SHOP CONTEXT (authoritative, shop-scoped):\n" + JSON.stringify(context) });
  const response = await client.models.generateContent({
    model: process.env.BOH_MUNIMJI_GEMINI_MODEL?.trim() || "gemini-2.5-flash",
    contents: { parts },
    config: {
      systemInstruction: MUNIMJI_SYSTEM_INSTRUCTION + CLOUD_READ_ONLY_OVERRIDE,
      responseMimeType: "application/json",
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
    }
  });
  return parseCloudMunimjiResponse(response.text || "{}", "मालक, कृपया पुन्हा सांगा. / Please try again.");
};

export function createCloudMunimjiRouter(
  pool: CloudPgPool,
  sessionMiddleware: RequestHandler = createCloudSessionMiddleware(pool),
  generateReply: GenerateReply = generateCloudMunimjiReply,
  rateLimiter?: { consume(key: string): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }> }
) {
  const router = Router();
  router.use(sessionMiddleware);

  router.post("/tenants/:tenantId/shops/:shopId/munimji/command", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) {
        res.status(400).json({ error: "Valid tenant and shop IDs are required." });
        return;
      }
      const body = req.body as Record<string, unknown> | null;
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => !["text", "language", "history"].includes(key))) {
        res.status(400).json({ error: "A valid Munimji command is required." });
        return;
      }
      const text = typeof body.text === "string" ? body.text.trim() : "";
      const language = typeof body.language === "string" ? body.language : "mr";
      if (!text || text.length > MAX_COMMAND_LENGTH || !LANGUAGES.has(language)) {
        res.status(400).json({ error: "Command text or language is invalid." });
        return;
      }
      const historyInput = Array.isArray(body.history) ? body.history.slice(-MAX_HISTORY) : [];
      const history = historyInput.flatMap(entry => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
        const item = entry as Record<string, unknown>;
        if ((item.sender !== "user" && item.sender !== "munimji") || typeof item.text !== "string") return [];
        const clean = item.text.trim().slice(0, 600);
        return clean ? [{ sender: item.sender, text: clean } as const] : [];
      });

      const context = await withAuthorizedShopTransaction(
        pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId },
        "catalog.read",
        async client => {
          const shopResult = await client.query<{ name: string; business_type: string; timezone: string }>(
            "SELECT name,business_type,timezone FROM public.shops WHERE tenant_id=$1 AND id=$2 AND status='active'",
            [tenantId, shopId]
          );
          const shop = shopResult.rows[0];
          if (!shop) return null;
          const member = await client.query<{ role: string; permissions: unknown }>(
            "SELECT role,permissions FROM public.shop_memberships WHERE tenant_id=$1 AND shop_id=$2 AND user_id=$3 AND status='active' LIMIT 1",
            [tenantId, shopId, String(res.locals.cloudUserId)]
          );
          const role = member.rows[0]?.role;
          const permissions = member.rows[0]?.permissions;
          const canReadFinance = hasShopCapability(role, permissions, "reports.financial.read");
          const canReadParty = hasShopCapability(role, permissions, "party.read");
          const canReadOperations = hasShopCapability(role, permissions, "reports.operational.read");
          const [count, products, recentDocuments, partyBalances] = await Promise.all([
            client.query<{ total: string }>(
              "SELECT count(*)::text AS total FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND is_active=true",
              [tenantId, shopId]
            ),
            client.query<{
              name: string; brand: string | null; base_unit: string; sale_price: string;
              purchase_price: string; stock: string; volume_ml: number | null; bottles_per_case: number | null;
            }>(
              "SELECT i.name,i.brand,i.base_unit,i.sale_price::text,i.purchase_price::text," +
              "COALESCE(sum(sb.quantity),0)::numeric(18,3)::text AS stock," +
              "lp.volume_ml,lp.bottles_per_case " +
              "FROM public.items i LEFT JOIN public.stock_balances sb ON sb.tenant_id=i.tenant_id AND sb.shop_id=i.shop_id AND sb.item_id=i.id " +
              "LEFT JOIN public.liquor_item_profiles lp ON lp.tenant_id=i.tenant_id AND lp.shop_id=i.shop_id AND lp.item_id=i.id " +
              "WHERE i.tenant_id=$1 AND i.shop_id=$2 AND i.is_active=true " +
              "GROUP BY i.id,i.name,i.brand,i.base_unit,i.sale_price,i.purchase_price,lp.volume_ml,lp.bottles_per_case " +
              "ORDER BY lower(i.name),i.id LIMIT 100",
              [tenantId, shopId]
            ),
            canReadOperations ? client.query<{ document_date: string; invoice_number: string; document_type: string; party: string; total: string; outstanding: string; status: string }>(
              "SELECT document_date::text,invoice_number,document_type,party_name_snapshot AS party,total_amount::text AS total,remaining_amount::text AS outstanding,status FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND status IN ('posted','part_paid','paid') ORDER BY document_date DESC,created_at DESC LIMIT 10",
              [tenantId, shopId]
            ) : Promise.resolve({ rows: [] as Array<{ document_date: string; invoice_number: string; document_type: string; party: string; total: string; outstanding: string; status: string }> }),
            canReadParty && canReadFinance ? client.query<{ name: string; balance: string }>(
              "SELECT p.name,COALESCE(sum(e.signed_amount),0)::numeric(18,2)::text AS balance FROM public.parties p LEFT JOIN public.party_ledger_entries e ON e.tenant_id=p.tenant_id AND e.shop_id=p.shop_id AND e.party_id=p.id WHERE p.tenant_id=$1 AND p.shop_id=$2 AND p.is_active=true GROUP BY p.id,p.name HAVING COALESCE(sum(e.signed_amount),0)<>0 ORDER BY abs(COALESCE(sum(e.signed_amount),0)) DESC LIMIT 20",
              [tenantId, shopId]
            ) : Promise.resolve({ rows: [] as Array<{ name: string; balance: string }> })
          ]);
          const context: CloudMunimjiContext = {
            shop: { name: shop.name, businessType: shop.business_type, timezone: shop.timezone },
            productCount: Number(count.rows[0]?.total ?? 0),
            recentDocuments: recentDocuments.rows.map(row => ({ date: row.document_date, documentNumber: row.invoice_number, type: row.document_type, party: row.party, total: row.total, outstanding: row.outstanding, status: row.status })),
            partyBalances: partyBalances.rows.map(row => ({ name: row.name, balance: row.balance })),
            products: products.rows.map(item => ({
              name: item.name, brand: item.brand, unit: item.base_unit,
              salePrice: item.sale_price, ...(canReadFinance ? { purchasePrice: item.purchase_price } : {}),
              stock: item.stock, volumeMl: item.volume_ml, bottlesPerCase: item.bottles_per_case
            }))
          };

          if (shop.business_type === "wine_shop" || shop.business_type === "liquor_shop") {
            const [purchases, sales, wholesale, returns, closings, dailySettlements] = await Promise.all([
              canReadOperations ? client.query<{ receipt_date: string; receipt_number: string; supplier: string; total: string }>(
                "SELECT receipt_date::text,receipt_number,supplier_name_snapshot AS supplier,grand_total::text AS total FROM public.liquor_purchase_receipts WHERE tenant_id=$1 AND shop_id=$2 AND status='posted' ORDER BY receipt_date DESC,created_at DESC LIMIT 8",
                [tenantId, shopId]
              ) : Promise.resolve({ rows: [] as Array<{ receipt_date: string; receipt_number: string; supplier: string; total: string }> }),
              canReadOperations ? client.query<{ business_date: string; sale_number: string; shift_name: string; grand_total: string; cash_total: string; upi_total: string; card_total: string }>(
                "SELECT business_date::text,sale_number,shift_name,grand_total::text,cash_total::text,upi_total::text,card_total::text FROM public.liquor_counter_sales WHERE tenant_id=$1 AND shop_id=$2 AND status='posted' ORDER BY business_date DESC,created_at DESC LIMIT 8",
                [tenantId, shopId]
              ) : Promise.resolve({ rows: [] as Array<{ business_date: string; sale_number: string; shift_name: string; grand_total: string; cash_total: string; upi_total: string; card_total: string }> }),
              canReadOperations ? client.query<{ document_date: string; invoice_number: string; party: string; total: string; outstanding: string; status: string }>(
                "SELECT document_date::text,invoice_number,party_name_snapshot AS party,total_amount::text AS total,remaining_amount::text AS outstanding,status FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND document_type='sale' AND status IN ('posted','part_paid','paid') AND EXISTS(SELECT 1 FROM public.party_ledger_entries e WHERE e.tenant_id=invoices.tenant_id AND e.shop_id=invoices.shop_id AND e.source_id=invoices.id AND e.source_type='liquor_wholesale_invoice') ORDER BY document_date DESC,created_at DESC LIMIT 8",
                [tenantId, shopId]
              ) : Promise.resolve({ rows: [] as Array<{ document_date: string; invoice_number: string; party: string; total: string; outstanding: string; status: string }> }),
              canReadOperations ? client.query<{ document_date: string; invoice_number: string; document_type: string; party: string; total: string; original_invoice_number: string | null; settlement_mode: string | null }>(
                "SELECT document_date::text,invoice_number,document_type,party_name_snapshot AS party,total_amount::text AS total,original_invoice_number,liquor_return_settlement_mode AS settlement_mode FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND document_type IN ('sale_return','purchase_return') AND status='posted' ORDER BY document_date DESC,created_at DESC LIMIT 8",
                [tenantId, shopId]
              ) : Promise.resolve({ rows: [] as Array<{ document_date: string; invoice_number: string; document_type: string; party: string; total: string; original_invoice_number: string | null; settlement_mode: string | null }> }),
              canReadOperations ? client.query<{ business_date: string; shift_name: string; status: string; calculated_closing_value: string; physical_closing_value: string; variance_value: string }>(
                "SELECT business_date::text,shift_name,status,calculated_closing_value::text,physical_closing_value::text,variance_value::text FROM public.liquor_daily_closings WHERE tenant_id=$1 AND shop_id=$2 ORDER BY business_date DESC,finalized_at DESC NULLS LAST LIMIT 8",
                [tenantId, shopId]
              ) : Promise.resolve({ rows: [] as Array<{ business_date: string; shift_name: string; status: string; calculated_closing_value: string; physical_closing_value: string; variance_value: string }> }),
              canReadOperations ? client.query<{ business_date: string; transaction_count: string; total: string; cash: string; upi: string; card: string }>(
                "SELECT business_date::text,count(*)::text AS transaction_count,sum(grand_total)::numeric(18,2)::text AS total,sum(cash_total)::numeric(18,2)::text AS cash,sum(upi_total)::numeric(18,2)::text AS upi,sum(card_total)::numeric(18,2)::text AS card FROM public.liquor_counter_sales WHERE tenant_id=$1 AND shop_id=$2 AND status='posted' GROUP BY business_date ORDER BY business_date DESC LIMIT 7",
                [tenantId, shopId]
              ) : Promise.resolve({ rows: [] as Array<{ business_date: string; transaction_count: string; total: string; cash: string; upi: string; card: string }> })
            ]);
            context.liquor = {
              ...(canReadOperations ? {
                recentPurchases: purchases.rows.map(row => ({ date: row.receipt_date, receiptNumber: row.receipt_number, supplier: row.supplier, total: row.total })),
                recentCounterSales: sales.rows.map(row => ({ date: row.business_date, saleNumber: row.sale_number, shift: row.shift_name, total: row.grand_total, cash: row.cash_total, upi: row.upi_total, card: row.card_total })),
                recentWholesaleSales: wholesale.rows.map(row => ({ date: row.document_date, invoiceNumber: row.invoice_number, party: row.party, total: row.total, outstanding: row.outstanding, status: row.status })),
                recentReturns: returns.rows.map(row => ({ date: row.document_date, documentNumber: row.invoice_number, type: row.document_type, party: row.party, total: row.total, originalDocument: row.original_invoice_number, settlementMode: row.settlement_mode })),
                dailyClosings: closings.rows.map(row => ({ date: row.business_date, shift: row.shift_name, status: row.status, calculated: row.calculated_closing_value, physical: row.physical_closing_value, variance: row.variance_value })),
                dailySettlementSummary: dailySettlements.rows.map(row => ({ date: row.business_date, transactionCount: row.transaction_count, total: row.total, cash: row.cash, upi: row.upi, card: row.card }))
              } : {}),
              ...(canReadParty && canReadFinance ? { partyBalances: context.partyBalances } : {})
            };
          }
          return context;
        }
      );

      if (!context) {
        res.status(404).json({ error: "Active business location was not found." });
        return;
      }
      const apiKey = getConfiguredGeminiApiKey();
      if (!apiKey || apiKey.length < 10) {
        res.status(503).json({ error: "Cloud Digital Munimji is not configured yet. Ask the administrator to configure the server-side Gemini key." });
        return;
      }
      if (rateLimiter) {
        const rate = await rateLimiter.consume("cloud-munimji:user:" + String(res.locals.cloudUserId) + ":" + tenantId + ":" + shopId);
        if (rate.allowed === false) {
          res.setHeader("Retry-After", String(rate.retryAfterSeconds));
          res.status(429).json({ error: "Digital Munimji request limit reached. Please try again shortly." });
          return;
        }
      }
      const result = await generateReply({
        apiKey, language: language as MunimjiLanguage, text, history, context
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({
        intent: result.intent,
        userTranscript: text,
        replyText: result.replyText,
        displayCards: result.displayCards,
        actionPayload: result.actionPayload ?? null
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
