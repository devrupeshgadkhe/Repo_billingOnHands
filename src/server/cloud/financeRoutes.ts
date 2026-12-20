import { Router, type RequestHandler } from "express";
import { createHash, randomUUID } from "node:crypto";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY=/^[A-Za-z0-9._:-]{16,128}$/;
const MONEY=/^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/;
export function createFinanceRouter(pool:CloudPgPool, sessionMiddleware:RequestHandler=createCloudSessionMiddleware(pool)){
 const router=Router();router.use(sessionMiddleware);
 router.get("/tenants/:tenantId/shops/:shopId/transactions",async(req,res,next)=>{
  try{
   const{tenantId,shopId}=req.params,from=typeof req.query.from==="string"?req.query.from:"",to=typeof req.query.to==="string"?req.query.to:"",type=typeof req.query.type==="string"?req.query.type:"";
   if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
   if(type&&!["expense","income"].includes(type)){res.status(400).json({error:"Transaction type is invalid."});return;}
   if((from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to)){res.status(400).json({error:"Transaction date range is invalid."});return;}
   const rows=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"reports.financial.read",client=>client.query(
    "SELECT id,transaction_date,transaction_type,category,amount::text,payment_mode,notes,created_at FROM public.misc_transactions WHERE tenant_id=$1 AND shop_id=$2 AND ($3='' OR transaction_type=$3) AND ($4='' OR transaction_date>=$4::date) AND ($5='' OR transaction_date<=$5::date) ORDER BY transaction_date DESC,created_at DESC LIMIT 500",
    [tenantId,shopId,type,from,to]));
   res.setHeader("Cache-Control","no-store");res.json({items:rows.rows});
  }catch(error){next(error);}
 });
 router.post("/tenants/:tenantId/shops/:shopId/transactions",async(req,res,next)=>{
  try{
   const{tenantId,shopId}=req.params,key=req.get("idempotency-key"),body=req.body as Record<string,unknown>|null;
   if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
   if(!key||!IDEMPOTENCY.test(key)){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
   if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"A finance transaction is required."});return;}
   const allowed=new Set(["transactionDate","transactionType","category","amount","paymentMode","notes"]);
   if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Transaction contains unsupported properties."});return;}
   const transactionDate=typeof body.transactionDate==="string"?body.transactionDate:"",transactionType=String(body.transactionType??""),category=typeof body.category==="string"?body.category.trim():"",amount=String(body.amount??""),paymentMode=String(body.paymentMode??""),notes=typeof body.notes==="string"?body.notes.trim():"";
   if(!/^\d{4}-\d{2}-\d{2}$/.test(transactionDate)||Number.isNaN(Date.parse(transactionDate+"T00:00:00Z"))||!["expense","income"].includes(transactionType)||!category||category.length>100||!MONEY.test(amount)||Number(amount)<=0||!["cash","bank","upi","card","other"].includes(paymentMode)||notes.length>1000){res.status(400).json({error:"Date, type, category, positive amount and payment mode are required."});return;}
   const canonical={transactionDate,transactionType,category,amount,paymentMode,notes},hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),userId=String(res.locals.cloudUserId);
   const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"finance.transaction.manage",async client=>{
    await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
    const inserted=await client.query<{id:string}>("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",[tenantId,shopId,key,hash]);
    if(!inserted.rows[0]){
     const prior=await client.query<{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null}>("SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);
     const row=prior.rows[0];if(row?.request_hash===hash&&row.response_status&&row.response_body)return{status:row.response_status,body:row.response_body};
     return{status:409,body:{error:"Idempotency key conflict."}};
    }
    const created=await client.query<{id:string}>("INSERT INTO public.misc_transactions(tenant_id,shop_id,transaction_date,transaction_type,category,amount,payment_mode,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",[tenantId,shopId,transactionDate,transactionType,category,amount,paymentMode,notes,userId]);
    const id=created.rows[0]?.id;if(!id)throw new Error("Finance transaction could not be saved.");
    const transaction={id,transactionDate,transactionType,category,amount,paymentMode,notes};
    const responseBody={transaction};
    await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,$4,'misc_transaction',$5,$6::jsonb,$7)",[tenantId,shopId,userId,transactionType==="expense"?"finance.expense.created":"finance.income.created",id,JSON.stringify(transaction),randomUUID()]);
    await client.query("UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(responseBody)]);
    return{status:201,body:responseBody};
   });
   res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
  }catch(error){if((error as {code?:string}).code==="23514"){res.status(400).json({error:"Transaction violates a database constraint."});return;}next(error);}
 });
 return router;
}
