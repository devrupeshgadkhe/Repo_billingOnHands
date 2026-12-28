export type CloudTenant = { tenant_id: string; tenant_name: string; tenant_slug: string; tenant_role: string };
export type CloudShop = { shop_id: string; shop_name: string; shop_code: string; business_type: string; operation_mode: string; currency_code: string; shop_role: string };
export type CloudSyncStatus = { clientId: string; tenantId: string; shopId: string; planTier: string; cloudSyncEnabled: boolean; subscriptionStatus: string; eligibleForCloudSync: boolean; migrationStatus: string; expiresAt: string | null; initialMigratedAt: string | null; latestSeq: number; lastBootstrapAt: string | null };
export type LiquorProduct = { id:string; name:string; brand:string; volume_ml?:number; volumeMl?:number; bottles_per_case?:number; bottlesPerCase?:number; purchase_price?:string; purchasePrice?:string; sale_price?:string; salePrice?:string; wholesale_price?:string|null; wholesalePrice?:string|null; mrp?:string|null; sku?:string|null; productCategory?:string|null; packDescription?:string|null; product_category?:string|null; pack_description?:string|null };
const API_BASE = ((import.meta as any).env?.VITE_CLOUD_API_BASE_URL || "").replace(/\/$/, "");
let csrfToken = "";
export class CloudApiError extends Error { constructor(message:string, public status:number){super(message);this.name="CloudApiError";} }
async function request<T>(path:string, options:RequestInit={}):Promise<T>{
 const method=(options.method||"GET").toUpperCase(); const headers=new Headers(options.headers||{}); headers.set("Accept","application/json");
 if(options.body&&!headers.has("Content-Type"))headers.set("Content-Type","application/json");
 if(!["GET","HEAD","OPTIONS"].includes(method)){if(!csrfToken)await initializeCsrf();headers.set("X-CSRF-Token",csrfToken);if(method!=="DELETE")headers.set("Idempotency-Key",crypto.randomUUID().replace(/-/g,""));}
 const response=await fetch(API_BASE+path,{...options,method,headers,credentials:"include",cache:"no-store"});const data=await response.json().catch(()=>({}));
 if(!response.ok){if(response.status===401)csrfToken="";throw new CloudApiError(data?.error||"Cloud request failed ("+response.status+").",response.status);}return data as T;
}
export async function initializeCsrf(){const r=await request<{csrfToken:string}>("/api/auth/csrf");csrfToken=r.csrfToken;return csrfToken;}
export async function login(identifier:string,password:string){if(!csrfToken)await initializeCsrf();const r=await request<{authenticated:boolean;csrfToken:string}>("/api/auth/login",{method:"POST",body:JSON.stringify({identifier,password})});csrfToken=r.csrfToken;return r;}
export async function logout(){const r=await request<{authenticated:boolean}>("/api/auth/logout",{method:"POST",body:"{}"});csrfToken="";return r;}
export const getTenants=()=>request<{tenants:CloudTenant[]}>("/api/context/tenants");
export const getShops=(tenantId:string)=>request<{shops:CloudShop[]}>("/api/context/tenants/"+encodeURIComponent(tenantId)+"/shops");
export const getSyncStatus=(tenantId:string,shopId:string)=>request<CloudSyncStatus>("/api/v2/tenants/"+encodeURIComponent(tenantId)+"/shops/"+encodeURIComponent(shopId)+"/sync/status");
export const getLiquorProducts=(tenantId:string,shopId:string,q="")=>request<{items:LiquorProduct[]}>("/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/liquor/products?q="+encodeURIComponent(q));
export const createLiquorProduct=(tenantId:string,shopId:string,product:Record<string,unknown>)=>request<{product:LiquorProduct}>("/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/liquor/products",{method:"POST",body:JSON.stringify(product)});
export const getRateCards=(tenantId:string,shopId:string)=>request<{items:Record<string,unknown>[]}>("/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/liquor/rate-cards");

export const getJson = <T,>(path:string)=>request<T>(path);
export const postJson = <T,>(path:string,body:Record<string,unknown>)=>request<T>(path,{method:"POST",body:JSON.stringify(body)});
export const patchJson = <T,>(path:string,body:Record<string,unknown>)=>request<T>(path,{method:"PATCH",body:JSON.stringify(body)});

export const putJson = <T,>(path:string,body:Record<string,unknown>)=>request<T>(path,{method:"PUT",body:JSON.stringify(body)});

export async function cloudCsrfHeaders():Promise<Record<string,string>>{if(!csrfToken)await initializeCsrf();return {"X-CSRF-Token":csrfToken};}

export type CloudMunimjiLanguage = "mr" | "hi" | "en";
export type CloudMunimjiMessage = { sender: "user" | "munimji"; text: string };
export type CloudMunimjiReply = { intent: string; userTranscript: string; replyText: string; displayCards: Array<{type:string;title:string;data:unknown}>; actionPayload: { action: "NAVIGATE"; targetTab: string } | null };
export const sendCloudMunimjiCommand = (tenantId:string,shopId:string,command:{text:string;language:CloudMunimjiLanguage;history:CloudMunimjiMessage[]}) =>
 request<CloudMunimjiReply>("/api/v2/tenants/"+encodeURIComponent(tenantId)+"/shops/"+encodeURIComponent(shopId)+"/munimji/command",{method:"POST",body:JSON.stringify(command)});
