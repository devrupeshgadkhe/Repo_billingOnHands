import { randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES=["received","inspection","awaiting_approval","approved","in_progress","on_hold","ready","delivered","cancelled"] as const;
const TRANSITIONS:Record<string,string[]>={received:["inspection","cancelled"],inspection:["awaiting_approval","approved","cancelled"],awaiting_approval:["approved","on_hold","cancelled"],approved:["in_progress","on_hold"],in_progress:["on_hold","ready"],on_hold:["in_progress","cancelled"],ready:["delivered","in_progress"],delivered:[],cancelled:[]};
const MONEY=/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/;
function validText(v:unknown,max:number,required=false){return typeof v==="string"&&v.trim().length<=(max)&&(!required||v.trim().length>0);}
function isServiceShop(client:any,tenantId:string,shopId:string){return client.query("SELECT business_type FROM public.shops WHERE tenant_id=$1 AND id=$2",[tenantId,shopId]).then((r:any)=>r.rows[0]?.business_type==="service_center");}
function withServiceShopTransaction(pool:CloudPgPool,context:{userId:string;tenantId:string;shopId:string},work:(client:any)=>Promise<any>){return withAuthorizedShopTransaction(pool,context,"service.job.manage",async client=>{await client.query("SET LOCAL statement_timeout='10s'");return work(client);});}
export function createServiceCentreRouter(pool:CloudPgPool,sessionMiddleware:RequestHandler=createCloudSessionMiddleware(pool)){
 const router=Router();router.use(sessionMiddleware);
 router.get("/tenants/:tenantId/shops/:shopId/service/jobs",async(req,res,next)=>{try{
  const {tenantId,shopId}=req.params;if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
  const result=await withServiceShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},async client=>{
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
  if(!b||!validText(b.jobNumber,60,true)||!validText(b.customerName,200)||!validText(b.customerPhone,40)||!validText(b.serviceCategory,100,true)||!validText(b.assetType,100,true)||!validText(b.assetBrand,100)||!validText(b.assetModel,120)||!validText(b.assetIdentifier,120)||!validText(b.complaint,3000,true)||!validText(b.diagnosis,3000)||!validText(b.workPerformed,3000)||!validText(b.technicianName,160)||!validText(b.internalNotes,3000)||!validText(b.expectedAt,40)||!MONEY.test(String(b.estimateAmount??"0"))||!MONEY.test(String(b.advanceAmount??"0"))||!Number.isSafeInteger(Number(b.warrantyDays??0))||Number(b.warrantyDays??0)<0||Number(b.warrantyDays??0)>3650||!Array.isArray(b.lines)||b.lines.length>100){res.status(400).json({error:"Please provide valid job, customer, asset and estimate details."});return;}
  const lines=b.lines.map((x:any)=>({lineType:String(x.lineType??"service"),itemId:x.itemId?String(x.itemId):null,description:String(x.description??"").trim(),quantity:String(x.quantity??"1"),unit:String(x.unit??"pcs"),unitPrice:String(x.unitPrice??"0")}));
  if(lines.some((x:any)=>!["service","part","labour","other"].includes(x.lineType)||(!x.itemId)||(x.itemId&&!UUID.test(x.itemId))||!x.description||x.description.length>300||!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/.test(x.quantity)||Number(x.quantity)<=0||!MONEY.test(x.unitPrice)||!validText(x.unit,20,true))){res.status(400).json({error:"One or more service/part lines are invalid."});return;}
  const total=lines.reduce((s:number,x:any)=>s+Number(x.quantity)*Number(x.unitPrice),0);
  const result=await withServiceShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},async client=>{
   if(!await isServiceShop(client,tenantId,shopId))return{status:404,body:{error:"Service Centre workflows are available only for Service Centre mode."}};
   if(b.customerPartyId&&!UUID.test(String(b.customerPartyId)))return{status:400,body:{error:"Invalid customer."}};
   if(b.customerPartyId){const customer=await client.query("SELECT id FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true AND party_type IN ('customer','both')",[tenantId,shopId,b.customerPartyId]);if(!customer.rows[0])return{status:400,body:{error:"Select an active customer party from this shop."}};}
   for(const l of lines){if(l.itemId){const item=await client.query("SELECT id,track_stock FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true",[tenantId,shopId,l.itemId]);if(!item.rows[0])return{status:400,body:{error:"A selected catalogue item does not belong to this shop or is inactive."}};if(l.lineType==="part"&&!item.rows[0].track_stock)return{status:400,body:{error:"Spare-part lines must use stock-tracked catalogue items."}};if(l.lineType!=="part"&&item.rows[0].track_stock)return{status:400,body:{error:"Service, labour and other charges must use non-stock catalogue items. Use the part line type for inventory items."}};}}
   const id=randomUUID();const job=await client.query("INSERT INTO public.service_jobs(id,tenant_id,shop_id,job_number,expected_at,customer_party_id,customer_name_snapshot,customer_phone_snapshot,service_category,asset_type,asset_brand,asset_model,asset_identifier,asset_details,complaint,diagnosis,work_performed,technician_name,estimate_amount,advance_amount,warranty_days,warranty_terms,internal_notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24) RETURNING *",[id,tenantId,shopId,b.jobNumber.trim(),b.expectedAt||null,b.customerPartyId||null,b.customerName.trim(),b.customerPhone.trim(),b.serviceCategory.trim(),b.assetType.trim(),b.assetBrand.trim(),b.assetModel.trim(),b.assetIdentifier.trim(),JSON.stringify(b.assetDetails&&typeof b.assetDetails==="object"&&!Array.isArray(b.assetDetails)?b.assetDetails:{}),b.complaint.trim(),String(b.diagnosis||""),String(b.workPerformed||""),b.technicianName.trim(),b.estimateAmount||"0",b.advanceAmount||"0",Number(b.warrantyDays||0),String(b.warrantyTerms||""),String(b.internalNotes||""),String(res.locals.cloudUserId)]);
   for(let i=0;i<lines.length;i++){const l=lines[i];await client.query("INSERT INTO public.service_job_lines(tenant_id,shop_id,job_id,line_number,line_type,item_id,description,quantity,unit,unit_price,line_total) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",[tenantId,shopId,id,i+1,l.lineType,l.itemId,l.description,l.quantity,l.unit,l.unitPrice,(Number(l.quantity)*Number(l.unitPrice)).toFixed(2)]);}
   const updated=await client.query("UPDATE public.service_jobs SET estimate_amount=GREATEST(estimate_amount,$4),updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING *",[tenantId,shopId,id,total.toFixed(2)]);
   await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'service.job.created','service_job',$4,$5::jsonb,$6)",[tenantId,shopId,String(res.locals.cloudUserId),id,JSON.stringify(updated.rows[0]),randomUUID()]);
   return{status:201,body:{job:updated.rows[0]}};
  });res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
 }catch(e){if((e as any)?.code==="23505"){res.status(409).json({error:"Job number already exists."});return;}next(e);}});
 router.patch("/tenants/:tenantId/shops/:shopId/service/jobs/:jobId",async(req,res,next)=>{try{
  const {tenantId,shopId,jobId}=req.params;const b=req.body as any;
  const allowed=new Set(["diagnosis","workPerformed","technicianName","expectedAt","estimateAmount","warrantyDays","warrantyTerms","internalNotes"]);
  if(![tenantId,shopId,jobId].every(x=>UUID.test(x))||!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).length===0||Object.keys(b).some(k=>!allowed.has(k))){res.status(400).json({error:"Only supported job inspection and work fields can be updated."});return;}
  if((b.diagnosis!==undefined&&!validText(b.diagnosis,3000))||(b.workPerformed!==undefined&&!validText(b.workPerformed,3000))||(b.technicianName!==undefined&&!validText(b.technicianName,160))||(b.expectedAt!==undefined&&b.expectedAt!==null&&!validText(b.expectedAt,40))||(b.estimateAmount!==undefined&&!MONEY.test(String(b.estimateAmount)))||(b.warrantyDays!==undefined&&(!Number.isSafeInteger(Number(b.warrantyDays))||Number(b.warrantyDays)<0||Number(b.warrantyDays)>3650))||(b.warrantyTerms!==undefined&&!validText(b.warrantyTerms,1000))||(b.internalNotes!==undefined&&!validText(b.internalNotes,3000))){res.status(400).json({error:"One or more job update fields are invalid."});return;}
  const result=await withServiceShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},async client=>{
   if(!await isServiceShop(client,tenantId,shopId))return{status:404,body:{error:"Service Centre mode is required."}};
   const current=await client.query("SELECT * FROM public.service_jobs WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,jobId]);const job=current.rows[0] as any;
   if(!job)return{status:404,body:{error:"Job card not found."}};
   if(job.invoice_id||["delivered","cancelled"].includes(job.status))return{status:409,body:{error:"A billed, delivered or cancelled job cannot be edited."}};
   const updated=await client.query("UPDATE public.service_jobs SET diagnosis=COALESCE($4,diagnosis),work_performed=COALESCE($5,work_performed),technician_name=COALESCE($6,technician_name),expected_at=CASE WHEN $7::boolean THEN $8::timestamptz ELSE expected_at END,estimate_amount=COALESCE($9,estimate_amount),warranty_days=COALESCE($10,warranty_days),warranty_terms=COALESCE($11,warranty_terms),internal_notes=COALESCE($12,internal_notes),version=version+1,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING *",[tenantId,shopId,jobId,b.diagnosis??null,b.workPerformed??null,b.technicianName??null,Object.hasOwn(b,"expectedAt"),b.expectedAt||null,b.estimateAmount??null,b.warrantyDays??null,b.warrantyTerms??null,b.internalNotes??null]);
   await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'service.job.details_updated','service_job',$4,$5::jsonb,$6::jsonb,$7)",[tenantId,shopId,String(res.locals.cloudUserId),jobId,JSON.stringify(job),JSON.stringify(updated.rows[0]),randomUUID()]);
   return{status:200,body:{job:updated.rows[0]}};
  });res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
 }catch(e){next(e);}});
 router.patch("/tenants/:tenantId/shops/:shopId/service/jobs/:jobId/status",async(req,res,next)=>{try{
  const {tenantId,shopId,jobId}=req.params;const status=String((req.body as any)?.status??"");
  if(![tenantId,shopId,jobId].every(UUID.test.bind(UUID))||!STATUSES.includes(status as any)){res.status(400).json({error:"Valid IDs and job status are required."});return;}
  const result=await withServiceShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},async client=>{
   if(!await isServiceShop(client,tenantId,shopId))return{status:404,body:{error:"Service Centre workflows are available only for Service Centre mode."}};
   const current=await client.query("SELECT * FROM public.service_jobs WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,jobId]);const job=current.rows[0] as any;
   if(!job)return{status:404,body:{error:"Job card not found."}};
   if(!TRANSITIONS[job.status]?.includes(status))return{status:409,body:{error:"This job status transition is not allowed."}};
   if(status==="delivered"&&!job.invoice_id)return{status:409,body:{error:"Post and link the final sales invoice before delivering this job."}};
   const updated=await client.query("UPDATE public.service_jobs SET status=$4,version=version+1,updated_at=now(),completed_at=CASE WHEN $4='delivered' THEN now() ELSE completed_at END WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING *",[tenantId,shopId,jobId,status]);
   await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'service.job.status_changed','service_job',$4,$5::jsonb,$6::jsonb,$7)",[tenantId,shopId,String(res.locals.cloudUserId),jobId,JSON.stringify(job),JSON.stringify(updated.rows[0]),randomUUID()]);
   return{status:200,body:{job:updated.rows[0]}};
  });res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
 }catch(e){next(e);}});

 router.post("/tenants/:tenantId/shops/:shopId/service/jobs/:jobId/invoice",async(req,res,next)=>{try{
  const {tenantId,shopId,jobId}=req.params;const invoiceId=String((req.body as any)?.invoiceId??"");
  if(![tenantId,shopId,jobId,invoiceId].every(x=>UUID.test(x))){res.status(400).json({error:"Valid tenant, shop, job and invoice IDs are required."});return;}
  const result=await withServiceShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},async client=>{
   if(!await isServiceShop(client,tenantId,shopId))return{status:404,body:{error:"Service Centre mode is required."}};
   const jobResult=await client.query("SELECT * FROM public.service_jobs WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,jobId]);
   const job=jobResult.rows[0] as any;if(!job)return{status:404,body:{error:"Job card not found."}};
   if(job.invoice_id)return{status:409,body:{error:"An invoice is already linked to this job card.",invoiceId:job.invoice_id}};
   if(!job.customer_party_id)return{status:409,body:{error:"Link an active customer party to the job card before billing."}};
   const invoiceResult=await client.query("SELECT id,document_type,party_id,invoice_number,status FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,invoiceId]);
   const invoice=invoiceResult.rows[0] as any;
   if(!invoice||invoice.document_type!=="sale"||!["posted","part_paid","paid"].includes(invoice.status))return{status:400,body:{error:"Select a valid posted sales invoice."}};
   if(job.customer_party_id&&invoice.party_id!==job.customer_party_id)return{status:400,body:{error:"Invoice customer does not match the job card customer."}};
   const updated=await client.query("UPDATE public.service_jobs SET invoice_id=$4,invoice_number_snapshot=$5,billed_at=now(),final_amount=(SELECT total_amount FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND id=$4),version=version+1,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING *",[tenantId,shopId,jobId,invoiceId,invoice.invoice_number]);
   await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'service.job.invoice_linked','service_job',$4,$5::jsonb,$6::jsonb,$7)",[tenantId,shopId,String(res.locals.cloudUserId),jobId,JSON.stringify(job),JSON.stringify(updated.rows[0]),randomUUID()]);
   return{status:200,body:{job:updated.rows[0],invoice:{id:invoice.id,invoiceNumber:invoice.invoice_number,status:invoice.status}}};
  });res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
 }catch(e){if((e as any)?.code==="23505"){res.status(409).json({error:"This invoice is already linked to another job card."});return;}next(e);}});
 router.get("/tenants/:tenantId/shops/:shopId/service/jobs/:jobId/warranty-claims",async(req,res,next)=>{try{
  const {tenantId,shopId,jobId}=req.params;if(![tenantId,shopId,jobId].every(x=>UUID.test(x))){res.status(400).json({error:"Valid tenant, shop and job IDs are required."});return;}
  const result=await withServiceShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},async client=>{
   if(!await isServiceShop(client,tenantId,shopId))return{status:404,body:{error:"Service Centre mode is required."}};
   const rows=await client.query("SELECT * FROM public.service_warranty_claims WHERE tenant_id=$1 AND shop_id=$2 AND job_id=$3 ORDER BY reported_at DESC",[tenantId,shopId,jobId]);
   return{status:200,body:{items:rows.rows}};
  });res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
 }catch(e){next(e);}});
 router.post("/tenants/:tenantId/shops/:shopId/service/jobs/:jobId/warranty-claims",async(req,res,next)=>{try{
  const {tenantId,shopId,jobId}=req.params;const b=req.body as any;
  if(![tenantId,shopId,jobId].every(x=>UUID.test(x))||!b||!validText(b.claimNumber,60,true)||!validText(b.issueDescription,3000,true)){res.status(400).json({error:"A claim number and issue description are required."});return;}
  const result=await withServiceShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},async client=>{
   if(!await isServiceShop(client,tenantId,shopId))return{status:404,body:{error:"Service Centre mode is required."}};
   const jobResult=await client.query("SELECT * FROM public.service_jobs WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,jobId]);const job=jobResult.rows[0] as any;
   if(!job)return{status:404,body:{error:"Job card not found."}};
   if(!job.invoice_id||Number(job.warranty_days)<=0||!job.billed_at)return{status:409,body:{error:"A billed job with an active warranty is required."}};
   const expiry=new Date(new Date(job.billed_at).getTime()+Number(job.warranty_days)*86400000);
   if(expiry.getTime()<Date.now())return{status:409,body:{error:"The job card warranty period has expired."}};
   const id=randomUUID();const claim=await client.query("INSERT INTO public.service_warranty_claims(id,tenant_id,shop_id,job_id,claim_number,issue_description,created_by,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$7) RETURNING *",[id,tenantId,shopId,jobId,b.claimNumber.trim(),b.issueDescription.trim(),String(res.locals.cloudUserId)]);
   await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'service.warranty_claim.created','service_warranty_claim',$4,$5::jsonb,$6)",[tenantId,shopId,String(res.locals.cloudUserId),id,JSON.stringify(claim.rows[0]),randomUUID()]);
   return{status:201,body:{claim:claim.rows[0],warrantyExpiresAt:expiry.toISOString()}};
  });res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
 }catch(e){if((e as any)?.code==="23505"){res.status(409).json({error:"Claim number already exists."});return;}next(e);}});
 router.patch("/tenants/:tenantId/shops/:shopId/service/warranty-claims/:claimId",async(req,res,next)=>{try{
  const {tenantId,shopId,claimId}=req.params;const b=req.body as any;const status=String(b?.status??"");const resolution=typeof b?.resolutionNotes==="string"?b.resolutionNotes.trim():"";
  const transitions:Record<string,string[]>={received:["inspection","rejected"],inspection:["approved","rejected"],approved:["in_progress","rejected"],in_progress:["resolved"],resolved:["closed"],rejected:[],closed:[]};
  if(![tenantId,shopId,claimId].every(x=>UUID.test(x))||!Object.hasOwn(transitions,status)&&!["received","inspection","approved","rejected","in_progress","resolved","closed"].includes(status)||resolution.length>3000){res.status(400).json({error:"Valid warranty claim status and resolution are required."});return;}
  const result=await withServiceShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},async client=>{
   if(!await isServiceShop(client,tenantId,shopId))return{status:404,body:{error:"Service Centre mode is required."}};
   const current=await client.query("SELECT * FROM public.service_warranty_claims WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,claimId]);const claim=current.rows[0] as any;
   if(!claim)return{status:404,body:{error:"Warranty claim not found."}};
   if(!transitions[claim.status]?.includes(status))return{status:409,body:{error:"This warranty claim transition is not allowed."}};
   if(status==="resolved"&&!resolution)return{status:400,body:{error:"Resolution notes are required to resolve a claim."}};
   const updated=await client.query("UPDATE public.service_warranty_claims SET status=$4,resolution_notes=$5,resolved_at=CASE WHEN $4='resolved' THEN now() ELSE resolved_at END,updated_by=$6,version=version+1,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING *",[tenantId,shopId,claimId,status,resolution,String(res.locals.cloudUserId)]);
   await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'service.warranty_claim.updated','service_warranty_claim',$4,$5::jsonb,$6::jsonb,$7)",[tenantId,shopId,String(res.locals.cloudUserId),claimId,JSON.stringify(claim),JSON.stringify(updated.rows[0]),randomUUID()]);
   return{status:200,body:{claim:updated.rows[0]}};
  });res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
 }catch(e){next(e);}});

 return router;
}
