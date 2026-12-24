import { randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPES=new Set(["buy_x_get_y","percentage_discount","flat_discount","bill_slab_discount","cashback"]);
const TARGETS=new Set(["all","category","brand","item"]);
type OfferInput={title:string;type:string;targetType:string;targetValue?:string;buyQuantity?:number;freeQuantity?:number;freeItemId?:string;freeItemName?:string;discountPercent?:number;discountAmount?:number;cashbackPercent?:number;cashbackAmount?:number;maxCashbackAmount?:number;minBillAmount?:number;minItemQty?:number;startDate?:string;endDate?:string;isActive?:boolean;notes?:string};
function validDate(value:unknown){if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const d=new Date(value+"T00:00:00Z");return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value;}
function validate(body:unknown):{value:OfferInput|null;error:string}{
 if(!body||typeof body!=="object"||Array.isArray(body))return {value:null,error:"A promotion scheme object is required."};
 const b=body as Record<string,unknown>;
 const allowed=new Set(["title","type","targetType","targetValue","buyQuantity","freeQuantity","freeItemId","freeItemName","discountPercent","discountAmount","cashbackPercent","cashbackAmount","maxCashbackAmount","minBillAmount","minItemQty","startDate","endDate","isActive","notes"]);
 if(Object.keys(b).some(k=>!allowed.has(k)))return {value:null,error:"Unsupported promotion scheme properties were supplied."};
 if(typeof b.title!=="string"||b.title.trim().length<1||b.title.trim().length>160||typeof b.type!=="string"||!TYPES.has(b.type)||typeof b.targetType!=="string"||!TARGETS.has(b.targetType))return {value:null,error:"Scheme title, type or target is invalid."};
 if(b.targetType!=="all"&&(typeof b.targetValue!=="string"||!b.targetValue.trim()||b.targetValue.trim().length>160))return {value:null,error:"A target value is required for this scheme."};
 for(const k of ["buyQuantity","freeQuantity","discountPercent","discountAmount","cashbackPercent","cashbackAmount","maxCashbackAmount","minBillAmount","minItemQty"]){
  const v=b[k];if(v!==undefined&&(typeof v!=="number"||!Number.isFinite(v)||v<0))return {value:null,error:k+" must be a non-negative number."};
 }
 for(const k of ["discountPercent","cashbackPercent"])if(typeof b[k]==="number"&&(b[k] as number)>100)return {value:null,error:k+" cannot exceed 100."};
 if(b.type==="buy_x_get_y"&&(!(Number(b.buyQuantity)>0)||!(Number(b.freeQuantity)>0)))return {value:null,error:"Buy quantity and free quantity must be greater than zero."};
 if(b.type==="buy_x_get_y"&&!(typeof b.freeItemId==="string"&&b.freeItemId.trim())&&!(typeof b.freeItemName==="string"&&b.freeItemName.trim()))return {value:null,error:"A free item ID or free item name is required."};
 if(b.type==="percentage_discount"&&(typeof b.discountPercent!=="number"||b.discountPercent<=0))return {value:null,error:"A percentage discount greater than zero is required."};
 if((b.type==="flat_discount"||b.type==="bill_slab_discount")&&(typeof b.discountAmount!=="number"||b.discountAmount<=0))return {value:null,error:"A discount amount greater than zero is required."};
 if(b.type==="cashback"&&!(Number(b.cashbackPercent)>0||Number(b.cashbackAmount)>0))return {value:null,error:"A cashback percentage or amount greater than zero is required."};
 if(b.startDate!==undefined&&!validDate(b.startDate))return {value:null,error:"Start date must be a valid YYYY-MM-DD date."};
 if(b.endDate!==undefined&&b.endDate!==""&&!validDate(b.endDate))return {value:null,error:"End date must be a valid YYYY-MM-DD date."};
 if(typeof b.startDate==="string"&&typeof b.endDate==="string"&&b.endDate&&b.endDate<=b.startDate)return {value:null,error:"End date must be later than the start date."};
 if(b.freeItemId!==undefined&&b.freeItemId!==""&&(typeof b.freeItemId!=="string"||!UUID.test(b.freeItemId)))return {value:null,error:"Free item ID is invalid."};
 if(b.isActive!==undefined&&typeof b.isActive!=="boolean")return {value:null,error:"Active status must be true or false."};
 if(b.notes!==undefined&&(typeof b.notes!=="string"||b.notes.length>2000))return {value:null,error:"Notes cannot exceed 2000 characters."};
 return {value:b as OfferInput,error:""};
}
function toDb(v:OfferInput){
 const type=v.type==="buy_x_get_y"?"free_item":v.type==="cashback"?"cashback":v.type==="percentage_discount"?"percentage":"flat";
 const target=v.targetType==="all"?"all_items":v.targetType;
 const value=v.type==="percentage_discount"?v.discountPercent:v.type==="cashback"?(v.cashbackPercent||v.cashbackAmount):v.discountAmount;
 return {target,discountType:type,discountValue:value??null,config:{buyQuantity:v.buyQuantity??null,freeQuantity:v.freeQuantity??null,freeItemId:v.freeItemId||null,freeItemName:v.freeItemName||"",discountPercent:v.discountPercent??0,discountAmount:v.discountAmount??0,cashbackPercent:v.cashbackPercent??0,cashbackAmount:v.cashbackAmount??0,maxCashbackAmount:v.maxCashbackAmount??0}};
}
function dateOnly(value:unknown){if(!value)return "";const d=value instanceof Date?value:new Date(String(value));return Number.isNaN(d.getTime())?String(value).slice(0,10):d.toISOString().slice(0,10);}
function fromRow(r:any){
 const c=r.configuration||{},type=r.offer_type;
 return {id:r.id,title:r.name,type,targetType:r.target_type==="all_items"?"all":r.target_type,targetValue:r.target_id||"",buyQuantity:Number(c.buyQuantity||0),freeQuantity:Number(c.freeQuantity||0),freeItemId:c.freeItemId||"",freeItemName:c.freeItemName||"",discountPercent:Number(c.discountPercent||0),discountAmount:Number(c.discountAmount||0),cashbackPercent:Number(c.cashbackPercent||0),cashbackAmount:Number(c.cashbackAmount||0),maxCashbackAmount:Number(c.maxCashbackAmount||0),minBillAmount:Number(r.minimum_invoice_value||0),minItemQty:Number(r.minimum_quantity||0),startDate:dateOnly(r.starts_at),endDate:dateOnly(r.ends_at),isActive:Boolean(r.is_active),notes:String(c.notes||"")};
}
export function createOffersRouter(pool:CloudPgPool,sessionMiddleware:RequestHandler=createCloudSessionMiddleware(pool)){
 const router=Router();router.use(sessionMiddleware);
 router.get("/tenants/:tenantId/shops/:shopId/offers",async(req,res,next)=>{
  try{const {tenantId,shopId}=req.params;if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
   const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"offers.manage",async client=>{
    const rows=await client.query("SELECT id,name,offer_type,target_type,target_id,discount_type,discount_value::text,minimum_quantity::text,minimum_invoice_value::text,maximum_discount::text,starts_at,ends_at,is_active,configuration FROM public.offer_schemes WHERE tenant_id=$1 AND shop_id=$2 ORDER BY priority,created_at DESC",[tenantId,shopId]);
    return {items:rows.rows.map(fromRow)};
   });res.setHeader("Cache-Control","no-store");res.json(result);
  }catch(e){next(e);}
 });
 router.post("/tenants/:tenantId/shops/:shopId/offers",async(req,res,next)=>{
  try{const {tenantId,shopId}=req.params;if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
   const parsed=validate(req.body);if(!parsed.value){res.status(400).json({error:parsed.error});return;}const v=parsed.value,d=toDb(v);
   const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"offers.manage",async client=>{
    if(d.config.freeItemId){const item=await client.query("SELECT id FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true",[tenantId,shopId,d.config.freeItemId]);if(!item.rows.length)throw Object.assign(new Error("Free item is not active in this shop."),{status:400});}
    const row=await client.query("INSERT INTO public.offer_schemes (id,tenant_id,shop_id,name,offer_type,target_type,target_id,discount_type,discount_value,minimum_quantity,minimum_invoice_value,maximum_discount,starts_at,ends_at,is_active,configuration) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::date,$14::date,$15,$16::jsonb) RETURNING id,name,offer_type,target_type,target_id,discount_type,discount_value::text,minimum_quantity::text,minimum_invoice_value::text,maximum_discount::text,starts_at,ends_at,is_active,configuration",[randomUUID(),tenantId,shopId,v.title.trim(),v.type,d.target,v.targetValue?.trim()||null,d.discountType,d.discountValue,v.minItemQty??0,v.minBillAmount??0,v.maxCashbackAmount??null,v.startDate||null,v.endDate||null,v.isActive??true,JSON.stringify({...d.config,notes:v.notes||""})]);
    return {offer:fromRow(row.rows[0])};
   });res.status(201).json(result);
  }catch(e){const status=(e as any)?.status;if(status){res.status(status).json({error:(e as Error).message});return;}next(e);}
 });
 router.put("/tenants/:tenantId/shops/:shopId/offers/:offerId",async(req,res,next)=>{
  try{const {tenantId,shopId,offerId}=req.params;if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(offerId)){res.status(400).json({error:"Valid tenant, shop and offer IDs are required."});return;}
   const parsed=validate(req.body);if(!parsed.value){res.status(400).json({error:parsed.error});return;}const v=parsed.value,d=toDb(v);
   const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"offers.manage",async client=>{
    const row=await client.query("UPDATE public.offer_schemes SET name=$4,offer_type=$5,target_type=$6,target_id=$7,discount_type=$8,discount_value=$9,minimum_quantity=$10,minimum_invoice_value=$11,maximum_discount=$12,starts_at=$13::date,ends_at=$14::date,is_active=$15,configuration=$16::jsonb,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING id,name,offer_type,target_type,target_id,discount_type,discount_value::text,minimum_quantity::text,minimum_invoice_value::text,maximum_discount::text,starts_at,ends_at,is_active,configuration",[tenantId,shopId,offerId,v.title.trim(),v.type,d.target,v.targetValue?.trim()||null,d.discountType,d.discountValue,v.minItemQty??0,v.minBillAmount??0,v.maxCashbackAmount??null,v.startDate||null,v.endDate||null,v.isActive??true,JSON.stringify({...d.config,notes:v.notes||""})]);
    if(!row.rows.length)throw Object.assign(new Error("Promotion scheme was not found."),{status:404});return {offer:fromRow(row.rows[0])};
   });res.json(result);
  }catch(e){const status=(e as any)?.status;if(status){res.status(status).json({error:(e as Error).message});return;}next(e);}
 });
 router.patch("/tenants/:tenantId/shops/:shopId/offers/:offerId/status",async(req,res,next)=>{
  try{const {tenantId,shopId,offerId}=req.params;if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(offerId)||typeof req.body?.isActive!=="boolean"){res.status(400).json({error:"Valid IDs and an isActive boolean are required."});return;}
   const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"offers.manage",async client=>{
    const row=await client.query<{id:string;is_active:boolean}>("UPDATE public.offer_schemes SET is_active=$4,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING id,is_active",[tenantId,shopId,offerId,req.body.isActive]);if(!row.rows.length)throw Object.assign(new Error("Promotion scheme was not found."),{status:404});return {id:row.rows[0].id,isActive:row.rows[0].is_active};
   });res.json(result);
  }catch(e){const status=(e as any)?.status;if(status){res.status(status).json({error:(e as Error).message});return;}next(e);}
 });
 return router;
}
