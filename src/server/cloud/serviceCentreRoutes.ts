import { randomUUID } from "node:crypto";
import { Router } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES=["received","inspection","awaiting_approval","approved","in_progress","on_hold","ready","delivered","cancelled"] as const;
const TRANSITIONS:Record<string,string[]>={received:["inspection","cancelled"],inspection:["awaiting_approval","approved","cancelled"],awaiting_approval:["approved","on_hold","cancelled"],approved:["in_progress","on_hold"],in_progress:["on_hold","ready"],on_hold:["in_progress","cancelled"],ready:["delivered","in_progress"],delivered:[],cancelled:[]};
const MONEY=/^(?:0|[1-9]\\d{0,11})(?:\\.\\d{1,2})?$/;
function validText(v:unknown,max:number,required=false){return typeof v==="string"&&v.trim().length<=(max)&&(!required||v.trim().length>0);}
function isServiceShop(client:any,tenantId:string,shopId:string){return client.query("SELECT business_type FROM public.shops WHERE tenant_id=$1 AND id=$2",[tenantId,shopId]).then((r:any)=>r.rows[0]?.business_type==="service_center");}
export function createServiceCentreRouter(pool:CloudPgPool){
 const router=Router();router.use(createCloudSessionMiddleware(pool));
 router.get("/tenants/:tenantId/shops/:shopId/service/jobs",async(req,res,next)=>{try{
  const {tenantId,shopId}=req.params;if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
  const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"service.job.manage",async client=>{
   if(!await isServiceShop(client,tenantId,shopId))return{status:404,body:{error:"Service Centre workflows are available only for Service Centre mode."}};
   const status=typeof req.query.status==="string"?req.query.status:"";
   if(status&&!STATUSES.includes(status as any))return{status:400,body:{error:"Invalid job status filter."}};
   const rows=await client.query("SELECT j.*,COALESCE(jsonb_agg(jsonb_build_object('id',l.id,'lineType',l.line_type,'itemId',l.item_id,'description',l.description,'quantity',l.quantity::text,'unit',l.unit,'unitPrice',l.unit_price::text,'lineTotal',l.line_total::text)) FILTER(WHERE l.id IS NOT NULL),'[]'::jsonb) AS lines FROM public.service_jobs j LEFT JOIN public.service_job_lines l ON l.tenant_id=j.tenant_id AND l.shop_id=j.shop_id AND l.job_id=j.id WHERE j.tenant_id=$1 AND j.shop_id=$2 AND ($3='' OR j.status=$3) GROUP BY j.id ORDER BY j.received_at DESC LIMIT 300",[tenantId,shopId,status]);
   return{status:200,body:{items:rows.rows}};
  });res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
 }catch(e){next(e);}});
 router.post("/tenants/:tenantId/shops/:shopId/service/jobs",async(req,res,next)=>{try{
  const {tenantId,shopId}=req.params;const b=req.body as Record<string,any>;
  if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
  if(!b||!validText(b.jobNumber,60,true)||!validText(b.customerName,200)||!validText(b.customerPhone,40)||!validText(b.serviceCategory,100,true)||!validText(b.assetType,100,true)||!validText(b.assetBrand,100)||!validText(b.assetModel,120)||!validText(b.assetIdentifier,120)||!validText(b.complaint,3000,true)||!validText(b.technicianName,160)||!validText(b.internalNotes,3000)||!validText(b.expectedAt,40)||!MONEY.test(String(b.estimateAmount??"0"))||!MONEY.test(String(b.advanceAmount??"0"))||!Number.isSafeInteger(Number(b.warrantyDays??0))||Number(b.warrantyDays??0)<0||Number(b.warrantyDays??0)>3650||!Array.isArray(b.lines)||b.lines.length>100){res.status(400).json({error:"Please provide valid job, customer, asset and estimate details."});return;}
  const lines=b.lines.map((x:any)=>({lineType:String(x.lineType??"service"),itemId:x.itemId?String(x.itemId):null,description:String(x.description??"").trim(),quantity:String(x.quantity??"1"),unit:String(x.unit??"pcs"),unitPrice:String(x.unitPrice??"0")}));
  if(lines.some((x:any)=>!["service","part","labour","other"].includes(x.lineType)||(x.itemId&&!UUID.test(x.itemId))||!x.description||x.description.length>300||!/^(?:0|[1-9]\\d{0,8})(?:\\.\\d{1,3})?$/.test(x.quantity)||Number(x.quantity)<=0||!MONEY.test(x.unitPrice)||!validText(x.unit,20,true))){res.status(400).json({error:"One or more service/part lines are invalid."});return;}
  const total=lines.reduce((s:number,x:any)=>s+Number(x.quantity)*Number(x.unitPrice),0);
  const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"service.job.manage",async client=>{
   if(!await isServiceShop(client,tenantId,shopId))return{status:404,body:{error:"Service Centre workflows are available only for Service Centre mode."}};
   if(b.customerPartyId&&!UUID.test(String(b.customerPartyId)))return{status:400,body:{error:"Invalid customer."}};
   for(const l of lines){if(l.itemId){const item=await client.query("SELECT id FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,l.itemId]);if(!item.rows[0])return{status:400,body:{error:"A selected part does not belong to this shop."}};}}
   const id=randomUUID();const job=await client.query("INSERT INTO public.service_jobs(id,tenant_id,shop_id,job_number,expected_at,customer_party_id,customer_name_snapshot,customer_phone_snapshot,service_category,asset_type,asset_brand,asset_model,asset_identifier,asset_details,complaint,technician_name,estimate_amount,advance_amount,warranty_days,warranty_terms,internal_notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING *",[id,tenantId,shopId,b.jobNumber.trim(),b.expectedAt||null,b.customerPartyId||null,b.customerName.trim(),b.customerPhone.trim(),b.serviceCategory.trim(),b.assetType.trim(),b.assetBrand.trim(),b.assetModel.trim(),b.assetIdentifier.trim(),JSON.stringify(b.assetDetails&&typeof b.assetDetails==="object"&&!Array.isArray(b.assetDetails)?b.assetDetails:{}),b.complaint.trim(),b.technicianName.trim(),b.estimateAmount||"0",b.advanceAmount||"0",Number(b.warrantyDays||0),String(b.warrantyTerms||""),String(b.internalNotes||""),String(res.locals.cloudUserId)]);
   for(let i=0;i<lines.length;i++){const l=lines[i];await client.query("INSERT INTO public.service_job_lines(tenant_id,shop_id,job_id,line_number,line_type,item_id,description,quantity,unit,unit_price,line_total) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",[tenantId,shopId,id,i+1,l.lineType,l.itemId,l.description,l.quantity,l.unit,l.unitPrice,(Number(l.quantity)*Number(l.unitPrice)).toFixed(2)]);}
   const updated=await client.query("UPDATE public.service_jobs SET estimate_amount=GREATEST(estimate_amount,$4),updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING *",[tenantId,shopId,id,total.toFixed(2)]);
   await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'service.job.created','service_job',$4,$5::jsonb,$6)",[tenantId,shopId,String(res.locals.cloudUserId),id,JSON.stringify(updated.rows[0]),randomUUID()]);
   return{status:201,body:{job:updated.rows[0]}};
  });res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
 }catch(e){if((e as any)?.code==="23505"){res.status(409).json({error:"Job number already exists."});return;}next(e);}});
 router.patch("/tenants/:tenantId/shops/:shopId/service/jobs/:jobId/status",async(req,res,next)=>{try{
  const {tenantId,shopId,jobId}=req.params;const status=String((req.body as any)?.status??"");
  if(![tenantId,shopId,jobId].every(UUID.test.bind(UUID))||!STATUSES.includes(status as any)){res.status(400).json({error:"Valid IDs and job status are required."});return;}
  const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"service.job.manage",async client=>{
   if(!await isServiceShop(client,tenantId,shopId))return{status:404,body:{error:"Service Centre workflows are available only for Service Centre mode."}};
   const current=await client.query("SELECT * FROM public.service_jobs WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,jobId]);const job=current.rows[0] as any;
   if(!job)return{status:404,body:{error:"Job card not found."}};
   if(!TRANSITIONS[job.status]?.includes(status))return{status:409,body:{error:"This job status transition is not allowed."}};
   const updated=await client.query("UPDATE public.service_jobs SET status=$4,version=version+1,updated_at=now(),completed_at=CASE WHEN $4='delivered' THEN now() ELSE completed_at END WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING *",[tenantId,shopId,jobId,status]);
   await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'service.job.status_changed','service_job',$4,$5::jsonb,$6::jsonb,$7)",[tenantId,shopId,String(res.locals.cloudUserId),jobId,JSON.stringify(job),JSON.stringify(updated.rows[0]),randomUUID()]);
   return{status:200,body:{job:updated.rows[0]}};
  });res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
 }catch(e){next(e);}});
 return router;
}
