import { createHash, randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgPool } from "./tenantTransaction.ts";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY=/^[A-Za-z0-9._:-]{16,128}$/;
const MONEY=/^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/;
const QTY=/^(?:0|[1-9]\d{0,12})(?:\.\d{1,3})?$/;
const DATE=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(new Date(v+"T00:00:00.000Z").getTime())&&new Date(v+"T00:00:00.000Z").toISOString().slice(0,10)===v;
type Line={itemId:string;godownId:string;quantity:string;unitPrice:string;gstRate:string;lineNotes:string};
type ChallanStockRow={item_id:string;godown_id:string;quantity:string;track_stock:boolean};
export function aggregateChallanStockRequirements(rows:readonly ChallanStockRow[]){
 const totals=new Map<string,{itemId:string;godownId:string;quantity:number}>();
 for(const row of rows){if(!row.track_stock)continue;const key=row.item_id+"|"+row.godown_id;const current=totals.get(key)??{itemId:row.item_id,godownId:row.godown_id,quantity:0};current.quantity+=Number(row.quantity);totals.set(key,current);}
 return [...totals.values()].sort((a,b)=>a.itemId.localeCompare(b.itemId)||a.godownId.localeCompare(b.godownId)).map(x=>({...x,quantity:Number(x.quantity.toFixed(3))}));
}
function idempotency(req:{get(name:string):string|undefined}){const key=req.get("idempotency-key");return key&&IDEMPOTENCY.test(key)?key:null;}
export function readOptionalChallanText(value:unknown,maxLength:number):string|null{
 if(value===undefined||value===null||value==="")return null;
 if(typeof value!=="string"||value.length>maxLength)throw new TypeError("A Delivery Challan text field is invalid.");
 const trimmed=value.trim();
 return trimmed||null;
}
function round2(n:number){return Math.round((n+Number.EPSILON)*100)/100;}
export function calculateDeliveryChallanTotal(subtotal:number,tax:number,charges:readonly {amount:string}[],headerCharges:readonly string[]=[]){const chargeTotal=round2(charges.reduce((sum,charge)=>sum+Number(charge.amount),0));const headerChargeTotal=round2(headerCharges.reduce((sum,amount)=>sum+Number(amount),0));return round2(subtotal+tax+chargeTotal+headerChargeTotal);}
export function createDeliveryChallanRouter(pool:CloudPgPool,sessionMiddleware:RequestHandler=createCloudSessionMiddleware(pool)){
 const router=Router();router.use(sessionMiddleware);
 router.get("/tenants/:tenantId/shops/:shopId/delivery-challans",async(req,res,next)=>{
  try{
   const{tenantId,shopId}=req.params,q=typeof req.query.q==="string"?req.query.q.trim():"",status=typeof req.query.status==="string"?req.query.status:"";
   if(!UUID.test(tenantId)||!UUID.test(shopId)||q.length>100||(status&&!["draft","pending","dispatched","converted","cancelled"].includes(status))){res.status(400).json({error:"Delivery Challan filters are invalid."});return;}
   const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"challan.manage",async client=>{
    const rows=await client.query("SELECT id,challan_number,challan_date,purpose,party_id,party_name_snapshot,status,vehicle_number,transporter_name,total_weight,gross_weight,net_weight,weight_unit,package_count,total_amount,billing_mode,converted_invoice_id,created_at FROM public.delivery_challans WHERE tenant_id=$1 AND shop_id=$2 AND ($3='' OR position(lower($3) in lower(challan_number))>0 OR position(lower($3) in lower(party_name_snapshot))>0) AND ($4='' OR status=$4) ORDER BY challan_date DESC,created_at DESC LIMIT 200",[tenantId,shopId,q,status]);
    return{items:rows.rows};
   });
   res.setHeader("Cache-Control","no-store");res.json(result);
  }catch(error){next(error);}
 });
 router.get("/tenants/:tenantId/shops/:shopId/delivery-challans/:challanId",async(req,res,next)=>{
  try{
   const{tenantId,shopId,challanId}=req.params;
   if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(challanId)){res.status(400).json({error:"Valid tenant, shop and challan IDs are required."});return;}
   const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"challan.manage",async client=>{
    const header=await client.query("SELECT *,to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS edit_version FROM public.delivery_challans WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,challanId]);
    if(!header.rows[0])return null;
    const [lines,charges]=await Promise.all([
     client.query("SELECT id,line_number,item_id,godown_id,item_name_snapshot,hsn_snapshot,quantity::text,unit,unit_price::text,gst_rate::text,amount_before_tax::text,tax_amount::text,total_amount::text,line_notes FROM public.challan_lines WHERE tenant_id=$1 AND shop_id=$2 AND challan_id=$3 ORDER BY line_number",[tenantId,shopId,challanId]),
     client.query("SELECT id,charge_type,payer,amount::text,notes FROM public.challan_charges WHERE tenant_id=$1 AND shop_id=$2 AND challan_id=$3 ORDER BY id",[tenantId,shopId,challanId])
    ]);
    return{challan:header.rows[0],lines:lines.rows,charges:charges.rows};
   });
   if(!result){res.status(404).json({error:"Delivery Challan was not found."});return;}
   res.setHeader("Cache-Control","no-store");res.json(result);
  }catch(error){next(error);}
 });
 router.put("/tenants/:tenantId/shops/:shopId/delivery-challans/:challanId",async(req,res,next)=>{
  try{
   const{tenantId,shopId,challanId}=req.params,key=idempotency(req),body=req.body as Record<string,unknown>|null;
   if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(challanId)){res.status(400).json({error:"Valid tenant, shop and challan IDs are required."});return;}
   if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
   const allowed=new Set(["challanNumber","challanDate","purpose","partyId","partyName","partyAddress","shipTo","dispatchFrom","vehicleNumber","transporterName","driverName","driverPhone","lrNumber","ewayBillNumber","grossWeight","netWeight","weightUnit","weightSlipNo","packageCount","hamaliAmount","freightAmount","hamaliPayer","freightPayer","notes","billingMode","lines","charges","expectedUpdatedAt"]);
   if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"A Delivery Challan update with supported properties is required."});return;}
   const challanNumber=typeof body.challanNumber==="string"?body.challanNumber.trim():"",challanDate=typeof body.challanDate==="string"?body.challanDate:"",purpose=String(body.purpose??"dispatch"),partyId=body.partyId==null||body.partyId===""?null:String(body.partyId);
   const billingMode=body.billingMode===undefined?"gst":String(body.billingMode),notes=typeof body.notes==="string"?body.notes.trim():"";
   const expectedUpdatedAt=typeof body.expectedUpdatedAt==="string"?body.expectedUpdatedAt:"";
   const weightUnit=body.weightUnit===undefined?"KG":String(body.weightUnit),dispatchFrom=typeof body.dispatchFrom==="string"?body.dispatchFrom.trim():"";
   let vehicleNumber:string|null,transporterName:string|null,driverName:string|null,driverPhone:string|null,lrNumber:string|null,ewayBillNumber:string|null,weightSlipNo:string|null,partyName:string|null,partyAddress:string|null,shipTo:string|null;
   try{vehicleNumber=readOptionalChallanText(body.vehicleNumber,30);transporterName=readOptionalChallanText(body.transporterName,150);driverName=readOptionalChallanText(body.driverName,100);driverPhone=readOptionalChallanText(body.driverPhone,30);lrNumber=readOptionalChallanText(body.lrNumber,80);ewayBillNumber=readOptionalChallanText(body.ewayBillNumber,80);weightSlipNo=readOptionalChallanText(body.weightSlipNo,80);partyName=readOptionalChallanText(body.partyName,200);partyAddress=readOptionalChallanText(body.partyAddress,1000);shipTo=readOptionalChallanText(body.shipTo,500);}catch(e){res.status(400).json({error:e instanceof Error?e.message:"Invalid text field."});return;}
   const amount=(v:unknown)=>String(v??"0"),grossWeight=body.grossWeight==null||body.grossWeight===""?null:String(body.grossWeight),netWeight=body.netWeight==null||body.netWeight===""?null:String(body.netWeight),packageCount=body.packageCount==null||body.packageCount===""?null:String(body.packageCount),hamaliAmount=amount(body.hamaliAmount),freightAmount=amount(body.freightAmount);
   const payer=(v:unknown)=>v==null||v===""?null:String(v),hamaliPayer=payer(body.hamaliPayer),freightPayer=payer(body.freightPayer);
   if(!challanNumber||challanNumber.length>80||!DATE(challanDate)||!["dispatch","approval","job_work","branch_transfer","exhibition","other"].includes(purpose)||!["gst","non_gst"].includes(billingMode)||!["KG","MT","G","LB"].includes(weightUnit)||notes.length>2000||dispatchFrom.length>300||(partyId!==null&&!UUID.test(partyId))||!expectedUpdatedAt||Number.isNaN(Date.parse(expectedUpdatedAt))||![null,"sender","receiver","third_party"].includes(hamaliPayer)||![null,"sender","receiver","third_party"].includes(freightPayer)||!MONEY.test(hamaliAmount)||!MONEY.test(freightAmount)||(grossWeight!==null&&(!QTY.test(grossWeight)||Number(grossWeight)<0))||(netWeight!==null&&(!QTY.test(netWeight)||Number(netWeight)<0))||(packageCount!==null&&(!QTY.test(packageCount)||Number(packageCount)<0))||(grossWeight!==null&&netWeight!==null&&Number(netWeight)>Number(grossWeight))){res.status(400).json({error:"Delivery Challan update contains invalid header values or expectedUpdatedAt."});return;}
   if(!Array.isArray(body.lines)||body.lines.length<1||body.lines.length>200){res.status(400).json({error:"A Delivery Challan must contain 1 to 200 item lines."});return;}
   let lines:Line[];
   try{lines=body.lines.map((v,index)=>{if(!v||typeof v!=="object"||Array.isArray(v))throw new TypeError("Challan line "+(index+1)+" is invalid.");const r=v as Record<string,unknown>;if(Object.keys(r).some(k=>!["itemId","godownId","quantity","unitPrice","gstRate","lineNotes"].includes(k)))throw new TypeError("Challan line has unsupported properties.");const itemId=String(r.itemId??""),godownId=String(r.godownId??""),quantity=String(r.quantity??""),unitPrice=String(r.unitPrice??"0"),gstRate=String(r.gstRate??"0"),lineNotes=typeof r.lineNotes==="string"?r.lineNotes.trim():"";if(!UUID.test(itemId)||!UUID.test(godownId)||!QTY.test(quantity)||Number(quantity)<=0||!MONEY.test(unitPrice)||! /^(?:0|[1-9]\d{0,2})(?:\.\d{1,3})?$/.test(gstRate)||Number(gstRate)>100||lineNotes.length>500||(billingMode==="non_gst"&&Number(gstRate)!==0))throw new TypeError("Challan line "+(index+1)+" has invalid item, godown, quantity, price or GST.");return{itemId,godownId,quantity,unitPrice,gstRate,lineNotes};});}catch(e){res.status(400).json({error:e instanceof Error?e.message:"Challan lines are invalid."});return;}
   const chargesRaw=body.charges??[];if(!Array.isArray(chargesRaw)||chargesRaw.length>50){res.status(400).json({error:"At most 50 additional charges are allowed."});return;}
   let charges:{chargeType:string;payer:string;amount:string;notes:string}[];
   try{charges=chargesRaw.map((v,index)=>{if(!v||typeof v!=="object"||Array.isArray(v))throw new TypeError("Charge "+(index+1)+" is invalid.");const r=v as Record<string,unknown>,chargeType=String(r.chargeType??""),payer=String(r.payer??""),value=String(r.amount??"0"),chargeNotes=typeof r.notes==="string"?r.notes.trim():"";if(Object.keys(r).some(k=>!["chargeType","payer","amount","notes"].includes(k))||!["hamali","freight","packing","other"].includes(chargeType)||!["sender","receiver","third_party"].includes(payer)||!MONEY.test(value)||chargeNotes.length>500)throw new TypeError("Charge "+(index+1)+" is invalid.");return{chargeType,payer,amount:value,notes:chargeNotes};});}catch(e){res.status(400).json({error:e instanceof Error?e.message:"Charges are invalid."});return;}
   const canonical={challanId,challanNumber,challanDate,purpose,partyId,partyName,partyAddress,shipTo,billingMode,notes,dispatchFrom,vehicleNumber,transporterName,driverName,driverPhone,lrNumber,ewayBillNumber,grossWeight,netWeight,weightUnit,weightSlipNo,packageCount,hamaliAmount,freightAmount,hamaliPayer,freightPayer,lines,charges,expectedUpdatedAt};
   const hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),userId=String(res.locals.cloudUserId);
   const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"challan.manage",async client=>{
    await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
    const reserved=await client.query("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",[tenantId,shopId,key,hash]);
    if(!reserved.rows[0]){const prior=await client.query("SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);const p=prior.rows[0] as any;if(p?.request_hash===hash&&p.response_status&&p.response_body)return{status:p.response_status,body:p.response_body};return{status:409,body:{error:"Idempotency key conflict."}};}
    const locked=await client.query<{id:string;status:string;edit_version:string}>("SELECT id,status,to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS edit_version FROM public.delivery_challans WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,challanId]);
    const current=locked.rows[0];
    if(!current){const out={error:"Delivery Challan was not found in this shop."};await client.query("UPDATE public.idempotency_keys SET response_status=404,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:404,body:out};}
    if(current.status!=="pending"){const out={error:"Only pending Delivery Challans can be edited."};await client.query("UPDATE public.idempotency_keys SET response_status=409,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:409,body:out};}
    if(current.edit_version!==expectedUpdatedAt){const out={error:"This Delivery Challan changed after it was opened. Reload it before saving."};await client.query("UPDATE public.idempotency_keys SET response_status=409,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:409,body:out};}
    const party=partyId?await client.query<{name:string;address:string}>("SELECT name,address FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true AND party_type IN ('customer','both')",[tenantId,shopId,partyId]):{rows:[]};
    if(partyId&&!party.rows[0]){const out={error:"Customer party was not found in this shop."};await client.query("UPDATE public.idempotency_keys SET response_status=400,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:400,body:out};}
    const ids=[...new Set(lines.map(l=>l.itemId))],items=await client.query("SELECT id,name,hsn,base_unit,track_stock FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=ANY($3::uuid[]) AND is_active=true",[tenantId,shopId,ids]);
    const itemMap=new Map(items.rows.map((x:any)=>[x.id,x]));if(itemMap.size!==ids.length){const out={error:"Every challan item must be active and belong to this shop."};await client.query("UPDATE public.idempotency_keys SET response_status=400,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:400,body:out};}
    const godownIds=[...new Set(lines.map(l=>l.godownId))],godowns=await client.query("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=ANY($3::uuid[]) AND is_active=true",[tenantId,shopId,godownIds]);
    if(godowns.rows.length!==godownIds.length){const out={error:"Every stock location must be active in this shop."};await client.query("UPDATE public.idempotency_keys SET response_status=400,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:400,body:out};}
    const prepared=lines.map(l=>{const item=itemMap.get(l.itemId) as any;const before=round2(Number(l.quantity)*Number(l.unitPrice));const tax=round2(before*Number(l.gstRate)/100);return{...l,item,before,tax,total:round2(before+tax)};});
    const subtotal=round2(prepared.reduce((a,l)=>a+l.before,0)),tax=round2(prepared.reduce((a,l)=>a+l.tax,0)),total=calculateDeliveryChallanTotal(subtotal,tax,charges,[hamaliAmount,freightAmount]);
    const updated=await client.query<{updated_at:string}>("UPDATE public.delivery_challans SET challan_number=$4,challan_date=$5,purpose=$6,party_id=$7,party_name_snapshot=$8,party_address_snapshot=$9,ship_to_snapshot=$10,dispatch_from_snapshot=$11,vehicle_number=$12,transporter_name=$13,driver_name=$14,driver_phone=$15,lr_number=$16,eway_bill_number=$17,total_weight=$18,gross_weight=$19,net_weight=$20,weight_unit=$21,weight_slip_no=$22,package_count=$23,hamali_amount=$24,freight_amount=$25,hamali_payer=$26,freight_payer=$27,subtotal=$28,tax_amount=$29,total_amount=$30,billing_mode=$31,notes=$32,updated_at=clock_timestamp() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') AS updated_at",[tenantId,shopId,challanId,challanNumber,challanDate,purpose,partyId,party.rows[0]?.name??partyName??"",party.rows[0]?.address??partyAddress??"",shipTo??"",dispatchFrom,vehicleNumber,transporterName,driverName,driverPhone,lrNumber,ewayBillNumber,grossWeight,grossWeight,netWeight,weightUnit,weightSlipNo,packageCount,hamaliAmount,freightAmount,hamaliPayer,freightPayer,subtotal.toFixed(2),tax.toFixed(2),total.toFixed(2),billingMode,notes]);
    if(!updated.rows[0])throw new Error("Delivery Challan update did not return its timestamp.");
    await client.query("DELETE FROM public.challan_lines WHERE tenant_id=$1 AND shop_id=$2 AND challan_id=$3",[tenantId,shopId,challanId]);
    await client.query("DELETE FROM public.challan_charges WHERE tenant_id=$1 AND shop_id=$2 AND challan_id=$3",[tenantId,shopId,challanId]);
    for(let i=0;i<prepared.length;i++){const l=prepared[i]!;const inserted=await client.query("INSERT INTO public.challan_lines(tenant_id,shop_id,challan_id,line_number,item_id,godown_id,item_name_snapshot,hsn_snapshot,quantity,unit,unit_price,gst_rate,amount_before_tax,tax_amount,total_amount,line_notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id",[tenantId,shopId,challanId,i+1,l.itemId,l.godownId,l.item.name,l.item.hsn,l.quantity,l.item.base_unit,l.unitPrice,l.gstRate,l.before.toFixed(2),l.tax.toFixed(2),l.total.toFixed(2),l.lineNotes]);if(!inserted.rows[0])throw new Error("Challan line could not be saved.");}
    for(const c of charges)await client.query("INSERT INTO public.challan_charges(tenant_id,shop_id,challan_id,charge_type,payer,amount,notes) VALUES($1,$2,$3,$4,$5,$6,$7)",[tenantId,shopId,challanId,c.chargeType,c.payer,c.amount,c.notes]);
    const response={challan:{id:challanId,challanNumber,challanDate,status:"pending",subtotal:subtotal.toFixed(2),taxAmount:tax.toFixed(2),totalAmount:total.toFixed(2),updatedAt:updated.rows[0].updated_at}};
    await client.query("UPDATE public.idempotency_keys SET response_status=200,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(response)]);
    return{status:200,body:response};
   });
   res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
  }catch(error){next(error);}
 });
 router.post("/tenants/:tenantId/shops/:shopId/delivery-challans",async(req,res,next)=>{
  try{
   const{tenantId,shopId}=req.params,key=idempotency(req),body=req.body as Record<string,unknown>|null;
   if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
   if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
   if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"A Delivery Challan document is required."});return;}
   const allowed=new Set(["challanNumber","challanDate","purpose","partyId","partyName","partyAddress","shipTo","dispatchFrom","vehicleNumber","transporterName","driverName","driverPhone","lrNumber","ewayBillNumber","grossWeight","netWeight","weightUnit","weightSlipNo","packageCount","hamaliAmount","freightAmount","hamaliPayer","freightPayer","notes","billingMode","lines","charges"]);
   if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Delivery Challan contains unsupported properties."});return;}
   const challanNumber=typeof body.challanNumber==="string"?body.challanNumber.trim():"",challanDate=typeof body.challanDate==="string"?body.challanDate:"",purpose=String(body.purpose??"dispatch"),partyId=body.partyId==null||body.partyId===""?null:String(body.partyId);
   const billingMode=body.billingMode===undefined?"gst":String(body.billingMode),notes=typeof body.notes==="string"?body.notes.trim():"";
   const weightUnit=body.weightUnit===undefined?"KG":String(body.weightUnit),dispatchFrom=typeof body.dispatchFrom==="string"?body.dispatchFrom.trim():"";
   let vehicleNumber:string|null,transporterName:string|null,driverName:string|null,driverPhone:string|null,lrNumber:string|null,ewayBillNumber:string|null,weightSlipNo:string|null,partyName:string|null,partyAddress:string|null,shipTo:string|null;
   try{vehicleNumber=readOptionalChallanText(body.vehicleNumber,30);transporterName=readOptionalChallanText(body.transporterName,150);driverName=readOptionalChallanText(body.driverName,100);driverPhone=readOptionalChallanText(body.driverPhone,30);lrNumber=readOptionalChallanText(body.lrNumber,80);ewayBillNumber=readOptionalChallanText(body.ewayBillNumber,80);weightSlipNo=readOptionalChallanText(body.weightSlipNo,80);partyName=readOptionalChallanText(body.partyName,200);partyAddress=readOptionalChallanText(body.partyAddress,1000);shipTo=readOptionalChallanText(body.shipTo,500);}catch(e){res.status(400).json({error:e instanceof Error?e.message:"Invalid text field."});return;}
   const amount=(v:unknown)=>String(v??"0"),grossWeight=body.grossWeight==null||body.grossWeight===""?null:String(body.grossWeight),netWeight=body.netWeight==null||body.netWeight===""?null:String(body.netWeight),packageCount=body.packageCount==null||body.packageCount===""?null:String(body.packageCount),hamaliAmount=amount(body.hamaliAmount),freightAmount=amount(body.freightAmount);
   const payer=(v:unknown)=>v==null||v===""?null:String(v),hamaliPayer=payer(body.hamaliPayer),freightPayer=payer(body.freightPayer);
   if(!challanNumber||challanNumber.length>80||!DATE(challanDate)||!["dispatch","approval","job_work","branch_transfer","exhibition","other"].includes(purpose)||!["gst","non_gst"].includes(billingMode)||!["KG","MT","G","LB"].includes(weightUnit)||notes.length>2000||dispatchFrom.length>300||(partyId!==null&&!UUID.test(partyId))||![null,"sender","receiver","third_party"].includes(hamaliPayer)||![null,"sender","receiver","third_party"].includes(freightPayer)||!MONEY.test(hamaliAmount)||!MONEY.test(freightAmount)||(grossWeight!==null&&(!QTY.test(grossWeight)||Number(grossWeight)<0))||(netWeight!==null&&(!QTY.test(netWeight)||Number(netWeight)<0))||(packageCount!==null&&(!QTY.test(packageCount)||Number(packageCount)<0))||(grossWeight!==null&&netWeight!==null&&Number(netWeight)>Number(grossWeight))){res.status(400).json({error:"Delivery Challan header contains invalid values."});return;}
   if(!Array.isArray(body.lines)||body.lines.length<1||body.lines.length>200){res.status(400).json({error:"A Delivery Challan must contain 1 to 200 item lines."});return;}
   let lines:Line[];
   try{lines=body.lines.map((v,index)=>{if(!v||typeof v!=="object"||Array.isArray(v))throw new TypeError("Challan line "+(index+1)+" is invalid.");const r=v as Record<string,unknown>;if(Object.keys(r).some(k=>!["itemId","godownId","quantity","unitPrice","gstRate","lineNotes"].includes(k)))throw new TypeError("Challan line has unsupported properties.");const itemId=String(r.itemId??""),godownId=String(r.godownId??""),quantity=String(r.quantity??""),unitPrice=String(r.unitPrice??"0"),gstRate=String(r.gstRate??"0"),lineNotes=typeof r.lineNotes==="string"?r.lineNotes.trim():"";if(!UUID.test(itemId)||!UUID.test(godownId)||!QTY.test(quantity)||Number(quantity)<=0||!MONEY.test(unitPrice)||! /^(?:0|[1-9]\d{0,2})(?:\.\d{1,3})?$/.test(gstRate)||Number(gstRate)>100||lineNotes.length>500||(billingMode==="non_gst"&&Number(gstRate)!==0))throw new TypeError("Challan line "+(index+1)+" has invalid item, godown, quantity, price or GST.");return{itemId,godownId,quantity,unitPrice,gstRate,lineNotes};});}catch(e){res.status(400).json({error:e instanceof Error?e.message:"Challan lines are invalid."});return;}
   const chargesRaw=body.charges??[];if(!Array.isArray(chargesRaw)||chargesRaw.length>50){res.status(400).json({error:"At most 50 additional charges are allowed."});return;}
   let charges:{chargeType:string;payer:string;amount:string;notes:string}[];
   try{charges=chargesRaw.map((v,index)=>{if(!v||typeof v!=="object"||Array.isArray(v))throw new TypeError("Charge "+(index+1)+" is invalid.");const r=v as Record<string,unknown>,chargeType=String(r.chargeType??""),payer=String(r.payer??""),value=String(r.amount??"0"),chargeNotes=typeof r.notes==="string"?r.notes.trim():"";if(Object.keys(r).some(k=>!["chargeType","payer","amount","notes"].includes(k))||!["hamali","freight","packing","other"].includes(chargeType)||!["sender","receiver","third_party"].includes(payer)||!MONEY.test(value)||chargeNotes.length>500)throw new TypeError("Charge "+(index+1)+" is invalid.");return{chargeType,payer,amount:value,notes:chargeNotes};});}catch(e){res.status(400).json({error:e instanceof Error?e.message:"Charges are invalid."});return;}
   const canonical={challanNumber,challanDate,purpose,partyId,partyName,partyAddress,shipTo,billingMode,notes,dispatchFrom,vehicleNumber,transporterName,driverName,driverPhone,lrNumber,ewayBillNumber,grossWeight,netWeight,weightUnit,weightSlipNo,packageCount,hamaliAmount,freightAmount,hamaliPayer,freightPayer,lines,charges};
   const hash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),userId=String(res.locals.cloudUserId);
   const result=await withAuthorizedShopTransaction(pool,{userId,tenantId,shopId},"challan.manage",async client=>{
    await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
    const reserved=await client.query("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",[tenantId,shopId,key,hash]);
    if(!reserved.rows[0]){const prior=await client.query("SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);const p=prior.rows[0] as any;if(p?.request_hash===hash&&p.response_status&&p.response_body)return{status:p.response_status,body:p.response_body};return{status:409,body:{error:"Idempotency key conflict."}};}
    const party=partyId?await client.query<{name:string;address:string}>("SELECT name,address FROM public.parties WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true AND party_type IN ('customer','both')",[tenantId,shopId,partyId]):{rows:[]};
    if(partyId&&!party.rows[0]){const out={error:"Customer party was not found in this shop."};await client.query("UPDATE public.idempotency_keys SET response_status=400,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:400,body:out};}
    const ids=[...new Set(lines.map(l=>l.itemId))],items=await client.query("SELECT id,name,hsn,base_unit,track_stock FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=ANY($3::uuid[]) AND is_active=true",[tenantId,shopId,ids]);
    const itemMap=new Map(items.rows.map((x:any)=>[x.id,x]));if(itemMap.size!==ids.length){const out={error:"Every challan item must be active and belong to this shop."};await client.query("UPDATE public.idempotency_keys SET response_status=400,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:400,body:out};}
    const godowns=await client.query("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=ANY($3::uuid[]) AND is_active=true",[tenantId,shopId,[...new Set(lines.map(l=>l.godownId))]]);
    if(godowns.rows.length!==new Set(lines.map(l=>l.godownId)).size){const out={error:"Every stock location must be active in this shop."};await client.query("UPDATE public.idempotency_keys SET response_status=400,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:400,body:out};}
    const prepared=lines.map(l=>{const item=itemMap.get(l.itemId) as any;const before=round2(Number(l.quantity)*Number(l.unitPrice));const tax=round2(before*Number(l.gstRate)/100);return{...l,item,before,tax,total:round2(before+tax)};});
    const subtotal=round2(prepared.reduce((a,l)=>a+l.before,0)),tax=round2(prepared.reduce((a,l)=>a+l.tax,0)),total=calculateDeliveryChallanTotal(subtotal,tax,charges,[hamaliAmount,freightAmount]);
    const saved=await client.query("INSERT INTO public.delivery_challans(tenant_id,shop_id,challan_number,challan_date,purpose,party_id,party_name_snapshot,party_address_snapshot,ship_to_snapshot,dispatch_from_snapshot,status,vehicle_number,transporter_name,driver_name,driver_phone,lr_number,eway_bill_number,total_weight,gross_weight,net_weight,weight_unit,weight_slip_no,package_count,hamali_amount,freight_amount,hamali_payer,freight_payer,subtotal,tax_amount,total_amount,billing_mode,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending',$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32) RETURNING id",[tenantId,shopId,challanNumber,challanDate,purpose,partyId,party.rows[0]?.name??partyName??"",party.rows[0]?.address??partyAddress??"",shipTo??"",dispatchFrom,vehicleNumber,transporterName,driverName,driverPhone,lrNumber,ewayBillNumber,grossWeight, grossWeight,netWeight,weightUnit,weightSlipNo,packageCount,hamaliAmount,freightAmount,hamaliPayer,freightPayer,subtotal.toFixed(2),tax.toFixed(2),total.toFixed(2),billingMode,notes,userId]);
    const challanId=(saved.rows[0] as any)?.id;if(!challanId)throw new Error("Delivery Challan could not be saved.");
    for(let i=0;i<prepared.length;i++){const l=prepared[i]!;const inserted=await client.query("INSERT INTO public.challan_lines(tenant_id,shop_id,challan_id,line_number,item_id,godown_id,item_name_snapshot,hsn_snapshot,quantity,unit,unit_price,gst_rate,amount_before_tax,tax_amount,total_amount,line_notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id",[tenantId,shopId,challanId,i+1,l.itemId,l.godownId,l.item.name,l.item.hsn,l.quantity,l.item.base_unit,l.unitPrice,l.gstRate,l.before.toFixed(2),l.tax.toFixed(2),l.total.toFixed(2),l.lineNotes]);if(!inserted.rows[0])throw new Error("Challan line could not be saved.");}
    for(const c of charges)await client.query("INSERT INTO public.challan_charges(tenant_id,shop_id,challan_id,charge_type,payer,amount,notes) VALUES($1,$2,$3,$4,$5,$6,$7)",[tenantId,shopId,challanId,c.chargeType,c.payer,c.amount,c.notes]);
    const response={challan:{id:challanId,challanNumber,challanDate,status:"pending",subtotal:subtotal.toFixed(2),taxAmount:tax.toFixed(2),totalAmount:total.toFixed(2)}};
    await client.query("UPDATE public.idempotency_keys SET response_status=201,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(response)]);
    return{status:201,body:response};
   });
   res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
  }catch(error){next(error);}
 });
 router.post("/tenants/:tenantId/shops/:shopId/delivery-challans/:challanId/dispatch",async(req,res,next)=>{
  try{
   const{tenantId,shopId,challanId}=req.params,key=idempotency(req);
   if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(challanId)){res.status(400).json({error:"Valid tenant, shop and challan IDs are required."});return;}
   if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
   const hash=createHash("sha256").update(JSON.stringify({challanId,action:"dispatch"})).digest("hex");
   const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"challan.manage",async client=>{
    await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
    const reserve=await client.query("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",[tenantId,shopId,key,hash]);
    if(!reserve.rows[0]){const prior=await client.query("SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);const p=prior.rows[0] as any;if(p?.request_hash===hash&&p.response_status&&p.response_body)return{status:p.response_status,body:p.response_body};return{status:409,body:{error:"Idempotency key conflict."}};}
    const found=await client.query<{id:string;status:string}>("SELECT id,status FROM public.delivery_challans WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,challanId]);
    if(!found.rows[0]||found.rows[0].status!=="pending"){const out={error:"Only a pending Delivery Challan can be dispatched."};await client.query("UPDATE public.idempotency_keys SET response_status=409,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:409,body:out};}
    const rows=await client.query("SELECT l.id,l.item_id,l.godown_id,l.quantity::text,l.unit,i.base_unit,i.track_stock,i.purchase_price::text FROM public.challan_lines l JOIN public.items i ON i.tenant_id=l.tenant_id AND i.shop_id=l.shop_id AND i.id=l.item_id WHERE l.tenant_id=$1 AND l.shop_id=$2 AND l.challan_id=$3 ORDER BY l.line_number FOR UPDATE OF i",[tenantId,shopId,challanId]);
    const stockRows=(rows.rows as any[]).filter(row=>row.track_stock);
    const requirements=aggregateChallanStockRequirements(stockRows);
    for(const requirement of requirements){
     await client.query("INSERT INTO public.stock_balances(tenant_id,shop_id,item_id,godown_id,batch_id,quantity) VALUES($1,$2,$3,$4,NULL,0) ON CONFLICT(tenant_id,shop_id,item_id,godown_id,batch_id) DO NOTHING",[tenantId,shopId,requirement.itemId,requirement.godownId]);
     const balance=await client.query("SELECT quantity::text FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL FOR UPDATE",[tenantId,shopId,requirement.itemId,requirement.godownId]);
     const available=Number((balance.rows[0] as any)?.quantity??0);
     if(available<requirement.quantity){const out={error:"Insufficient stock to dispatch item "+requirement.itemId+"."};await client.query("UPDATE public.idempotency_keys SET response_status=409,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:409,body:out};}
    }
    for(const requirement of requirements){
     await client.query("UPDATE public.stock_balances SET quantity=quantity-$5,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",[tenantId,shopId,requirement.itemId,requirement.godownId,requirement.quantity.toFixed(3)]);
    }
    for(const row of stockRows){
     await client.query("INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,source_line_id,unit_cost,actor_user_id,reason) VALUES($1,$2,$3,$4,NULL,'sale',$5,$6,'challan',$7,$8,$9,$10,'Delivery Challan dispatch')",[tenantId,shopId,row.item_id,row.godown_id,(-Number(row.quantity)).toFixed(3),row.base_unit,challanId,row.id,row.purchase_price,res.locals.cloudUserId]);
    }
    await client.query("UPDATE public.delivery_challans SET status='dispatched',updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,challanId]);
    const out={challan:{id:challanId,status:"dispatched"}};await client.query("UPDATE public.idempotency_keys SET response_status=200,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:200,body:out};
   });
   res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
  }catch(error){next(error);}
 });
 router.post("/tenants/:tenantId/shops/:shopId/delivery-challans/:challanId/cancel",async(req,res,next)=>{
  try{
   const{tenantId,shopId,challanId}=req.params,key=idempotency(req);
   if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(challanId)){res.status(400).json({error:"Valid tenant, shop and challan IDs are required."});return;}
   if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
   const hash=createHash("sha256").update(JSON.stringify({challanId,action:"cancel"})).digest("hex");
   const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"challan.manage",async client=>{
    await client.query("DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 AND expires_at<=clock_timestamp()",[tenantId,shopId,key]);
    const reserved=await client.query("INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",[tenantId,shopId,key,hash]);
    if(!reserved.rows[0]){const prior=await client.query("SELECT request_hash,response_status,response_body FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",[tenantId,shopId,key]);const p=prior.rows[0] as any;if(p?.request_hash===hash&&p.response_status&&p.response_body)return{status:p.response_status,body:p.response_body};return{status:409,body:{error:"Idempotency key conflict."}};}
    const found=await client.query<{id:string;status:string}>("SELECT id,status FROM public.delivery_challans WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,challanId]);
    if(!found.rows[0]||!["pending","dispatched"].includes(found.rows[0].status)){const out={error:"Only a pending or dispatched challan can be cancelled; converted challans cannot be cancelled."};await client.query("UPDATE public.idempotency_keys SET response_status=409,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:409,body:out};}
    let reversedMovementCount=0;
    if(found.rows[0].status==="dispatched"){
     const movements=await client.query("SELECT id,item_id,godown_id,quantity_delta::text,unit FROM public.stock_movements WHERE tenant_id=$1 AND shop_id=$2 AND source_type='challan' AND source_id=$3 AND reversal_of IS NULL ORDER BY id FOR UPDATE",[tenantId,shopId,challanId]);
     for(const m of movements.rows as any[]){const already=await client.query("SELECT 1 FROM public.stock_movements WHERE tenant_id=$1 AND shop_id=$2 AND reversal_of=$3",[tenantId,shopId,m.id]);if(already.rows[0])continue;await client.query("UPDATE public.stock_balances SET quantity=quantity+($5::numeric),updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NULL",[tenantId,shopId,m.item_id,m.godown_id,(-Number(m.quantity_delta)).toFixed(3)]);await client.query("INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,source_line_id,actor_user_id,reason,reversal_of) VALUES($1,$2,$3,$4,NULL,'reversal',$5,$6,'challan_cancel',$7,NULL,$8,'Delivery Challan cancellation',$9)",[tenantId,shopId,m.item_id,m.godown_id,(-Number(m.quantity_delta)).toFixed(3),m.unit,challanId,res.locals.cloudUserId,m.id]);reversedMovementCount++;}
    }
    await client.query("UPDATE public.delivery_challans SET status='cancelled',updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3",[tenantId,shopId,challanId]);
    const out={challan:{id:challanId,status:"cancelled"}};
    await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,reason,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'delivery_challan.cancelled','delivery_challan',$4,$5,$6::jsonb,$7::jsonb,$8)",[tenantId,shopId,res.locals.cloudUserId,challanId,"Delivery Challan cancellation",JSON.stringify({status:found.rows[0].status}),JSON.stringify({status:"cancelled",reversedStockMovements:reversedMovementCount}),randomUUID()]);
    await client.query("UPDATE public.idempotency_keys SET response_status=200,response_body=$4::jsonb WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",[tenantId,shopId,key,JSON.stringify(out)]);return{status:200,body:out};
   });
   res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
  }catch(error){next(error);}
 });
 return router;
}
