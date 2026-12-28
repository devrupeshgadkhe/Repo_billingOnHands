import { createHash, randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgClient, CloudPgPool } from "./tenantTransaction.ts";
import { hasShopCapability } from "./shopAuthorization.ts";
import { calculateInvoiceOffer, type InvoiceOfferCandidate } from "./invoiceOfferEngine.ts";
import { readCloudLoyaltyConfig } from "./loyaltySettingsRoutes.ts";
import { summarizeNetPaymentActivity } from "./paymentReportEngine.ts";
import { planPaymentReversal } from "./paymentReversalEngine.ts";
import { checkCloudInvoiceScanAvailability, CloudInvoiceScannerError, parseCloudInvoice, validateCloudInvoiceScanInput } from "./cloudInvoiceScanner.ts";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY=/^[A-Za-z0-9._:-]{16,128}$/;
const MONEY=/^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/;
const QTY=/^(?:0|[1-9]\d{0,12})(?:\.\d{1,3})?$/;
type Line={itemId:string;quantity:string;unitPrice:string;discountAmount:string;gstRate:string};
type Payment={amount:string;paymentMode:"cash"|"bank"|"upi"|"card"|"cheque"|"other";referenceNumber:string;notes:string};
async function reserve(client:CloudPgClient,tenantId:string,shopId:string,key:string,hash:string){
 await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
 const inserted=await client.query<{id:string}>("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",[tenantId,shopId,key,hash]);
 if(inserted.rows[0])return{created:true as const};
 const prior=await client.query<{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null}>("SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);
 const row=prior.rows[0];if(row?.request_hash===hash&&row.response_status&&row.response_body)return{replay:{status:row.response_status,body:row.response_body}};
 return{conflict:true as const};
}
function save(client:CloudPgClient,t:string,s:string,k:string,status:number,body:Record<string,unknown>){return client.query("UPDATE public.idempotency_keys SET response_status=$4,response_body=$5::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[t,s,k,status,JSON.stringify(body)]);}
export function parseMoneyCents(value: string): bigint | null {
 const match = /^(0|[1-9]\d{0,15})(?:\.(\d{1,2}))?$/.exec(value);
 if (!match) return null;
 return BigInt(match[1]!) * 100n + BigInt((match[2] ?? "").padEnd(2, "0") || "0");
}
export function parsePositiveMoneyCents(value: string): bigint | null {
 const cents = parseMoneyCents(value);
 return cents !== null && cents > 0n ? cents : null;
}
export function formatMoneyCents(value: bigint): string {
 if (value < 0n) throw new RangeError("Money cannot be negative.");
 return (value / 100n).toString() + "." + (value % 100n).toString().padStart(2, "0");
}
export function formatSignedMoneyCents(value: bigint): string {
 const negative = value < 0n;
 const absolute = negative ? -value : value;
 return (negative ? "-" : "") + formatMoneyCents(absolute);
}
function round2(n:number){return Math.round((n+Number.EPSILON)*100)/100;}
function parseMilliPoints(value: string): bigint | null {
 const match = /^(-?)(0|[1-9]\d{0,14})(?:\.(\d{1,3}))?$/.exec(value);
 if (!match) return null;
 const fraction = (match[3] ?? "").padEnd(3, "0");
 const amount = BigInt(match[2]) * 1000n + BigInt(fraction || "0");
 return match[1] === "-" ? -amount : amount;
}
function formatMilliPoints(value: bigint): string {
 const negative = value < 0n;
 const absolute = negative ? -value : value;
 return (negative ? "-" : "") + (absolute / 1000n).toString() + "." + (absolute % 1000n).toString().padStart(3, "0");
}
function allocateDiscountCents(amounts:number[],discount:number):number[]{
 const cents=amounts.map(x=>Math.round(x*100)),total=cents.reduce((a,b)=>a+b,0);
 if(!Number.isSafeInteger(discount)||discount<0||discount>total||total<=0)throw new Error("Invalid loyalty discount allocation.");
 const parts=cents.map((value,index)=>{const exact=discount*value/total;return{index,cents:Math.floor(exact),remainder:exact-Math.floor(exact)};});
 let left=discount-parts.reduce((a,x)=>a+x.cents,0);
 parts.sort((a,b)=>b.remainder-a.remainder||a.index-b.index);
 for(let i=0;i<parts.length&&left>0;i++,left--)parts[i]!.cents++;
 parts.sort((a,b)=>a.index-b.index);
 return parts.map(x=>x.cents);
}
type ChallanInvoiceMatchLine = { itemId: string; quantity: string; unitPrice: string; gstRate: string; discountAmount: string };
type SourceChallanLine = { item_id: string | null; godown_id: string | null; quantity: string; unit_price: string; gst_rate: string };
export function shouldCheckInvoiceStockAvailability(documentType: string, sourceChallanId: string | null): boolean {
 return documentType === "sale" && sourceChallanId === null;
}
export function shouldPostInvoiceStock(documentType: string, sourceChallanId: string | null): boolean {
 return sourceChallanId === null;
}
export function challanLinesMatchInvoice(lines: ChallanInvoiceMatchLine[], sourceLines: SourceChallanLine[], godownId: string): boolean {
 return sourceLines.length === lines.length && lines.every((line,index)=>{
  const sourceLine=sourceLines[index];
  return !!sourceLine&&sourceLine.item_id===line.itemId&&sourceLine.godown_id===godownId&&
   Number(sourceLine.quantity).toFixed(3)===Number(line.quantity).toFixed(3)&&
   Number(sourceLine.unit_price).toFixed(4)===Number(line.unitPrice).toFixed(4)&&
   Number(sourceLine.gst_rate).toFixed(3)===Number(line.gstRate).toFixed(3)&&
   Number(line.discountAmount)===0;
 });
}

export function isValidIsoDate(value:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const parsed=new Date(value+"T00:00:00.000Z");return !Number.isNaN(parsed.getTime())&&parsed.toISOString().slice(0,10)===value;}
export function createInvoiceRouter(pool:CloudPgPool,sessionMiddleware:RequestHandler=createCloudSessionMiddleware(pool)){

 const router=Router();router.use(sessionMiddleware);
 router.get("/tenants/:tenantId/shops/:shopId/invoices/scan-status",async(req,res,next)=>{
  try{
   const{tenantId,shopId}=req.params,documentType=typeof req.query.documentType==="string"?req.query.documentType:"purchase";
   if(!UUID.test(tenantId)||!UUID.test(shopId)||!["sale","purchase"].includes(documentType)){res.status(400).json({available:false,error:"Valid tenant, shop and document type are required."});return;}
   await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},documentType==="sale"?"sales.create":"purchase.create",async()=>true);
   const available=await checkCloudInvoiceScanAvailability(process.env.GEMINI_API_KEY);
   res.setHeader("Cache-Control","no-store");res.json({available});
  }catch(error){next(error);}
 });
 router.post("/tenants/:tenantId/shops/:shopId/invoices/scan",async(req,res,next)=>{
  try{
   const{tenantId,shopId}=req.params,documentType=typeof req.query.documentType==="string"?req.query.documentType:"purchase";
   if(!UUID.test(tenantId)||!UUID.test(shopId)||!["sale","purchase"].includes(documentType)){res.status(400).json({error:"Valid tenant, shop and document type are required."});return;}
   await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},documentType==="sale"?"sales.create":"purchase.create",async()=>true);
   const input=validateCloudInvoiceScanInput(req.body);
   const invoice=await parseCloudInvoice(input,process.env.GEMINI_API_KEY);
   res.setHeader("Cache-Control","no-store");res.json({invoice});
  }catch(error){
   if(error instanceof CloudInvoiceScannerError){res.status(error.status).json({error:error.message});return;}
   next(error);
  }
 });
 router.get("/tenants/:tenantId/shops/:shopId/invoices",async(req,res,next)=>{
  try{
   const{tenantId,shopId}=req.params,documentType=typeof req.query.documentType==="string"?req.query.documentType:"";
   if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
   if(documentType&&!["sale","purchase"].includes(documentType)){res.status(400).json({error:"Document type is invalid."});return;}
   const listCapability=documentType==="purchase"?"purchase.create":documentType==="sale"?"sales.create":"reports.operational.read";
   const rows=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},listCapability,client=>
    client.query("SELECT i.id,i.invoice_number,i.document_type,i.document_date,i.party_name_snapshot,i.subtotal::text,i.discount_total::text,i.tax_total::text,i.total_amount::text,i.paid_amount::text,i.remaining_amount::text,i.status,i.payment_type,i.notes,i.points_earned::text,i.points_redeemed::text,i.points_discount::text,ao.offer_name_snapshot AS applied_offer_name,ao.offer_type_snapshot AS applied_offer_type,ao.discount_amount::text AS applied_offer_discount FROM public.invoices i LEFT JOIN LATERAL (SELECT offer_name_snapshot,offer_type_snapshot,discount_amount FROM public.invoice_applied_offers o WHERE o.tenant_id=i.tenant_id AND o.shop_id=i.shop_id AND o.invoice_id=i.id LIMIT 1) ao ON true WHERE i.tenant_id=$1 AND i.shop_id=$2 AND i.document_type IN ('sale','purchase') AND i.status IN ('posted','part_paid','paid') AND ($3='' OR i.document_type=$3) ORDER BY i.document_date DESC,i.created_at DESC LIMIT 200",[tenantId,shopId,documentType]));
   res.setHeader("Cache-Control","no-store");res.json({items:rows.rows});
  }catch(error){next(error);}
 });
 router.post("/tenants/:tenantId/shops/:shopId/invoices",async(req,res,next)=>{
  try{
   const{tenantId,shopId}=req.params,key=req.get("idempotency-key"),body=req.body as Record<string,unknown>|null;
   if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
   if(!key||!IDEMPOTENCY.test(key)){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
   if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"An invoice document is required."});return;}
   const allowed=new Set(["documentType","invoiceNumber","invoiceDate","partyId","godownId","billingMode","notes","sourceChallanId","lines","payments","pointsToRedeem"]);
   if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Invoice contains unsupported properties."});return;}
   const documentType=String(body.documentType??"");
   if(documentType!=="sale"&&documentType!=="purchase"){res.status(400).json({error:"Document type must be sale or purchase."});return;}
   const invoiceNumber=typeof body.invoiceNumber==="string"?body.invoiceNumber.trim():"";
   const invoiceDate=typeof body.invoiceDate==="string"?body.invoiceDate:"";
   const partyId=String(body.partyId??""),godownId=String(body.godownId??""),sourceChallanId=body.sourceChallanId===undefined?null:String(body.sourceChallanId);
   const billingMode=body.billingMode===undefined?"gst":String(body.billingMode);
   const notes=typeof body.notes==="string"?body.notes.trim():"";
    const pointsToRedeem=body.pointsToRedeem===undefined?"0":String(body.pointsToRedeem);
    if(!/^(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/.test(pointsToRedeem)){res.status(400).json({error:"Points to redeem must be a non-negative value with at most three decimal places."});return;}
    const pointsToRedeemMilli=parseMilliPoints(pointsToRedeem);
    if(pointsToRedeemMilli===null||pointsToRedeemMilli<0n){res.status(400).json({error:"Points to redeem are invalid."});return;}
    if(pointsToRedeemMilli>0n&&(documentType!=="sale"||sourceChallanId!==null)){res.status(400).json({error:"Points can only be redeemed on direct sales invoices."});return;}
    if(!invoiceNumber||invoiceNumber.length>80||!isValidIsoDate(invoiceDate)||!UUID.test(partyId)||!UUID.test(godownId)||(sourceChallanId!==null&&!UUID.test(sourceChallanId))||!["gst","non_gst"].includes(billingMode)||notes.length>2000){res.status(400).json({error:"Invoice number, date, party, stock location and billing mode are required."});return;}
   if(!Array.isArray(body.lines)||body.lines.length<1||body.lines.length>200){res.status(400).json({error:"At least one and at most 200 invoice lines are required."});return;}
   if(body.payments!==undefined&&(!Array.isArray(body.payments)||body.payments.length>20)){res.status(400).json({error:"At most 20 payment entries are allowed."});return;}
   let lines:Line[],payments:Payment[];
   try{
    lines=body.lines.map((v,index)=>{
     if(!v||typeof v!=="object"||Array.isArray(v))throw new TypeError("Invoice line "+(index+1)+" is invalid.");
     const r=v as Record<string,unknown>,itemId=String(r.itemId??"");
     const quantity=String(r.quantity??""),unitPrice=String(r.unitPrice??""),discountAmount=String(r.discountAmount??"0"),gstRate=String(r.gstRate??"0");
     if(!UUID.test(itemId)||!QTY.test(quantity)||Number(quantity)<=0||!MONEY.test(unitPrice)||!MONEY.test(discountAmount)||! /^(?:0|[1-9]\d{0,2})(?:\.\d{1,3})?$/.test(gstRate)||Number(gstRate)>100)throw new TypeError("Invoice line "+(index+1)+" has invalid item, quantity, price, discount or GST rate.");
     if(billingMode==="non_gst"&&Number(gstRate)!==0)throw new TypeError("Non-GST invoices must use a zero GST rate.");
     if(Number(discountAmount)>Number(quantity)*Number(unitPrice))throw new TypeError("Line discount cannot exceed the line value.");
     return{itemId,quantity,unitPrice,discountAmount,gstRate};
    });
    payments=(body.payments as unknown[]|undefined??[]).map((v,index)=>{
     if(!v||typeof v!=="object"||Array.isArray(v))throw new TypeError("Payment "+(index+1)+" is invalid.");
     const r=v as Record<string,unknown>,amount=String(r.amount??""),paymentMode=String(r.paymentMode??"");
     const referenceNumber=typeof r.referenceNumber==="string"?r.referenceNumber.trim():"",paymentNotes=typeof r.notes==="string"?r.notes.trim():"";
     if(!MONEY.test(amount)||parsePositiveMoneyCents(amount)===null||!["cash","bank","upi","card","cheque","other"].includes(paymentMode)||referenceNumber.length>120||paymentNotes.length>500)throw new TypeError("Payment "+(index+1)+" has invalid amount, mode or reference.");
     return{amount,paymentMode:paymentMode as Payment["paymentMode"],referenceNumber,notes:paymentNotes};
    });
   }catch(error){res.status(400).json({error:error instanceof Error?error.message:"Invoice details are invalid."});return;}
   const canonical={documentType,invoiceNumber,invoiceDate,partyId,godownId,billingMode,notes,sourceChallanId,lines,payments,...(body.pointsToRedeem===undefined?{}:{pointsToRedeem:formatMilliPoints(pointsToRedeemMilli)})};
   const hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),userId=String(res.locals.cloudUserId);
   const capability=documentType==="sale"?"sales.create":"purchase.create";
   const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},capability,async client=>{
    const shop=await client.query<{business_type:string;timezone:string}>("SELECT business_type,timezone FROM public.shops WHERE tenant_id=$1 AND id=$2",[tenantId,shopId]);
    if(!shop.rows[0])return{status:404,body:{error:"Shop was not found."}};
    if(shop.rows[0].business_type==="wine_shop")return{status:404,body:{error:"Use the dedicated Wine Shop transaction workflows for this business mode."}};
    const idem=await reserve(client,tenantId,shopId,key,hash);
    if("conflict" in idem)return{status:409,body:{error:"Idempotency key conflict."}};
    if("replay" in idem)return idem.replay;
    if(payments.length){
     const membership=await client.query<{role:string;permissions:unknown}>("SELECT role,permissions FROM public.shop_memberships WHERE tenant_id=$1 AND shop_id=$2 AND user_id=$3 AND status='active' LIMIT 1",[tenantId,shopId,userId]);
     const paymentCapability=documentType==="sale"?"payment.receive":"payment.make";
     if(!membership.rows[0]||!hasShopCapability(membership.rows[0].role,membership.rows[0].permissions,paymentCapability)){const out={error:"Payment permission is required for this invoice."};await save(client,tenantId,shopId,key,403,out);return{status:403,body:out};}
    }

    const party=await client.query<{id:string;name:string;gstin:string;state:string;party_type:string}>("SELECT id,name,gstin,state,party_type FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true",[tenantId,shopId,partyId]);
    const p=party.rows[0];
    if(!p||!(documentType==="sale"?["customer","both"]:["supplier","both"]).includes(p.party_type)){const out={error:"Selected party is not an active party of the required type."};await save(client,tenantId,shopId,key,400,out);return{status:400,body:out};}
    let loyaltyPointsEarned = "0.000";
    let loyaltyPointsRedeemed = "0.000";
    let loyaltyPointsDiscount = "0.00";
    let loyaltyBalanceAfter: string | null = null;
    let loyaltyBalance: bigint | null = null;
    let loyaltyEarnedMilli = 0n;
    let invoiceLoyaltyConfig: ReturnType<typeof readCloudLoyaltyConfig> | null = null;
    if (documentType === "sale") {
     const settings = await client.query<{setting_value: unknown}>(
      "SELECT setting_value FROM public.shop_settings WHERE tenant_id=$1 AND shop_id=$2 AND setting_key='loyalty_config'",
      [tenantId, shopId]
     );
     const loyaltyConfig = readCloudLoyaltyConfig(settings.rows[0]?.setting_value);
     invoiceLoyaltyConfig=loyaltyConfig;
     if(pointsToRedeemMilli>0n&&!loyaltyConfig.enabled){const out={error:"Loyalty is disabled for this shop."};await save(client,tenantId,shopId,key,400,out);return{status:400,body:out};}
     if (loyaltyConfig.enabled) {
      const lockedParty = await client.query<{id:string}>(
       "SELECT id FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true FOR UPDATE",
       [tenantId, shopId, partyId]
      );
      if (!lockedParty.rows[0]) {
       const out={error:"Selected customer is no longer active."};
       await save(client,tenantId,shopId,key,409,out);
       return{status:409,body:out};
      }
      const current = await client.query<{balance:string}>(
       "SELECT COALESCE(SUM(points_delta),0)::text AS balance FROM public.loyalty_ledger_entries WHERE tenant_id=$1 AND shop_id=$2 AND party_id=$3",
       [tenantId,shopId,partyId]
      );
      const balance = parseMilliPoints(current.rows[0]?.balance ?? "0");
      if (balance === null || balance < 0n) throw new Error("Stored loyalty balance is outside the supported precision.");
      loyaltyBalance=balance;
      if(pointsToRedeemMilli>0n){
       const minimum=BigInt(Math.round(loyaltyConfig.minPointsToRedeem*1000));
       if(pointsToRedeemMilli<minimum){const out={error:"Minimum redemption is "+formatMilliPoints(minimum)+" points."};await save(client,tenantId,shopId,key,400,out);return{status:400,body:out};}
       if(pointsToRedeemMilli>balance){const out={error:"Insufficient loyalty points.",availablePoints:formatMilliPoints(balance)};await save(client,tenantId,shopId,key,409,out);return{status:409,body:out};}
      }
      const grossAmount = lines.reduce((sum,line) => sum + Number(line.quantity) * Number(line.unitPrice), 0);
      const earned = Math.floor((grossAmount / 100) * loyaltyConfig.pointsPer100Rupees);
      if (!Number.isSafeInteger(earned) || earned < 0 || earned > 999999999999999) {
       const out={error:"Calculated loyalty points exceed the supported invoice limit."};
       await save(client,tenantId,shopId,key,400,out);
       return{status:400,body:out};
      }
      if (earned > 0) {
       loyaltyEarnedMilli=BigInt(earned)*1000n;
       loyaltyPointsEarned=formatMilliPoints(loyaltyEarnedMilli);
      }
     }
    }
    const godown=await client.query("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,godownId]);
    if(!godown.rows[0]){const out={error:"Stock location was not found for this shop."};await save(client,tenantId,shopId,key,400,out);return{status:400,body:out};}
    if(sourceChallanId&&documentType!=="sale"){const out={error:"Only a sales invoice can be created from a Delivery Challan."};await save(client,tenantId,shopId,key,400,out);return{status:400,body:out};}
    if(sourceChallanId){
     const challan=await client.query<{id:string;status:string;party_id:string|null;billing_mode:string}>("SELECT id,status,party_id,billing_mode FROM public.delivery_challans WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,sourceChallanId]);
     const source=challan.rows[0];
     if(!source||source.status!=="dispatched"||source.party_id!==partyId||source.billing_mode!==billingMode){const out={error:"The Delivery Challan must be dispatched and match the selected party and billing mode."};await save(client,tenantId,shopId,key,409,out);return{status:409,body:out};}
     const sourceLines=await client.query<{item_id:string|null;godown_id:string|null;quantity:string;unit_price:string;gst_rate:string}>("SELECT item_id,godown_id,quantity::text,unit_price::text,gst_rate::text FROM public.challan_lines WHERE tenant_id=$1 AND shop_id=$2 AND challan_id=$3 ORDER BY line_number",[tenantId,shopId,sourceChallanId]);
     const matches=challanLinesMatchInvoice(lines,sourceLines.rows,godownId);
     if(!matches){const out={error:"Invoice lines must exactly match the dispatched Delivery Challan; discounts or changed quantities/prices are not allowed during conversion."};await save(client,tenantId,shopId,key,409,out);return{status:409,body:out};}
    }
    const profile=await client.query<{state:string}>("SELECT state FROM public.business_profiles WHERE tenant_id=$1 AND shop_id=$2",[tenantId,shopId]);
    const sameState=(profile.rows[0]?.state??"").trim().toLowerCase()===(p.state??"").trim().toLowerCase();
    const itemRows=await client.query<{id:string;name:string;hsn:string;base_unit:string;purchase_price:string;sale_price:string;gst_rate:string;track_stock:boolean;category:string|null;brand:string|null}>(
     "SELECT id,name,hsn,base_unit,purchase_price::text,sale_price::text,gst_rate::text,track_stock,category,brand FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=ANY($3::uuid[]) AND is_active=true",
     [tenantId,shopId,lines.map(x=>x.itemId)]);
    const itemMap=new Map(itemRows.rows.map(x=>[x.id,x]));
    if(itemMap.size!==new Set(lines.map(x=>x.itemId)).size){const out={error:"Every invoice line must reference an active product in this shop."};await save(client,tenantId,shopId,key,400,out);return{status:400,body:out};}
    let appliedOffer:ReturnType<typeof calculateInvoiceOffer>=null;
    if(documentType==="sale"&&!sourceChallanId){
     const offerRows=await client.query<InvoiceOfferCandidate>(
      "SELECT id,name,offer_type,target_type,target_id,discount_type,discount_value::text,minimum_quantity::text,minimum_invoice_value::text,maximum_discount::text,CASE WHEN starts_at IS NULL THEN NULL ELSE to_char((starts_at AT TIME ZONE $4)::date,'YYYY-MM-DD') END AS starts_at,CASE WHEN ends_at IS NULL THEN NULL ELSE to_char((ends_at AT TIME ZONE $4)::date,'YYYY-MM-DD') END AS ends_at,priority FROM public.offer_schemes WHERE tenant_id=$1 AND shop_id=$2 AND is_active=true AND offer_type IN ('percentage_discount','flat_discount','bill_slab_discount') AND (starts_at IS NULL OR (starts_at AT TIME ZONE $4)::date <= $3::date) AND (ends_at IS NULL OR (ends_at AT TIME ZONE $4)::date >= $3::date) ORDER BY priority,id",
      [tenantId,shopId,invoiceDate,shop.rows[0].timezone]);
     const candidates=lines.map(line=>{
      const item=itemMap.get(line.itemId)!;
      return{itemId:line.itemId,category:item.category,brand:item.brand,quantity:Number(line.quantity),grossAmount:round2(Number(line.quantity)*Number(line.unitPrice)),existingDiscount:Number(line.discountAmount)};
     });
     appliedOffer=calculateInvoiceOffer(offerRows.rows,candidates,invoiceDate);
    }
    const prepared=lines.map((line,index)=>{
     const item=itemMap.get(line.itemId)!;
     const gross=Number(line.quantity)*Number(line.unitPrice);
     const offerDiscount=appliedOffer?.lineDiscounts[index]??0;
     const discount=round2(Number(line.discountAmount)+offerDiscount),taxable=round2(gross-discount);
     const tax=billingMode==="gst"?round2(taxable*Number(line.gstRate)/100):0;
     const cgst=billingMode==="gst"&&sameState?round2(tax/2):0,sgst=billingMode==="gst"&&sameState?round2(tax-cgst):0,igst=billingMode==="gst"&&!sameState?tax:0;
     return{...line,discountAmount:discount.toFixed(2),offerDiscountAmount:offerDiscount,item,taxable,tax,cgst,sgst,igst,total:round2(taxable+tax)};
    });
    if(pointsToRedeemMilli>0n){
      if(loyaltyBalance===null||!invoiceLoyaltyConfig)throw new Error("Loyalty balance unavailable.");
      // Keep point-to-currency conversion in integer arithmetic. A valid loyalty
      // balance can exceed Number's exact-integer range even when the final
      // discount is still within the invoice's safe currency range.
      const redemptionRateMicros=BigInt(Math.round(invoiceLoyaltyConfig.redemptionRate*1_000_000));
      const discountCentsBig=(pointsToRedeemMilli*redemptionRateMicros+5_000_000n)/10_000_000n;
      const taxableCents=Math.round(prepared.reduce((a,x)=>a+x.taxable,0)*100);
      if(!Number.isSafeInteger(taxableCents)||taxableCents<0)throw new Error("Invoice taxable amount exceeds the supported currency precision.");
      const maximumPercentageMicros=BigInt(Math.round(invoiceLoyaltyConfig.maxRedemptionPercentage*1_000_000));
      const maxCentsBig=BigInt(taxableCents)*maximumPercentageMicros/100_000_000n;
      const maxCents=Number(maxCentsBig);
      if(discountCentsBig<=0n||discountCentsBig>maxCentsBig||discountCentsBig>BigInt(taxableCents)){const out={error:"Redemption exceeds the maximum allowed invoice discount.",maximumDiscount:(maxCents/100).toFixed(2)};await save(client,tenantId,shopId,key,400,out);return{status:400,body:out};}
      if(discountCentsBig>BigInt(Number.MAX_SAFE_INTEGER))throw new Error("Loyalty discount exceeds the supported currency precision.");
      const discountCents=Number(discountCentsBig);
      const allocation=allocateDiscountCents(prepared.map(x=>x.taxable),discountCents);
      for(let i=0;i<prepared.length;i++){const line=prepared[i]!,part=allocation[i]??0;line.discountAmount=(Number(line.discountAmount)+part/100).toFixed(2);line.taxable=(Math.round(line.taxable*100)-part)/100;line.tax=billingMode==="gst"?round2(line.taxable*Number(line.gstRate)/100):0;line.cgst=billingMode==="gst"&&sameState?round2(line.tax/2):0;line.sgst=billingMode==="gst"&&sameState?round2(line.tax-line.cgst):0;line.igst=billingMode==="gst"&&!sameState?line.tax:0;line.total=round2(line.taxable+line.tax);}
      loyaltyPointsRedeemed=formatMilliPoints(pointsToRedeemMilli);loyaltyPointsDiscount=(discountCents/100).toFixed(2);loyaltyBalanceAfter=formatMilliPoints(loyaltyBalance-pointsToRedeemMilli+loyaltyEarnedMilli);
     }else if(loyaltyBalance!==null&&loyaltyEarnedMilli>0n){loyaltyBalanceAfter=formatMilliPoints(loyaltyBalance+loyaltyEarnedMilli);}
     const required=new Map<string,number>();
    if(shouldCheckInvoiceStockAvailability(documentType,sourceChallanId))for(const line of prepared)if(line.item.track_stock)required.set(line.itemId,(required.get(line.itemId)??0)+Number(line.quantity));
    const balances=new Map<string,number>();
    for(const [itemId,qty] of required){
     const row=await client.query<{quantity:string}>("SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL FOR UPDATE",[tenantId,shopId,itemId,godownId]);
     const available=Number(row.rows[0]?.quantity??0);balances.set(itemId,available);
     if(available<qty){const out={error:"Insufficient stock for this sale.",itemId,available:available.toFixed(3),required:qty.toFixed(3)};await save(client,tenantId,shopId,key,409,out);return{status:409,body:out};}
    }
    const subtotal=round2(prepared.reduce((a,x)=>a+Number(x.quantity)*Number(x.unitPrice),0)),discountTotal=round2(prepared.reduce((a,x)=>a+Number(x.discountAmount),0)),taxableSubtotal=round2(prepared.reduce((a,x)=>a+x.taxable,0)),taxTotal=round2(prepared.reduce((a,x)=>a+x.tax,0)),cgstTotal=round2(prepared.reduce((a,x)=>a+x.cgst,0)),sgstTotal=round2(prepared.reduce((a,x)=>a+x.sgst,0)),igstTotal=round2(prepared.reduce((a,x)=>a+x.igst,0)),total=round2(taxableSubtotal+taxTotal);
    const totalCents=parseMoneyCents(total.toFixed(2));
    const paidCents=payments.reduce((sum,payment)=>sum+(parsePositiveMoneyCents(payment.amount)??0n),0n);
    if(totalCents===null||paidCents>totalCents){const out={error:"Payments cannot exceed the invoice total."};await save(client,tenantId,shopId,key,400,out);return{status:400,body:out};}
    const paid=formatMoneyCents(paidCents),remaining=formatMoneyCents(totalCents-paidCents);
    const modes=new Set(payments.map(x=>x.paymentMode));
    const paymentType=payments.length===0?"unpaid":modes.size>1?"mixed":modes.has("cash")?"cash":"bank";
    const status=paidCents===0n?"posted":paidCents===totalCents?"paid":"part_paid";
    const invoice=await client.query<{id:string}>(
     "INSERT INTO public.invoices(tenant_id,shop_id,invoice_number,document_type,document_date,party_id,party_name_snapshot,party_gstin_snapshot,subtotal,discount_total,tax_total,cgst_total,sgst_total,igst_total,total_amount,paid_amount,remaining_amount,status,payment_type,billing_mode,notes,source_challan_id,created_by,points_earned,points_redeemed,points_discount,posted_at) "+
     "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,now()) RETURNING id",
     [tenantId,shopId,invoiceNumber,documentType,invoiceDate,partyId,p.name,p.gstin,subtotal.toFixed(2),discountTotal.toFixed(2),taxTotal.toFixed(2),cgstTotal.toFixed(2),sgstTotal.toFixed(2),igstTotal.toFixed(2),total.toFixed(2),paid,remaining,status,paymentType,billingMode,notes,sourceChallanId,userId,loyaltyPointsEarned,loyaltyPointsRedeemed,loyaltyPointsDiscount]);
    const invoiceId=invoice.rows[0]?.id;if(!invoiceId)throw new Error("Invoice could not be posted.");
    if(pointsToRedeemMilli>0n){await client.query("INSERT INTO public.loyalty_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,points_delta,points_balance_after,source_invoice_id,source_reference,description,actor_user_id) VALUES($1,$2,$3,$4,'redeemed',$5,$6,$7,$8,$9,$10)",[tenantId,shopId,partyId,invoiceDate,formatMilliPoints(-pointsToRedeemMilli),formatMilliPoints((loyaltyBalance??0n)-pointsToRedeemMilli),invoiceId,invoiceNumber,"Points redeemed on sales invoice "+invoiceNumber,userId]);}
     if(loyaltyEarnedMilli>0n){await client.query("INSERT INTO public.loyalty_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,points_delta,points_balance_after,source_invoice_id,source_reference,description,actor_user_id) VALUES($1,$2,$3,$4,'earned',$5,$6,$7,$8,$9,$10)",[tenantId,shopId,partyId,invoiceDate,loyaltyPointsEarned,loyaltyBalanceAfter,invoiceId,invoiceNumber,"Points earned on sales invoice "+invoiceNumber,userId]);}
    if(appliedOffer){
     await client.query("INSERT INTO public.invoice_applied_offers(tenant_id,shop_id,invoice_id,offer_id,offer_name_snapshot,offer_type_snapshot,target_snapshot,benefit_snapshot,discount_amount,awarded_items_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,'[]'::jsonb)",
      [tenantId,shopId,invoiceId,appliedOffer.offerId,appliedOffer.offerName,appliedOffer.offerType,JSON.stringify({targetType:appliedOffer.targetType,targetId:appliedOffer.targetId,eligibleLineIndexes:appliedOffer.eligibleLineIndexes}),JSON.stringify({discountAmount:appliedOffer.discountAmount,lineDiscounts:appliedOffer.lineDiscounts}),appliedOffer.discountAmount.toFixed(2)]);
    }
    const savedLines=[];
    for(let index=0;index<prepared.length;index++){
     const line=prepared[index]!,inserted=await client.query<{id:string}>(
      "INSERT INTO public.invoice_lines(tenant_id,shop_id,invoice_id,line_number,item_id,item_name_snapshot,hsn_snapshot,quantity,unit,unit_price,discount_amount,gst_rate,amount_before_tax,tax_amount,cgst_amount,sgst_amount,igst_amount,total_amount,extra_snapshot) "+
      "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb) RETURNING id",
      [tenantId,shopId,invoiceId,index+1,line.itemId,line.item.name,line.item.hsn,line.quantity,line.item.base_unit,line.unitPrice,line.discountAmount,line.gstRate,line.taxable.toFixed(2),line.tax.toFixed(2),line.cgst.toFixed(2),line.sgst.toFixed(2),line.igst.toFixed(2),line.total.toFixed(2),JSON.stringify({documentType,offerDiscountAmount:line.offerDiscountAmount})]);
     const lineId=inserted.rows[0]?.id;if(!lineId)throw new Error("Invoice line could not be created.");
     if(line.item.track_stock&&shouldPostInvoiceStock(documentType,sourceChallanId)){
      const delta=documentType==="sale"?-Number(line.quantity):Number(line.quantity);
      await client.query("INSERT INTO public.stock_balances(tenant_id,shop_id,item_id,godown_id,batch_id,quantity) VALUES($1,$2,$3,$4,NULL,0) ON CONFLICT(tenant_id,shop_id,item_id,godown_id,batch_id) DO NOTHING",[tenantId,shopId,line.itemId,godownId]);
      await client.query("UPDATE public.stock_balances SET quantity=quantity+$5,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",[tenantId,shopId,line.itemId,godownId,delta.toFixed(3)]);
      const cost=documentType==="purchase"?line.unitPrice:line.item.purchase_price;
      await client.query("INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,source_line_id,unit_cost,occurred_at,actor_user_id,reason) VALUES($1,$2,$3,$4,NULL,$5,$6,$7,'invoice',$8,$9,$10,($11::date::timestamp AT TIME ZONE $12),$13,$14)",
       [tenantId,shopId,line.itemId,godownId,documentType,delta.toFixed(3),line.item.base_unit,invoiceId,lineId,cost,invoiceDate,shop.rows[0].timezone,userId,documentType==="sale"?"Cloud sales invoice":"Cloud purchase invoice"]);
     }
     savedLines.push({id:lineId,itemId:line.itemId,itemName:line.item.name,quantity:line.quantity,unit:line.item.base_unit,unitPrice:line.unitPrice,discountAmount:line.discountAmount,gstRate:line.gstRate,totalAmount:line.total.toFixed(2)});
    }
    if(sourceChallanId){
     const converted=await client.query<{id:string}>("UPDATE public.delivery_challans SET status='converted',converted_invoice_id=$4,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND status='dispatched' RETURNING id",[tenantId,shopId,sourceChallanId,invoiceId]);
     if(!converted.rows[0])throw new Error("Delivery Challan conversion state changed unexpectedly.");
    }
    await client.query("INSERT INTO public.party_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,debit_amount,credit_amount,signed_amount,source_type,source_id,description,actor_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'invoice',$9,$10,$11)",
     [tenantId,shopId,partyId,invoiceDate,documentType==="sale"?"sale_invoice":"purchase_invoice",documentType==="sale"?total.toFixed(2):"0",documentType==="purchase"?total.toFixed(2):"0",(documentType==="sale"?total:-total).toFixed(2),invoiceId,documentType==="sale"?"Sales invoice "+invoiceNumber:"Purchase invoice "+invoiceNumber,userId]);
    const savedPayments=[];
    for(const payment of payments){
     const pmt=await client.query<{id:string}>("INSERT INTO public.payments(tenant_id,shop_id,party_id,payment_date,direction,amount,payment_mode,reference_number,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
      [tenantId,shopId,partyId,invoiceDate,documentType==="sale"?"received":"paid",payment.amount,payment.paymentMode,payment.referenceNumber||null,payment.notes||null,userId]);
     const paymentId=pmt.rows[0]?.id;if(!paymentId)throw new Error("Payment record could not be created.");
     await client.query("INSERT INTO public.payment_allocations(tenant_id,shop_id,payment_id,invoice_id,allocated_amount) VALUES($1,$2,$3,$4,$5)",[tenantId,shopId,paymentId,invoiceId,payment.amount]);
     await client.query("INSERT INTO public.party_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,debit_amount,credit_amount,signed_amount,source_type,source_id,description,actor_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'invoice_payment',$9,$10,$11)",
      [tenantId,shopId,partyId,invoiceDate,documentType==="sale"?"payment_received":"payment_made",documentType==="sale"?"0":payment.amount,documentType==="sale"?payment.amount:"0",(documentType==="sale"?"-":"")+formatMoneyCents(parsePositiveMoneyCents(payment.amount)!),paymentId,"Payment against invoice "+invoiceNumber,userId]);
     savedPayments.push({id:paymentId,amount:payment.amount,paymentMode:payment.paymentMode,referenceNumber:payment.referenceNumber||null});
    }
    const responseBody={invoice:{id:invoiceId,invoiceNumber,documentType,invoiceDate,partyId,partyName:p.name,sourceChallanId,billingMode,subtotal:subtotal.toFixed(2),discountTotal:discountTotal.toFixed(2),taxTotal:taxTotal.toFixed(2),totalAmount:total.toFixed(2),paidAmount:paid,remainingAmount:remaining,status,paymentType,pointsEarned:loyaltyPointsEarned,pointsRedeemed:loyaltyPointsRedeemed,pointsDiscount:loyaltyPointsDiscount,appliedOffer:appliedOffer?{id:appliedOffer.offerId,name:appliedOffer.offerName,type:appliedOffer.offerType,discountAmount:appliedOffer.discountAmount.toFixed(2)}:null,lines:savedLines,payments:savedPayments}};
    await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,$4,'invoice',$5,$6::jsonb,$7)",
     [tenantId,shopId,userId,documentType==="sale"?"invoice.sale.posted":"invoice.purchase.posted",invoiceId,JSON.stringify(responseBody),randomUUID()]);
    await save(client,tenantId,shopId,key,201,responseBody);return{status:201,body:responseBody};
   });
   res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
  }catch(error){if((error as {code?:string}).code==="23505"){res.status(409).json({error:"Invoice number or idempotency key already exists."});return;}if((error as {code?:string}).code==="23514"||(error as {code?:string}).code==="23503"){res.status(400).json({error:"Invoice data violates a database constraint."});return;}next(error);}
 });

 router.get("/tenants/:tenantId/shops/:shopId/invoices/:invoiceId/payments",async(req,res,next)=>{
  try{
   const{tenantId,shopId,invoiceId}=req.params;
   if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(invoiceId)){res.status(400).json({error:"Valid tenant, shop and invoice IDs are required."});return;}
   const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"shop.profile.read",async client=>{
    const invoice=await client.query<{id:string;document_type:string}>(
     "SELECT id,document_type FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND document_type IN ('sale','purchase')",
     [tenantId,shopId,invoiceId]);
    const original=invoice.rows[0];
    if(!original)return{status:404,body:{error:"Invoice was not found."}};
    const paymentCapability=original.document_type==="sale"?"payment.receive":"payment.make";
    const membership=await client.query<{role:string;permissions:unknown}>(
     "SELECT role,permissions FROM public.shop_memberships WHERE tenant_id=$1 AND shop_id=$2 AND user_id=$3 AND status='active' LIMIT 1",
     [tenantId,shopId,String(res.locals.cloudUserId)]);
    if(!membership.rows[0]||!hasShopCapability(membership.rows[0].role,membership.rows[0].permissions,paymentCapability)){
     return{status:403,body:{error:"Payment permission is required to view this invoice's payment history."}};
    }
    const reversalSchema=await client.query<{available:boolean}>(
     "SELECT to_regclass('public.payment_reversals') IS NOT NULL AND to_regclass('public.payment_allocation_reversals') IS NOT NULL AS available");
    const rows=reversalSchema.rows[0]?.available
     ?await client.query(
      "SELECT p.id,p.payment_date::text,p.direction,p.amount::text,p.payment_mode,p.reference_number,p.notes,p.created_at,pa.id AS allocation_id,pa.allocated_amount::text,COALESCE(sum(par.allocated_amount),0)::numeric(18,2)::text AS reversed_allocated_amount,(pa.allocated_amount-COALESCE(sum(par.allocated_amount),0))::numeric(18,2)::text AS net_allocated_amount,COALESCE(json_agg(json_build_object('id',pr.id,'reversal_date',pr.reversal_date::text,'amount',par.allocated_amount::text,'reason',pr.reason) ORDER BY pr.reversal_date,pr.created_at,pr.id) FILTER(WHERE pr.id IS NOT NULL),'[]'::json) AS reversals FROM public.payment_allocations pa JOIN public.payments p ON p.tenant_id=pa.tenant_id AND p.shop_id=pa.shop_id AND p.id=pa.payment_id LEFT JOIN public.payment_allocation_reversals par ON par.tenant_id=pa.tenant_id AND par.shop_id=pa.shop_id AND par.payment_allocation_id=pa.id LEFT JOIN public.payment_reversals pr ON pr.tenant_id=par.tenant_id AND pr.shop_id=par.shop_id AND pr.id=par.payment_reversal_id WHERE pa.tenant_id=$1 AND pa.shop_id=$2 AND pa.invoice_id=$3 GROUP BY p.id,pa.id ORDER BY p.payment_date DESC,p.created_at DESC,p.id DESC",
      [tenantId,shopId,invoiceId])
     :await client.query(
      "SELECT p.id,p.payment_date::text,p.direction,p.amount::text,p.payment_mode,p.reference_number,p.notes,p.created_at,pa.id AS allocation_id,pa.allocated_amount::text,'0.00'::text AS reversed_allocated_amount,pa.allocated_amount::text AS net_allocated_amount,'[]'::json AS reversals FROM public.payment_allocations pa JOIN public.payments p ON p.tenant_id=pa.tenant_id AND p.shop_id=pa.shop_id AND p.id=pa.payment_id WHERE pa.tenant_id=$1 AND pa.shop_id=$2 AND pa.invoice_id=$3 ORDER BY p.payment_date DESC,p.created_at DESC,p.id DESC",
      [tenantId,shopId,invoiceId]);
    return{status:200,body:{items:rows.rows}};
   });
   res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
  }catch(error){next(error);}
 });

 router.post("/tenants/:tenantId/shops/:shopId/invoices/:invoiceId/payments",async(req,res,next)=>{
  try{
   const{tenantId,shopId,invoiceId}=req.params,key=req.get("idempotency-key"),body=req.body as Record<string,unknown>|null;
   if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(invoiceId)){res.status(400).json({error:"Valid tenant, shop and invoice IDs are required."});return;}
   if(!key||!IDEMPOTENCY.test(key)){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
   if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"A payment object is required."});return;}
   const allowed=new Set(["paymentDate","amount","paymentMode","referenceNumber","notes"]);
   if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Payment contains unsupported properties."});return;}
   const paymentDate=typeof body.paymentDate==="string"?body.paymentDate:"";
   const amount=String(body.amount??""),paymentMode=String(body.paymentMode??"");
   const referenceNumber=typeof body.referenceNumber==="string"?body.referenceNumber.trim():"",notes=typeof body.notes==="string"?body.notes.trim():"";
   const amountCents=parsePositiveMoneyCents(amount);
   if(!isValidIsoDate(paymentDate)||!MONEY.test(amount)||amountCents===null||!["cash","bank","upi","card","cheque","other"].includes(paymentMode)||referenceNumber.length>120||notes.length>500){res.status(400).json({error:"Payment date, positive amount, supported mode and valid reference are required."});return;}
   const canonical={paymentDate,amount,paymentMode,referenceNumber,notes},hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),userId=String(res.locals.cloudUserId);
   const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId}, "shop.profile.read",async client=>{
    const shop=await client.query<{business_type:string}>("SELECT business_type FROM public.shops WHERE tenant_id=$1 AND id=$2",[tenantId,shopId]);
    if(!shop.rows[0])return{status:404,body:{error:"Shop was not found."}};
    if(shop.rows[0].business_type==="wine_shop")return{status:404,body:{error:"Use the dedicated Wine Shop settlement workflow for this business mode."}};
    const invoice=await client.query<{id:string;document_type:string;invoice_number:string;party_id:string;paid_amount:string;remaining_amount:string;status:string;payment_type:string}>(
     "SELECT id,document_type,invoice_number,party_id,paid_amount::text,remaining_amount::text,status,payment_type FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND document_type IN ('sale','purchase') FOR UPDATE",
     [tenantId,shopId,invoiceId]);
    const original=invoice.rows[0];
    if(!original)return{status:404,body:{error:"Invoice was not found."}};
    const capability=original.document_type==="sale"?"payment.receive":"payment.make";
    const membership=await client.query<{role:string;permissions:unknown}>("SELECT role,permissions FROM public.shop_memberships WHERE tenant_id=$1 AND shop_id=$2 AND user_id=$3 AND status='active' LIMIT 1",[tenantId,shopId,userId]);
    if(!membership.rows[0]||!hasShopCapability(membership.rows[0].role,membership.rows[0].permissions,capability)){
      return{status:403,body:{error:"Payment permission is required for this invoice."}};
    }
    const idem=await reserve(client,tenantId,shopId,key,hash);
    if("conflict" in idem)return{status:409,body:{error:"Idempotency key conflict."}};
    if("replay" in idem)return idem.replay;
    if(!["posted","part_paid"].includes(original.status)||Number(original.remaining_amount)<=0){const out={error:"This invoice has no outstanding balance."};await save(client,tenantId,shopId,key,409,out);return{status:409,body:out};}
    const paidCents=parseMoneyCents(original.paid_amount),remainingCents=parseMoneyCents(original.remaining_amount);
    if(amountCents===null||amountCents<=0n||paidCents===null||remainingCents===null)throw new Error("Stored invoice or payment amount has invalid precision.");
    if(amountCents>remainingCents){const out={error:"Payment cannot exceed the outstanding invoice balance.",remainingAmount:original.remaining_amount};await save(client,tenantId,shopId,key,409,out);return{status:409,body:out};}
    const payment=await client.query<{id:string}>(
     "INSERT INTO public.payments(tenant_id,shop_id,party_id,payment_date,direction,amount,payment_mode,reference_number,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id",
     [tenantId,shopId,original.party_id,paymentDate,original.document_type==="sale"?"received":"paid",amount,paymentMode,referenceNumber||null,notes||null,userId]);
    const paymentId=payment.rows[0]?.id;if(!paymentId)throw new Error("Payment record could not be created.");
    await client.query("INSERT INTO public.payment_allocations(tenant_id,shop_id,payment_id,invoice_id,allocated_amount) VALUES($1,$2,$3,$4,$5)",[tenantId,shopId,paymentId,invoiceId,amount]);
    const paidCentsAfter=paidCents+amountCents,remainingCentsAfter=remainingCents-amountCents,paid=formatMoneyCents(paidCentsAfter),remaining=formatMoneyCents(remainingCentsAfter),status=remainingCentsAfter===0n?"paid":"part_paid";
    const modeClass=paymentMode==="cash"?"cash":"bank",paymentType=original.payment_type==="unpaid"?modeClass:original.payment_type==="mixed"||original.payment_type!==modeClass?"mixed":original.payment_type;
    await client.query("UPDATE public.invoices SET paid_amount=$4,remaining_amount=$5,status=$6,payment_type=$7,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,invoiceId,paid,remaining,status,paymentType]);
    await client.query("INSERT INTO public.party_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,debit_amount,credit_amount,signed_amount,source_type,source_id,description,actor_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'invoice_payment',$9,$10,$11)",
     [tenantId,shopId,original.party_id,paymentDate,original.document_type==="sale"?"payment_received":"payment_made",original.document_type==="purchase"?amount:"0",original.document_type==="sale"?amount:"0",(original.document_type==="sale"?"-":"")+formatMoneyCents(amountCents),paymentId,"Payment against invoice "+original.invoice_number,userId]);
    const responseBody={payment:{id:paymentId,invoiceId,invoiceNumber:original.invoice_number,paymentDate,amount,paymentMode,paidAmount:paid,remainingAmount:remaining,status}};
    await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'invoice.payment.posted','payment',$4,$5::jsonb,$6)",[tenantId,shopId,userId,paymentId,JSON.stringify(responseBody),randomUUID()]);
    await save(client,tenantId,shopId,key,201,responseBody);return{status:201,body:responseBody};
   });
   res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
  }catch(error){if((error as {code?:string}).code==="23505"){res.status(409).json({error:"Payment or idempotency key already exists."});return;}next(error);}
 });

 router.post("/tenants/:tenantId/shops/:shopId/payments/:paymentId/reversals",async(req,res,next)=>{
  try{
   const{tenantId,shopId,paymentId}=req.params,key=req.get("idempotency-key"),body=req.body as Record<string,unknown>|null;
   if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(paymentId)){res.status(400).json({error:"Valid tenant, shop and payment IDs are required."});return;}
   if(!key||!IDEMPOTENCY.test(key)){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
   if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"A reversal object is required."});return;}
   if(Object.keys(body).some(k=>!["reversalDate","amount","reason"].includes(k))){res.status(400).json({error:"Reversal contains unsupported properties."});return;}
   const reversalDate=typeof body.reversalDate==="string"?body.reversalDate:"",amount=String(body.amount??""),reason=typeof body.reason==="string"?body.reason.trim():"";
   if(!isValidIsoDate(reversalDate)||!MONEY.test(amount)||parsePositiveMoneyCents(amount)===null||reason.length<3||reason.length>500){res.status(400).json({error:"A valid reversal date, positive amount and reason (3–500 characters) are required."});return;}
   const canonical={paymentId,reversalDate,amount,reason},hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),userId=String(res.locals.cloudUserId);
   const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"payment.reverse",async client=>{
    const schema=await client.query<{available:boolean}>("SELECT to_regclass('public.payment_reversals') IS NOT NULL AND to_regclass('public.payment_allocation_reversals') IS NOT NULL AS available");
    if(schema.rows[0]?.available!==true)return{status:503,body:{error:"Payment reversal is not enabled until the cloud database migration is applied."}};
    const paymentResult=await client.query<{id:string;party_id:string;direction:"received"|"paid";amount:string}>("SELECT id,party_id,direction,amount::text FROM public.payments WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,paymentId]);
    const payment=paymentResult.rows[0];if(!payment)return{status:404,body:{error:"Payment was not found."}};
    const idem=await reserve(client,tenantId,shopId,key,hash);if("conflict" in idem)return{status:409,body:{error:"Idempotency key conflict."}};if("replay" in idem)return idem.replay;
    const prior=await client.query<{amount:string}>("SELECT COALESCE(sum(amount),0)::numeric(18,2)::text AS amount FROM public.payment_reversals WHERE tenant_id=$1 AND shop_id=$2 AND payment_id=$3",[tenantId,shopId,paymentId]);
    const allocations=await client.query<{allocation_id:string;invoice_id:string;allocated_amount:string;invoice_number:string;document_type:"sale"|"purchase";party_id:string;paid_amount:string;remaining_amount:string;status:string}>(
     "SELECT pa.id AS allocation_id,pa.invoice_id,pa.allocated_amount::text,i.invoice_number,i.document_type,i.party_id,i.paid_amount::text,i.remaining_amount::text,i.status FROM public.payment_allocations pa JOIN public.invoices i ON i.tenant_id=pa.tenant_id AND i.shop_id=pa.shop_id AND i.id=pa.invoice_id WHERE pa.tenant_id=$1 AND pa.shop_id=$2 AND pa.payment_id=$3 ORDER BY pa.created_at,pa.id FOR UPDATE OF pa,i",[tenantId,shopId,paymentId]);
    const ids=allocations.rows.map(row=>row.allocation_id);
    const historical=ids.length?await client.query<{payment_allocation_id:string;amount:string}>("SELECT payment_allocation_id,COALESCE(sum(allocated_amount),0)::numeric(18,2)::text AS amount FROM public.payment_allocation_reversals WHERE tenant_id=$1 AND shop_id=$2 AND payment_allocation_id=ANY($3::uuid[]) GROUP BY payment_allocation_id",[tenantId,shopId,ids]):{rows:[],rowCount:0};
    const reversed=new Map(historical.rows.map(row=>[row.payment_allocation_id,row.amount]));
    const plan=planPaymentReversal({paymentAmount:payment.amount,alreadyReversedAmount:prior.rows[0]?.amount??"0.00",requestedReversalAmount:amount,allocations:allocations.rows.map(row=>({allocationId:row.allocation_id,invoiceId:row.invoice_id,allocatedAmount:row.allocated_amount,alreadyReversedAmount:reversed.get(row.allocation_id)??"0.00"}))});
    for(const row of allocations.rows){
     if(row.party_id!==payment.party_id)throw new RangeError("Payment allocation party does not match its source invoice.");
     if((payment.direction==="received"&&row.document_type!=="sale")||(payment.direction==="paid"&&row.document_type!=="purchase"))throw new RangeError("Payment direction does not match its source invoice.");
     if(!["posted","part_paid","paid"].includes(row.status))throw new RangeError("Payment allocation references an invoice that cannot be adjusted.");
    }
    const header=await client.query<{id:string}>("INSERT INTO public.payment_reversals(tenant_id,shop_id,payment_id,reversal_date,amount,reason,idempotency_key,actor_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",[tenantId,shopId,paymentId,reversalDate,amount,reason,key,userId]);
    const reversalId=header.rows[0]?.id;if(!reversalId)throw new Error("Payment reversal record could not be created.");
    const byInvoice=new Map<string,{amount:bigint;row:(typeof allocations.rows)[number]}>();
    for(const planned of plan.allocationReversals){
     const source=allocations.rows.find(row=>row.allocation_id===planned.allocationId);if(!source)throw new Error("Payment allocation changed while reversal was being planned.");
     await client.query("INSERT INTO public.payment_allocation_reversals(tenant_id,shop_id,payment_reversal_id,payment_id,payment_allocation_id,invoice_id,allocated_amount) VALUES($1,$2,$3,$4,$5,$6,$7)",[tenantId,shopId,reversalId,paymentId,planned.allocationId,planned.invoiceId,planned.amount]);
     const existing=byInvoice.get(source.invoice_id);byInvoice.set(source.invoice_id,{amount:(existing?.amount??0n)+parseMoneyCents(planned.amount)!,row:source});
    }
    const invoiceAdjustments=[];
    for(const [invoiceId,entry] of byInvoice){
     const paidCents=parseMoneyCents(entry.row.paid_amount),remainingCents=parseMoneyCents(entry.row.remaining_amount);
     if(paidCents===null||remainingCents===null||paidCents<entry.amount)throw new RangeError("Invoice payment balance is inconsistent with its allocation reversal.");
     const paidAfter=paidCents-entry.amount,remainingAfter=remainingCents+entry.amount,paid=formatMoneyCents(paidAfter),remaining=formatMoneyCents(remainingAfter),status=paidAfter===0n?"posted":"part_paid";
     await client.query("UPDATE public.invoices SET paid_amount=$4,remaining_amount=$5,status=$6,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,invoiceId,paid,remaining,status]);
     const sale=entry.row.document_type==="sale";
     await client.query("INSERT INTO public.party_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,debit_amount,credit_amount,signed_amount,source_type,source_id,description,actor_user_id) VALUES($1,$2,$3,$4,'reversal',$5,$6,$7,'payment_reversal',$8,$9,$10)",
      [tenantId,shopId,payment.party_id,reversalDate,sale?formatMoneyCents(entry.amount):"0.00",sale?"0.00":formatMoneyCents(entry.amount),formatSignedMoneyCents(sale?entry.amount:-entry.amount),reversalId,"Reversal against invoice "+entry.row.invoice_number,userId]);
     invoiceAdjustments.push({invoiceId,invoiceNumber:entry.row.invoice_number,reversedAmount:formatMoneyCents(entry.amount),paidAmount:paid,remainingAmount:remaining,status});
    }
    const unappliedCents=parseMoneyCents(plan.unappliedAmount);
    if(unappliedCents===null)throw new Error("Unapplied payment reversal amount has invalid precision.");
    if(unappliedCents>0n){
     const received=payment.direction==="received";
     await client.query("INSERT INTO public.party_ledger_entries(tenant_id,shop_id,party_id,entry_date,entry_type,debit_amount,credit_amount,signed_amount,source_type,source_id,description,actor_user_id) VALUES($1,$2,$3,$4,'reversal',$5,$6,$7,'payment_reversal',$8,$9,$10)",
      [tenantId,shopId,payment.party_id,reversalDate,received?formatMoneyCents(unappliedCents):"0.00",received?"0.00":formatMoneyCents(unappliedCents),formatSignedMoneyCents(received?unappliedCents:-unappliedCents),reversalId,"Unapplied payment reversal",userId]);
    }
    const responseBody={reversal:{id:reversalId,paymentId,reversalDate,amount,reason,allocationReversals:plan.allocationReversals,unappliedAmount:plan.unappliedAmount,remainingPaymentAmount:plan.remainingPaymentAmount,invoices:invoiceAdjustments}};
    await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'payment.reversal.posted','payment_reversal',$4,$5::jsonb,$6)",[tenantId,shopId,userId,reversalId,JSON.stringify(responseBody),randomUUID()]);
    await save(client,tenantId,shopId,key,201,responseBody);return{status:201,body:responseBody};
   });
   res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
  }catch(error){const code=(error as {code?:string}).code;if(error instanceof RangeError){res.status(409).json({error:error.message});return;}if(code==="23505"){res.status(409).json({error:"Payment reversal or idempotency key already exists."});return;}if(code==="23514"||code==="23503"){res.status(409).json({error:"Payment reversal exceeds the available payment or allocation balance."});return;}next(error);}
 });
 router.get("/tenants/:tenantId/shops/:shopId/reports/summary",async(req,res,next)=>{
  try{
   const{tenantId,shopId}=req.params,from=typeof req.query.from==="string"?req.query.from:"",to=typeof req.query.to==="string"?req.query.to:"";
   if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
   if(!isValidIsoDate(from)||!isValidIsoDate(to)||from>to){res.status(400).json({error:"A valid date range is required."});return;}
   const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"reports.operational.read",async client=>{
    const shop=await client.query<{business_type:string;timezone:string}>("SELECT business_type,timezone FROM public.shops WHERE tenant_id=$1 AND id=$2",[tenantId,shopId]);
    if(!shop.rows[0])return{status:404,body:{error:"Shop was not found."}};
    if(shop.rows[0].business_type==="wine_shop")return{status:404,body:{error:"Use the Wine Shop reports workspace for this business mode."}};
    const invoiceTotals=await client.query(
     "SELECT document_type,count(*)::int AS document_count,COALESCE(sum(subtotal),0)::numeric(18,2)::text AS subtotal,COALESCE(sum(discount_total),0)::numeric(18,2)::text AS discount_total,COALESCE(sum(tax_total),0)::numeric(18,2)::text AS tax_total,COALESCE(sum(total_amount),0)::numeric(18,2)::text AS total_amount,COALESCE(sum(paid_amount),0)::numeric(18,2)::text AS paid_amount,COALESCE(sum(remaining_amount),0)::numeric(18,2)::text AS remaining_amount FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND document_type IN ('sale','purchase') AND status IN ('posted','part_paid','paid') AND document_date BETWEEN $3::date AND $4::date GROUP BY document_type",
     [tenantId,shopId,from,to]);
    const taxSummary=await client.query(
     "SELECT i.document_type,COALESCE(sum(il.cgst_amount),0)::numeric(18,2)::text AS cgst,COALESCE(sum(il.sgst_amount),0)::numeric(18,2)::text AS sgst,COALESCE(sum(il.igst_amount),0)::numeric(18,2)::text AS igst,COALESCE(sum(il.tax_amount),0)::numeric(18,2)::text AS total_tax FROM public.invoice_lines il JOIN public.invoices i ON i.tenant_id=il.tenant_id AND i.shop_id=il.shop_id AND i.id=il.invoice_id WHERE i.tenant_id=$1 AND i.shop_id=$2 AND i.document_type IN ('sale','purchase') AND i.status IN ('posted','part_paid','paid') AND i.document_date BETWEEN $3::date AND $4::date GROUP BY i.document_type",
     [tenantId,shopId,from,to]);
    // Migration 026 is intentionally not applied to production yet. Keep the
    // legacy report query until both additive reversal tables exist; once they
    // do, report original payments and reversals on their respective activity dates.
    const reversalSchema=await client.query<{available:boolean}>(
     "SELECT to_regclass('public.payment_reversals') IS NOT NULL AND to_regclass('public.payment_allocation_reversals') IS NOT NULL AS available");
    let paymentSummary;
    if(reversalSchema.rows[0]?.available){
     const activity=await client.query<{payment_id:string;payment_date:string;direction:"received"|"paid";payment_mode:"cash"|"bank"|"upi"|"card"|"cheque"|"other";amount:string}>(
      "SELECT p.id AS payment_id,p.payment_date::text,p.direction,p.payment_mode,p.amount::text FROM public.payments p WHERE p.tenant_id=$1 AND p.shop_id=$2 AND (p.payment_date BETWEEN $3::date AND $4::date OR EXISTS(SELECT 1 FROM public.payment_reversals pr WHERE pr.tenant_id=p.tenant_id AND pr.shop_id=p.shop_id AND pr.payment_id=p.id AND pr.reversal_date BETWEEN $3::date AND $4::date)) ORDER BY p.payment_date,p.id",
      [tenantId,shopId,from,to]);
     const paymentIds=activity.rows.map(row=>row.payment_id);
     const reversals=paymentIds.length?await client.query<{reversal_id:string;payment_id:string;reversal_date:string;amount:string}>(
      "SELECT id AS reversal_id,payment_id,reversal_date::text,amount::text FROM public.payment_reversals WHERE tenant_id=$1 AND shop_id=$2 AND payment_id=ANY($3::uuid[]) ORDER BY payment_id,reversal_date,created_at,id",
      [tenantId,shopId,paymentIds]):{rows:[],rowCount:0};
     const summaries=summarizeNetPaymentActivity({
      from,to,
      payments:activity.rows.map(row=>({paymentId:row.payment_id,paymentDate:row.payment_date,direction:row.direction,paymentMode:row.payment_mode,amount:row.amount})),
      reversals:reversals.rows.map(row=>({reversalId:row.reversal_id,paymentId:row.payment_id,reversalDate:row.reversal_date,amount:row.amount}))
     });
     paymentSummary={rows:summaries.map(row=>({direction:row.direction,payment_mode:row.paymentMode,amount:row.netAmount,gross_amount:row.grossAmount,reversed_amount:row.reversedAmount,payment_count:row.paymentCount,reversal_count:row.reversalCount}))};
    }else{
     paymentSummary=await client.query(
      "SELECT direction,payment_mode,COALESCE(sum(amount),0)::numeric(18,2)::text AS amount,count(*)::int AS payment_count FROM public.payments WHERE tenant_id=$1 AND shop_id=$2 AND payment_date BETWEEN $3::date AND $4::date GROUP BY direction,payment_mode ORDER BY direction,payment_mode",
      [tenantId,shopId,from,to]);
    }
    const outstanding=await client.query(
     "SELECT p.id AS party_id,p.name,COALESCE(sum(le.signed_amount),0)::numeric(18,2)::text AS balance FROM public.parties p LEFT JOIN public.party_ledger_entries le ON le.tenant_id=p.tenant_id AND le.shop_id=p.shop_id AND le.party_id=p.id AND le.entry_date<=$3::date WHERE p.tenant_id=$1 AND p.shop_id=$2 AND p.is_active=true GROUP BY p.id,p.name HAVING COALESCE(sum(le.signed_amount),0)<>0 ORDER BY abs(COALESCE(sum(le.signed_amount),0)) DESC LIMIT 200",
     [tenantId,shopId,to]);
    const stockValuation=await client.query(
     "SELECT i.id AS item_id,i.name,i.base_unit,COALESCE(sum(sb.quantity),0)::numeric(18,3)::text AS quantity,i.purchase_price::numeric(18,2)::text AS unit_cost,COALESCE(sum(sb.quantity*i.purchase_price),0)::numeric(18,2)::text AS stock_value FROM public.items i LEFT JOIN public.stock_balances sb ON sb.tenant_id=i.tenant_id AND sb.shop_id=i.shop_id AND sb.item_id=i.id WHERE i.tenant_id=$1 AND i.shop_id=$2 AND i.is_active=true AND i.track_stock=true GROUP BY i.id,i.name,i.base_unit,i.purchase_price ORDER BY lower(i.name) LIMIT 500",
     [tenantId,shopId]);
    const sales=await client.query<{revenue:string}>("SELECT COALESCE(sum(total_amount),0)::numeric(18,2)::text AS revenue FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND document_type='sale' AND status IN ('posted','part_paid','paid') AND document_date BETWEEN $3::date AND $4::date",[tenantId,shopId,from,to]);
    const purchases=await client.query<{amount:string}>("SELECT COALESCE(sum(total_amount),0)::numeric(18,2)::text AS amount FROM public.invoices WHERE tenant_id=$1 AND shop_id=$2 AND document_type='purchase' AND status IN ('posted','part_paid','paid') AND document_date BETWEEN $3::date AND $4::date",[tenantId,shopId,from,to]);
    const cogs=await client.query<{amount:string}>(
     "SELECT COALESCE(sum(abs(sm.quantity_delta)*sm.unit_cost),0)::numeric(18,2)::text AS amount FROM public.stock_movements sm WHERE sm.tenant_id=$1 AND sm.shop_id=$2 AND sm.source_type='invoice' AND sm.movement_type='sale' AND sm.occurred_at >= ($3::date::timestamp AT TIME ZONE $5) AND sm.occurred_at < (($4::date + interval '1 day')::timestamp AT TIME ZONE $5)",
     [tenantId,shopId,from,to,shop.rows[0].timezone]);
    const miscTransactions=await client.query("SELECT transaction_type,category,count(*)::int AS transaction_count,COALESCE(sum(amount),0)::numeric(18,2)::text AS amount FROM public.misc_transactions WHERE tenant_id=$1 AND shop_id=$2 AND transaction_date BETWEEN $3::date AND $4::date GROUP BY transaction_type,category ORDER BY transaction_type,category",[tenantId,shopId,from,to]);
    const miscTotals=await client.query<{income:string;expenses:string}>("SELECT COALESCE(sum(amount) FILTER(WHERE transaction_type='income'),0)::numeric(18,2)::text AS income,COALESCE(sum(amount) FILTER(WHERE transaction_type='expense'),0)::numeric(18,2)::text AS expenses FROM public.misc_transactions WHERE tenant_id=$1 AND shop_id=$2 AND transaction_date BETWEEN $3::date AND $4::date",[tenantId,shopId,from,to]);
    const salesRevenueCents=parseMoneyCents(sales.rows[0]?.revenue??"0.00"),costOfGoodsSoldCents=parseMoneyCents(cogs.rows[0]?.amount??"0.00"),otherIncomeCents=parseMoneyCents(miscTotals.rows[0]?.income??"0.00"),expensesCents=parseMoneyCents(miscTotals.rows[0]?.expenses??"0.00");
    if(salesRevenueCents===null||costOfGoodsSoldCents===null||otherIncomeCents===null||expensesCents===null)throw new Error("Stored report amount has invalid monetary precision.");
    const grossProfitCents=salesRevenueCents-costOfGoodsSoldCents,netProfitCents=grossProfitCents+otherIncomeCents-expensesCents;
    return{status:200,body:{from,to,invoiceTotals:invoiceTotals.rows,taxSummary:taxSummary.rows,paymentSummary:paymentSummary.rows,outstanding:outstanding.rows,stockValuation:stockValuation.rows,miscTransactions:miscTransactions.rows,profitAndLoss:{salesRevenue:formatMoneyCents(salesRevenueCents),purchaseAmount:purchases.rows[0]?.amount??"0.00",costOfGoodsSold:formatMoneyCents(costOfGoodsSoldCents),grossProfit:formatSignedMoneyCents(grossProfitCents),otherIncome:formatMoneyCents(otherIncomeCents),expenses:formatMoneyCents(expensesCents),netProfit:formatSignedMoneyCents(netProfitCents)}}};
   });
   res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
  }catch(error){next(error);}
 });
 return router;
}
