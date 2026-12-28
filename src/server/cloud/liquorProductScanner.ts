import { GoogleGenAI, Type } from "@google/genai";

export class LiquorProductScanError extends Error {
  constructor(message: string, readonly status = 400) { super(message); this.name = "LiquorProductScanError"; }
}
export interface LiquorProductScanInput { fileBase64: string; mimeType: string; fileName: string; }
const ALLOWED = new Set(["image/jpeg","image/png","image/webp","application/pdf"]);
export function validateLiquorProductScanInput(value: unknown): LiquorProductScanInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new LiquorProductScanError("Product scan request is invalid.");
  const body=value as Record<string,unknown>;
  if(Object.keys(body).some(k=>!["fileBase64","mimeType","fileName"].includes(k))) throw new LiquorProductScanError("Product scan request contains unsupported properties.");
  const fileBase64=typeof body.fileBase64==="string"?body.fileBase64:"";
  const mimeType=typeof body.mimeType==="string"?body.mimeType:"";
  const fileName=typeof body.fileName==="string"?body.fileName.trim():"product-list";
  if(!ALLOWED.has(mimeType)) throw new LiquorProductScanError("Upload a JPG, PNG, WEBP or PDF product list.");
  if(!fileBase64||fileBase64.length>3_700_000||fileBase64.length%4!==0||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(fileBase64)) throw new LiquorProductScanError("The product list is empty, invalid or too large. Cloud Smart Scan supports files up to 2.6 MB.");
  if(fileName.length>180) throw new LiquorProductScanError("File name is too long.");
  return {fileBase64,mimeType,fileName:fileName||"product-list"};
}
export function normalizeLiquorProductList(value: unknown) {
  if(!value||typeof value!=="object"||Array.isArray(value)) throw new LiquorProductScanError("The product list could not be read. Try a clearer photo or PDF.",422);
  const raw=value as Record<string,unknown>;
  if(!Array.isArray(raw.items)||raw.items.length<1||raw.items.length>100) throw new LiquorProductScanError("No valid products were found. Please enter products manually.",422);
  const items=raw.items.map((entry,index)=>{
    if(!entry||typeof entry!=="object"||Array.isArray(entry)) throw new LiquorProductScanError("Product row "+(index+1)+" could not be read.",422);
    const row=entry as Record<string,unknown>;
    const name=typeof row.name==="string"?row.name.trim().slice(0,200):"";
    const brand=typeof row.brand==="string"?row.brand.trim().slice(0,100):"";
    const volumeMl=Number(row.volumeMl||0),bottlesPerCase=Number(row.bottlesPerCase||0);
    const purchasePrice=Number(row.purchasePrice||0),salePrice=Number(row.salePrice||0),mrp=Number(row.mrp||0),wholesalePrice=Number(row.wholesalePrice||0);
    if(!name||!brand||![volumeMl,bottlesPerCase,purchasePrice,salePrice,mrp,wholesalePrice].every(Number.isFinite)||volumeMl<0||volumeMl>100000||bottlesPerCase<0||bottlesPerCase>10000||[purchasePrice,salePrice,mrp,wholesalePrice].some(n=>n<0||n>1_000_000_000)) throw new LiquorProductScanError("Product row "+(index+1)+" contains invalid or missing values. Correct it manually.",422);
    return {name,brand,volumeMl:Math.round(volumeMl),bottlesPerCase:Math.round(bottlesPerCase),productCategory:typeof row.productCategory==="string"?row.productCategory.trim().slice(0,80):"",packDescription:typeof row.packDescription==="string"?row.packDescription.trim().slice(0,120):"",sku:typeof row.sku==="string"?row.sku.trim().slice(0,80):"",purchasePrice:String(purchasePrice),salePrice:String(salePrice),mrp:mrp?String(mrp):null,wholesalePrice:wholesalePrice?String(wholesalePrice):null};
  });
  return {items};
}
export async function parseLiquorProductList(input: LiquorProductScanInput, apiKey: string) {
  if(!apiKey||apiKey.trim().length<20) throw new LiquorProductScanError("Cloud Gemini Smart Scan is not configured.",503);
  const ai=new GoogleGenAI({apiKey:apiKey.trim()});
  const schema={type:Type.OBJECT,properties:{items:{type:Type.ARRAY,items:{type:Type.OBJECT,properties:{name:{type:Type.STRING},brand:{type:Type.STRING},volumeMl:{type:Type.NUMBER},bottlesPerCase:{type:Type.NUMBER},productCategory:{type:Type.STRING},packDescription:{type:Type.STRING},sku:{type:Type.STRING},purchasePrice:{type:Type.NUMBER},salePrice:{type:Type.NUMBER},mrp:{type:Type.NUMBER},wholesalePrice:{type:Type.NUMBER}},required:["name","brand"]}}},required:["items"]};
  const prompt=["Read this liquor shop product/brand/price list. Extract each distinct product size as one SKU.","Only return values visibly printed. Use zero for unknown numeric values and empty strings for unknown text.","Do not infer bottle size, case pack, prices, tax rates, stock, or statutory classifications. Leave volumeMl and bottlesPerCase as 0 when not explicitly shown.","This is a review-only draft. Never create products, alter stock, or post transactions."].join("\n");
  const models=["gemini-3.8-flash","gemini-3.5-flash-lite","gemini-flash-latest"];
  let lastError:unknown;
  for(const model of models){try{
    const response=await ai.models.generateContent({model,contents:{parts:[{inlineData:{mimeType:input.mimeType,data:input.fileBase64}},{text:prompt}]},config:{responseMimeType:"application/json",responseSchema:schema}});
    const raw=response.text?.trim()||"";if(!raw)throw new LiquorProductScanError("Gemini returned an empty product list.",422);
    return normalizeLiquorProductList(JSON.parse(raw));
  }catch(error){lastError=error;const message=error instanceof Error?error.message.toLowerCase():"";const status=Number((error as {status?:unknown})?.status??(error as {code?:unknown})?.code);if(status===429||message.includes("quota")||message.includes("resource_exhausted"))throw new LiquorProductScanError("Gemini scanning quota is exhausted. Please try again later.",429);if(status===403||message.includes("permission_denied")||message.includes("leaked"))throw new LiquorProductScanError("Cloud Gemini access is not authorized.",503);if(error instanceof LiquorProductScanError)throw error;
  }}
  throw new LiquorProductScanError(lastError instanceof Error&&lastError.message.toLowerCase().includes("unavailable")?"Gemini is temporarily unavailable.":"Unable to read the product list. Please upload a clearer image or PDF.",503);
}
