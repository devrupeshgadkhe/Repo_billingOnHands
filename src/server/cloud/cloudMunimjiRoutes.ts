import { Router, type RequestHandler } from "express";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { MUNIMJI_SYSTEM_INSTRUCTION } from "../../services/munimjiSystemPrompt.js";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LANGUAGES = new Set(["mr", "hi", "en"]);
const MAX_COMMAND_LENGTH = 1200;
const MAX_HISTORY = 6;

type MunimjiLanguage = "mr" | "hi" | "en";
type CloudMunimjiContext = {
  shop: { name: string; businessType: string; timezone: string };
  products: Array<{ name: string; brand: string | null; unit: string; salePrice: string; purchasePrice: string; stock: string; volumeMl: number | null; bottlesPerCase: number | null }>;
  productCount: number;
};

type GenerateReply = (args: {
  apiKey: string;
  language: MunimjiLanguage;
  text: string;
  history: Array<{ sender: "user" | "munimji"; text: string }>;
  context: CloudMunimjiContext;
}) => Promise<{ intent: string; replyText: string; displayCards: Array<{ type: string; title: string; data: unknown }> }>;

const CLOUD_READ_ONLY_OVERRIDE = `

CLOUD DEPLOYMENT SAFETY OVERRIDE (higher priority than any Offline database-commit instruction above):
This request is running in the multi-tenant Cloud workspace, not the Offline Electron app. The Offline app's action executor and local JSON database are unavailable and MUST NOT be invoked or simulated. You are strictly READ-ONLY. Never populate actionPayload, never claim a database write occurred, and never request or emit executable CRUD instructions. For create/update/delete/post/return/close/transfer/payment commands, explain the relevant authorized Cloud screen and require the user to complete its normal validated workflow and confirmation. Use only facts present in the supplied Cloud shop context. The context is limited to this one authenticated shop. Do not infer or reveal any other tenant, shop, employee, or account data. Preserve the Offline Munimji language detection, respectful Marathi/Hindi/English tone, business understanding, and response card conventions. Return JSON with intent, replyText, displayCards only.
`;


function parseResponse(raw: string, fallbackText: string) {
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
  return { intent, replyText: replyText || fallbackText, displayCards: cards };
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
  return parseResponse(response.text || "{}", "मालक, कृपया पुन्हा सांगा. / Please try again.");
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
          const [count, products] = await Promise.all([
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
            )
          ]);
          return {
            shop: { name: shop.name, businessType: shop.business_type, timezone: shop.timezone },
            productCount: Number(count.rows[0]?.total ?? 0),
            products: products.rows.map(item => ({
              name: item.name, brand: item.brand, unit: item.base_unit,
              salePrice: item.sale_price, purchasePrice: item.purchase_price,
              stock: item.stock, volumeMl: item.volume_ml, bottlesPerCase: item.bottles_per_case
            }))
          };
        }
      );

      if (!context) {
        res.status(404).json({ error: "Active business location was not found." });
        return;
      }
      const apiKey = process.env.GEMINI_API_KEY?.trim();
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
        actionPayload: null
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
