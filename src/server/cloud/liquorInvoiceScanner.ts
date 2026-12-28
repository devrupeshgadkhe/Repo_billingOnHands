import { GoogleGenAI, Type } from "@google/genai";

export const LIQUOR_SCAN_MAX_BASE64_CHARS = 3_700_000;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export class LiquorInvoiceScannerError extends Error {
  constructor(message: string, readonly status: number = 400) {
    super(message);
    this.name = "LiquorInvoiceScannerError";
  }
}

export interface LiquorInvoiceScanInput {
  fileBase64: string;
  mimeType: string;
  fileName: string;
}

export function validateLiquorInvoiceScanInput(value: unknown): LiquorInvoiceScanInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new LiquorInvoiceScannerError("Invoice scan request is invalid.");
  }
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some(key => !["fileBase64", "mimeType", "fileName"].includes(key))) {
    throw new LiquorInvoiceScannerError("Invoice scan request contains unsupported properties.");
  }
  const fileBase64 = typeof body.fileBase64 === "string" ? body.fileBase64 : "";
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : "";
  const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "supplier-invoice";
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new LiquorInvoiceScannerError("Please upload a JPG, PNG, WEBP or PDF supplier bill.");
  }
  if (!fileBase64 || fileBase64.length > LIQUOR_SCAN_MAX_BASE64_CHARS ||
      fileBase64.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(fileBase64)) {
    throw new LiquorInvoiceScannerError("The invoice file is empty, invalid or too large. Cloud Smart Scan supports files up to 2.6 MB.");
  }
  if (fileName.length > 180) throw new LiquorInvoiceScannerError("Invoice file name is too long.");
  return { fileBase64, mimeType, fileName: fileName || "supplier-invoice" };
}

export function normalizeLiquorPurchaseInvoice(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new LiquorInvoiceScannerError("The invoice could not be read. Please try a clearer image or PDF.", 422);
  }
  const raw = value as Record<string, unknown>;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  if (!rawItems.length || rawItems.length > 100) {
    throw new LiquorInvoiceScannerError("No valid purchase lines were found in this invoice.", 422);
  }
  const items = rawItems.map((entry, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new LiquorInvoiceScannerError("Invoice line " + (index + 1) + " could not be read.", 422);
    }
    const row = entry as Record<string, unknown>;
    const name = typeof row.name === "string" ? row.name.trim().slice(0, 200) : "";
    const quantity = Number(row.quantity);
    const rate = Number(row.rate);
    const discount = Number(row.discount ?? 0);
    const gstRate = Number(row.gstRate ?? 0);
    if (!name || !Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000 ||
        !Number.isFinite(rate) || rate < 0 || rate > 1_000_000_000 ||
        !Number.isFinite(discount) || discount < 0 ||
        !Number.isFinite(gstRate) || gstRate < 0 || gstRate > 1000) {
      throw new LiquorInvoiceScannerError("Invoice line " + (index + 1) + " contains invalid quantity, rate, discount or tax data.", 422);
    }
    const gross = Math.round(quantity * rate * 100) / 100;
    if (discount > gross) {
      throw new LiquorInvoiceScannerError("Invoice line " + (index + 1) + " discount exceeds its gross amount. Please enter it manually after review.", 422);
    }
    const taxableAmount = Math.round((gross - discount) * 100) / 100;
    const tax = Math.round(taxableAmount * gstRate) / 100;
    return {
      name,
      hsn: typeof row.hsn === "string" ? row.hsn.trim().slice(0, 30) : "",
      quantity,
      unit: typeof row.unit === "string" ? row.unit.trim().slice(0, 30) : "",
      rate,
      discount,
      gstRate,
      taxableAmount,
      totalAmount: Math.round((taxableAmount + tax) * 100) / 100
    };
  });
  const subtotal = Math.round(items.reduce((sum, item) => sum + item.taxableAmount, 0) * 100) / 100;
  const taxAmount = Math.round(items.reduce((sum, item) => sum + item.taxableAmount * item.gstRate / 100, 0) * 100) / 100;
  const invoiceDate = typeof raw.invoiceDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.invoiceDate) &&
    !Number.isNaN(Date.parse(raw.invoiceDate + "T00:00:00Z")) ? raw.invoiceDate : "";
  return {
    supplierName: typeof raw.supplierName === "string" ? raw.supplierName.trim().slice(0, 200) : "",
    supplierGstin: typeof raw.supplierGstin === "string" ? raw.supplierGstin.trim().slice(0, 20) : "",
    supplierAddress: typeof raw.supplierAddress === "string" ? raw.supplierAddress.trim().slice(0, 500) : "",
    supplierPhone: typeof raw.supplierPhone === "string" ? raw.supplierPhone.trim().slice(0, 40) : "",
    invoiceNumber: typeof raw.invoiceNumber === "string" ? raw.invoiceNumber.trim().slice(0, 80) : "",
    invoiceDate,
    items,
    subtotal,
    taxAmount,
    grandTotal: Math.round((subtotal + taxAmount) * 100) / 100
  };
}

export async function parseLiquorPurchaseInvoice(input: LiquorInvoiceScanInput, apiKey: string) {
  if (!apiKey || apiKey.trim().length < 20) {
    throw new LiquorInvoiceScannerError("Cloud Gemini Smart Scan is not configured. Ask the developer to configure the server-side Gemini key.", 503);
  }
  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const schema = {
    type: Type.OBJECT,
    properties: {
      supplierName: { type: Type.STRING },
      supplierGstin: { type: Type.STRING },
      supplierAddress: { type: Type.STRING },
      supplierPhone: { type: Type.STRING },
      invoiceNumber: { type: Type.STRING },
      invoiceDate: { type: Type.STRING },
      items: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            hsn: { type: Type.STRING },
            quantity: { type: Type.NUMBER },
            unit: { type: Type.STRING },
            rate: { type: Type.NUMBER },
            discount: { type: Type.NUMBER },
            gstRate: { type: Type.NUMBER }
          },
          required: ["name", "quantity", "rate"]
        }
      }
    },
    required: ["items"]
  };
  const prompt = [
    "Read this Indian liquor/wine shop supplier purchase bill. Return only facts visible on the document.",
    "Extract supplier, invoice number/date and every line item. Preserve the original item name and unit.",
    "Identify quantity and whether it is cases, bottles, or another unit. Extract unit rate before tax and absolute line discount.",
    "Extract a tax percentage only when explicitly printed; otherwise use zero. Never guess a statutory rate.",
    "Do not invent missing products, quantities, prices, discounts, GST, VAT, excise or TCS values.",
    "This is a draft for human review only. Do not approve, post, or calculate stock."
  ].join("\n");
  const models = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-flash-latest"];
  let lastError: unknown;
  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: { parts: [
          { inlineData: { mimeType: input.mimeType, data: input.fileBase64 } },
          { text: prompt }
        ] },
        config: { responseMimeType: "application/json", responseSchema: schema }
      });
      const raw = response.text?.trim() || "";
      if (!raw) throw new LiquorInvoiceScannerError("Gemini returned an empty invoice result. Please try again.", 422);
      return normalizeLiquorPurchaseInvoice(JSON.parse(raw));
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message.toLowerCase() : "";
      const status = Number((error as { status?: unknown })?.status ?? (error as { code?: unknown })?.code);
      if (status === 429 || message.includes("quota") || message.includes("resource_exhausted")) {
        throw new LiquorInvoiceScannerError("Gemini scanning quota is currently exhausted. Please try again later.", 429);
      }
      if (status === 403 || message.includes("permission_denied") || message.includes("leaked")) {
        throw new LiquorInvoiceScannerError("Cloud Gemini access is not authorized. Contact the developer.", 503);
      }
      if (error instanceof LiquorInvoiceScannerError) throw error;
    }
  }
  throw new LiquorInvoiceScannerError(lastError instanceof Error && lastError.message.toLowerCase().includes("unavailable")
    ? "Gemini is temporarily unavailable. Please try again shortly."
    : "The invoice could not be read. Please upload a clearer bill or enter the purchase manually.", 503);
}
