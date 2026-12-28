import { GoogleGenAI, Type } from "@google/genai";

export const CLOUD_INVOICE_SCAN_MAX_BASE64_CHARS = 3_700_000;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export class CloudInvoiceScannerError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "CloudInvoiceScannerError";
  }
}

export interface CloudInvoiceScanInput {
  fileBase64: string;
  mimeType: string;
  fileName: string;
}

export function validateCloudInvoiceScanInput(value: unknown): CloudInvoiceScanInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new CloudInvoiceScannerError("Invoice scan request is invalid.");
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some(key => !["fileBase64", "mimeType", "fileName"].includes(key))) throw new CloudInvoiceScannerError("Invoice scan request contains unsupported properties.");
  const fileBase64 = typeof body.fileBase64 === "string" ? body.fileBase64 : "";
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : "";
  const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "invoice";
  if (!ALLOWED_MIME_TYPES.has(mimeType)) throw new CloudInvoiceScannerError("Please upload a JPG, PNG, WEBP or PDF invoice.");
  if (!fileBase64 || fileBase64.length > CLOUD_INVOICE_SCAN_MAX_BASE64_CHARS || fileBase64.length % 4 !== 0 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(fileBase64)) {
    throw new CloudInvoiceScannerError("The invoice file is empty, invalid or too large. Cloud Smart Scan supports files up to 2.6 MB.");
  }
  if (fileName.length > 180) throw new CloudInvoiceScannerError("Invoice file name is too long.");
  return { fileBase64, mimeType, fileName: fileName || "invoice" };
}

function invoiceSchema() {
  return {
    type: Type.OBJECT,
    properties: {
      supplierName: { type: Type.STRING, description: "Vendor or Supplier business name" },
      supplierGstin: { type: Type.STRING, description: "15-digit GSTIN if available" },
      supplierAddress: { type: Type.STRING, description: "Supplier full address" },
      supplierState: { type: Type.STRING, description: "Supplier state" },
      supplierPhone: { type: Type.STRING, description: "Supplier contact number" },
      supplierEmail: { type: Type.STRING, description: "Supplier email address" },
      buyerGstin: { type: Type.STRING, description: "Buyer GSTIN if available" },
      invoiceNumber: { type: Type.STRING, description: "Bill / Invoice Number" },
      invoiceDate: { type: Type.STRING, description: "Invoice date formatted as YYYY-MM-DD" },
      items: {
        type: Type.ARRAY,
        description: "List of purchased items / products",
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING, description: "Product description / name" },
            hsn: { type: Type.STRING, description: "HSN / SAC Code" },
            quantity: { type: Type.NUMBER, description: "Quantity purchased" },
            unit: { type: Type.STRING, description: "Unit of measurement (e.g. PCS, NOS, BOX, KG)" },
            rate: { type: Type.NUMBER, description: "Unit price / rate before tax" },
            discount: { type: Type.NUMBER, description: "Item level discount amount" },
            gstRate: { type: Type.NUMBER, description: "GST percentage rate (e.g. 0, 5, 12, 18, 28)" },
            taxableAmount: { type: Type.NUMBER, description: "Taxable value before tax" },
            totalAmount: { type: Type.NUMBER, description: "Line total including taxes" }
          },
          required: ["name", "quantity", "rate", "gstRate", "totalAmount"]
        }
      },
      subtotal: { type: Type.NUMBER, description: "Total taxable amount before tax" },
      taxAmount: { type: Type.NUMBER, description: "Total GST amount" },
      grandTotal: { type: Type.NUMBER, description: "Net payable invoice total" }
    },
    required: ["supplierName", "invoiceNumber", "items", "grandTotal"]
  };
}

export async function checkCloudInvoiceScanAvailability(apiKey: string | undefined): Promise<boolean> {
  if (!apiKey?.trim()) return false;
  try {
    const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
    await ai.models.generateContent({ model: "gemini-3.1-flash-lite", contents: "ping", config: { maxOutputTokens: 1 } });
    return true;
  } catch { return false; }
}

export async function parseCloudInvoice(input: CloudInvoiceScanInput, apiKey: string | undefined) {
  if (!apiKey || apiKey.trim().length < 20) throw new CloudInvoiceScannerError("Cloud Gemini Smart Scan is not configured.", 503);
  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const candidateModels = ["gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-flash-latest"];
  let lastError: unknown;
  for (const model of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: { parts: [
          { inlineData: { mimeType: input.mimeType, data: input.fileBase64 } },
          { text: "You are an expert purchase invoice and GST receipt parser. Extract all invoice details, vendor info, invoice number, invoice date (in YYYY-MM-DD format), and all line items. Conform strictly to the provided JSON schema." }
        ] },
        config: { responseMimeType: "application/json", responseSchema: invoiceSchema() }
      });
      const parsed = JSON.parse(response.text?.trim() || "{}") as Record<string, unknown>;
      if (!Array.isArray(parsed.items) || parsed.items.length === 0 || parsed.items.length > 200) {
        throw new CloudInvoiceScannerError("Unable to detect invoice items. Please upload a clear photo or PDF.", 422);
      }
      return parsed;
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message.toLowerCase() : "";
      const status = Number((error as { status?: unknown })?.status ?? (error as { code?: unknown })?.code);
      if (status === 403 || status === 429 || message.includes("quota") || message.includes("leaked") || message.includes("resource_exhausted")) {
        throw new CloudInvoiceScannerError(status === 429 || message.includes("quota") || message.includes("resource_exhausted")
          ? "Daily AI scanning quota exceeded. Please enter bill details manually."
          : "AI Scanner API key is invalid or expired.", status === 429 ? 429 : 503);
      }
      if (error instanceof CloudInvoiceScannerError) throw error;
    }
  }
  throw new CloudInvoiceScannerError(lastError instanceof Error ? "Unable to detect invoice items. Please upload a clear photo or PDF." : "Cloud Gemini Smart Scan is temporarily unavailable.", 422);
}
