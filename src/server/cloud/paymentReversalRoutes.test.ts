import test from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import type { CloudPgClient, CloudPgPool, CloudQueryResult } from "./tenantTransaction.ts";
import { createInvoiceRouter } from "./invoiceRoutes.ts";

const tenantId="10000000-0000-4000-8000-000000000001";
const shopId="20000000-0000-4000-8000-000000000001";
const userId="30000000-0000-4000-8000-000000000001";
const paymentId="91000000-0000-4000-8000-000000000001";
const invoiceId="92000000-0000-4000-8000-000000000001";
const allocationId="93000000-0000-4000-8000-000000000001";

class ReversalClient implements CloudPgClient {
 calls:string[]=[];statements:Array<{sql:string;values?:readonly unknown[]}>=[];released=false;
 constructor(readonly role="shop_owner",readonly paymentAmount="100.00",readonly priorReversed="0.00",readonly allocated="80.00",readonly paid="80.00",readonly remaining="20.00",readonly existingIdempotency?:{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null},readonly paymentDirection:"received"|"paid"="received",readonly allocationPartyId="40000000-0000-4000-8000-000000000001",readonly invoiceDocumentType:"sale"|"purchase"="sale"){}
 async query<Row=unknown>(sql:string,values?:readonly unknown[]):Promise<CloudQueryResult<Row>>{
  this.calls.push(sql);this.statements.push({sql,values});let rows:unknown[]=[];
  if(sql.includes("to_regclass('public.payment_reversals')"))rows=[{available:true}];
  else if(sql.includes("has_active_tenant_membership"))rows=[{allowed:true}];
  else if(sql.includes("has_active_shop_membership"))rows=[{allowed:true}];
  else if(sql.includes("FROM public.payments WHERE"))rows=[{id:paymentId,party_id:"40000000-0000-4000-8000-000000000001",direction:this.paymentDirection,amount:this.paymentAmount}];
  else if(sql.startsWith("INSERT INTO public.idempotency_keys"))rows=this.existingIdempotency?[]:[{id:"95000000-0000-4000-8000-000000000001"}];
  else if(sql.startsWith("SELECT request_hash,response_status,response_body FROM public.idempotency_keys"))rows=this.existingIdempotency?[this.existingIdempotency]:[];
  else if(sql.includes("FROM public.shop_memberships"))rows=[{role:this.role,permissions:null}];
  else if(sql.includes("sum(amount)")&&sql.includes("payment_reversals"))rows=[{amount:this.priorReversed}];
  else if(sql.includes("FROM public.payment_allocations pa JOIN public.invoices"))rows=[{
   allocation_id:allocationId,invoice_id:invoiceId,allocated_amount:this.allocated,invoice_number:"INV-REV-001",
   document_type:this.invoiceDocumentType,party_id:this.allocationPartyId,paid_amount:this.paid,remaining_amount:this.remaining,status:"paid"
  }];
  else if(sql.includes("FROM public.payment_allocation_reversals"))rows=[{payment_allocation_id:allocationId,amount:"0.00"}];
  else if(sql.startsWith("INSERT INTO public.payment_reversals"))rows=[{id:"94000000-0000-4000-8000-000000000001"}];
  return{rows:rows as Row[],rowCount:rows.length};
 }
 release(){this.released=true;}
}
class ReversalPool implements CloudPgPool{
 readonly client:ReversalClient;connections=0;
 constructor(role="shop_owner",paymentAmount="100.00",prior="0.00",allocated="80.00",paid="80.00",remaining="20.00",existingIdempotency?:{request_hash:string;response_status:number|null;response_body:Record<string,unknown>|null},paymentDirection:"received"|"paid"="received",allocationPartyId="40000000-0000-4000-8000-000000000001",invoiceDocumentType:"sale"|"purchase"="sale"){this.client=new ReversalClient(role,paymentAmount,prior,allocated,paid,remaining,existingIdempotency,paymentDirection,allocationPartyId,invoiceDocumentType);}
 async connect(){this.connections++;return this.client;}
}
async function postReversal(body:unknown,key="payment-reversal-route-test-0001",role="shop_owner",pool=new ReversalPool(role)){
 const app=express();app.use(express.json());
 const session:RequestHandler=(_req,res,next)=>{res.locals.cloudUserId=userId;next();};
 app.use(createInvoiceRouter(pool,session));
 app.use((error:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
  res.status(error instanceof Error&&error.name==="CloudAuthorizationError"?403:500).json({error:error instanceof Error?error.message:"unexpected error"});
 });
 const server=app.listen(0,"127.0.0.1");
 try{
  await new Promise<void>(resolve=>server.once("listening",resolve));const address=server.address() as AddressInfo;
  const response=await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/payments/${paymentId}/reversals`,{
   method:"POST",headers:{"content-type":"application/json","idempotency-key":key},body:JSON.stringify(body)
  });
  return{status:response.status,body:await response.json(),pool};
 }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
}

test("payment reversal validates body, date, amount and idempotency before database access",async()=>{
 for(const body of [
  {reversalDate:"2026-02-30",amount:"1.00",reason:"Refund"},
  {reversalDate:"2026-12-22",amount:"0.00",reason:"Refund"},
  {reversalDate:"2026-12-22",amount:"1.001",reason:"Refund"},
  {reversalDate:"2026-12-22",amount:"1.00",reason:"x"},
  {reversalDate:"2026-12-22",amount:"1.00",reason:"Refund",actorUserId:userId}
 ]){
  const result=await postReversal(body);assert.equal(result.status,400);assert.equal(result.pool.connections,0);
 }
 const missingKey=await postReversal({reversalDate:"2026-12-22",amount:"1.00",reason:"Refund"},"");
 assert.equal(missingKey.status,400);assert.equal(missingKey.pool.connections,0);
});

test("partial payment reversal atomically records history, invoice balance, ledger and audit",async()=>{
 const result=await postReversal({reversalDate:"2026-12-22",amount:"30.00",reason:"Customer refund"});
 assert.equal(result.status,201);
 const reversal=(result.body as {reversal:Record<string,unknown>}).reversal;
 assert.equal(reversal.amount,"30.00");assert.equal(reversal.unappliedAmount,"0.00");assert.equal(reversal.remainingPaymentAmount,"70.00");
 assert.deepEqual(reversal.allocationReversals,[{allocationId,invoiceId,amount:"30.00"}]);
 const update=result.pool.client.statements.find(x=>x.sql.startsWith("UPDATE public.invoices SET paid_amount"));
 assert.deepEqual(update?.values?.slice(3,6),["50.00","50.00","part_paid"]);
 const ledger=result.pool.client.statements.find(x=>x.sql.startsWith("INSERT INTO public.party_ledger_entries"));
 assert.equal(ledger?.values?.[4],"30.00");assert.equal(ledger?.values?.[5],"0.00");assert.equal(ledger?.values?.[6],"30.00");
 assert.equal(result.pool.client.calls.some(x=>x.includes("'payment.reversal.posted'")),true);
 assert.equal(result.pool.client.calls.at(-2)?.startsWith("UPDATE public.idempotency_keys"),true);
 assert.equal(result.pool.client.calls.at(-1),"COMMIT");assert.equal(result.pool.client.released,true);
});

test("unapplied portion of a reversal is also posted as a compensating party-ledger entry",async()=>{
 const result=await postReversal({reversalDate:"2026-12-22",amount:"90.00",reason:"Refund plus advance"});
 assert.equal(result.status,201);
 const reversal=(result.body as {reversal:Record<string,unknown>}).reversal;
 assert.equal(reversal.unappliedAmount,"10.00");
 const ledgers=result.pool.client.statements.filter(x=>x.sql.startsWith("INSERT INTO public.party_ledger_entries"));
 assert.equal(ledgers.length,2);
 assert.equal(ledgers[1]?.values?.[4],"10.00");
 assert.equal(ledgers[1]?.values?.[6],"10.00");
});

test("payment reversal is owner-only by default and denied for a manager",async()=>{
 const result=await postReversal({reversalDate:"2026-12-22",amount:"10.00",reason:"Customer refund"},"payment-reversal-route-test-0002","manager");
 assert.equal(result.status,403);
 assert.equal(result.pool.client.calls.some(x=>x.startsWith("INSERT INTO public.payment_reversals")),false);
 assert.equal(result.pool.client.calls.some(x=>x.startsWith("UPDATE public.invoices SET paid_amount")),false);
 assert.equal(result.pool.client.calls.at(-1),"ROLLBACK");
});

test("cumulative reversal beyond original payment fails and rolls back without financial writes",async()=>{
 const pool=new ReversalPool("shop_owner","100.00","95.00","80.00","80.00","20.00");
 const result=await postReversal({reversalDate:"2026-12-22",amount:"5.01",reason:"Customer refund"},"payment-reversal-route-test-0003","shop_owner",pool);
 assert.equal(result.status,409);assert.match((result.body as {error:string}).error,/unreversed balance/);
 assert.equal(pool.client.calls.some(x=>x.startsWith("INSERT INTO public.payment_reversals")),false);
 assert.equal(pool.client.calls.at(-1),"ROLLBACK");
});

test("reversal trigger constraint failures return conflict and roll back the complete transaction",async()=>{
 const pool=new ReversalPool();const original=pool.client.query.bind(pool.client);
 pool.client.query=async<Row=unknown>(sql:string,values?:readonly unknown[]):Promise<CloudQueryResult<Row>>=>{
  if(sql.startsWith("INSERT INTO public.payment_allocation_reversals"))throw Object.assign(new Error("limit"),{code:"23514"});
  return original(sql,values);
 };
 const result=await postReversal({reversalDate:"2026-12-22",amount:"30.00",reason:"Customer refund"},"payment-reversal-route-test-0004","shop_owner",pool);
 assert.equal(result.status,409);assert.equal(pool.client.calls.at(-1),"ROLLBACK");
});

test("reversal API fails closed when additive database migrations are not installed",async()=>{
 const pool=new ReversalPool();const original=pool.client.query.bind(pool.client);
 pool.client.query=async<Row=unknown>(sql:string,values?:readonly unknown[]):Promise<CloudQueryResult<Row>>=>{
  if(sql.includes("to_regclass('public.payment_reversals')"))return{rows:[{available:false}] as Row[],rowCount:1};
  return original(sql,values);
 };
 const result=await postReversal({reversalDate:"2026-12-22",amount:"10.00",reason:"Refund"},"payment-reversal-route-test-0005","shop_owner",pool);
 assert.equal(result.status,503);assert.equal(pool.client.calls.some(x=>x.startsWith("INSERT INTO public.payment_reversals")),false);
 assert.equal(pool.client.calls.at(-1),"COMMIT");
});

test("same idempotency key and request replays the stored response without repeating financial writes",async()=>{
 const body={reversalDate:"2026-12-22",amount:"30.00",reason:"Customer refund"};
 const requestHash=createHash("sha256").update(JSON.stringify({paymentId,...body})).digest("hex");
 const stored={reversal:{id:"94000000-0000-4000-8000-000000000001",paymentId,...body,allocationReversals:[{allocationId,invoiceId,amount:"30.00"}],unappliedAmount:"0.00",remainingPaymentAmount:"70.00",invoices:[]}};
 const pool=new ReversalPool("shop_owner","100.00","0.00","80.00","80.00","20.00",{request_hash:requestHash,response_status:201,response_body:stored});
 const result=await postReversal(body,"payment-reversal-route-replay-0001","shop_owner",pool);
 assert.equal(result.status,201);
 assert.deepEqual(result.body,stored);
 assert.equal(pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.payment_reversals")),false);
 assert.equal(pool.client.calls.some(sql=>sql.startsWith("UPDATE public.invoices SET paid_amount")),false);
 assert.equal(pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.party_ledger_entries")),false);
 assert.equal(pool.client.calls.at(-1),"COMMIT");
});

test("reusing an idempotency key for a different reversal request returns conflict without financial writes",async()=>{
 const body={reversalDate:"2026-12-22",amount:"30.00",reason:"Customer refund"};
 const pool=new ReversalPool("shop_owner","100.00","0.00","80.00","80.00","20.00",{request_hash:"different-request-hash",response_status:201,response_body:{reversal:{id:"prior"}}});
 const result=await postReversal(body,"payment-reversal-route-conflict-0001","shop_owner",pool);
 assert.equal(result.status,409);
 assert.match((result.body as {error:string}).error,/Idempotency key conflict/);
 assert.equal(pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.payment_reversals")),false);
 assert.equal(pool.client.calls.some(sql=>sql.startsWith("UPDATE public.invoices SET paid_amount")),false);
 assert.equal(pool.client.calls.at(-1),"COMMIT");
});

test("payment reversal rejects allocations whose party differs from the source payment",async()=>{
 const pool=new ReversalPool("shop_owner","100.00","0.00","80.00","80.00","20.00",undefined,"received","49999999-0000-4000-8000-000000000009","sale");
 const result=await postReversal({reversalDate:"2026-12-22",amount:"10.00",reason:"Refund"},"payment-reversal-party-mismatch-0001","shop_owner",pool);
 assert.equal(result.status,409);
 assert.match((result.body as {error:string}).error,/party does not match/);
 assert.equal(pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.payment_reversals")),false);
 assert.equal(pool.client.calls.at(-1),"ROLLBACK");
});

test("payment reversal rejects payment directions that do not match invoice document types",async()=>{
 const pool=new ReversalPool("shop_owner","100.00","0.00","80.00","80.00","20.00",undefined,"paid","40000000-0000-4000-8000-000000000001","sale");
 const result=await postReversal({reversalDate:"2026-12-22",amount:"10.00",reason:"Refund"},"payment-reversal-direction-mismatch-0001","shop_owner",pool);
 assert.equal(result.status,409);
 assert.match((result.body as {error:string}).error,/direction does not match/);
 assert.equal(pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.payment_reversals")),false);
 assert.equal(pool.client.calls.at(-1),"ROLLBACK");
});

test("purchase payment reversals accept only purchase allocations and preserve tenant-scoped linkage",async()=>{
 const pool=new ReversalPool("shop_owner","100.00","0.00","80.00","80.00","20.00",undefined,"paid","40000000-0000-4000-8000-000000000001","purchase");
 const result=await postReversal({reversalDate:"2026-12-22",amount:"10.00",reason:"Supplier refund"},"payment-reversal-purchase-0001","shop_owner",pool);
 assert.equal(result.status,201);
 const header=pool.client.statements.find(x=>x.sql.startsWith("INSERT INTO public.payment_reversals"));
 assert.equal(header?.values?.[5],"Supplier refund");
 const allocation=pool.client.statements.find(x=>x.sql.startsWith("INSERT INTO public.payment_allocation_reversals"));
 assert.equal(allocation?.values?.[5],invoiceId);
 assert.equal(pool.client.calls.at(-1),"COMMIT");
});


test("payment reversal serializes writers by locking the source payment before idempotency and allocations",async()=>{
 const pool=new ReversalPool();
 const result=await postReversal({reversalDate:"2026-12-22",amount:"30.00",reason:"Customer refund"},"payment-reversal-lock-order-0001","shop_owner",pool);
 assert.equal(result.status,201);
 const statements=pool.client.statements.map(x=>x.sql);
 const paymentLock=statements.findIndex(sql=>sql.includes("FROM public.payments WHERE")&&sql.includes("FOR UPDATE"));
 const idempotencyReservation=statements.findIndex(sql=>sql.startsWith("INSERT INTO public.idempotency_keys"));
 const allocationLock=statements.findIndex(sql=>sql.includes("FROM public.payment_allocations pa JOIN public.invoices")&&sql.includes("FOR UPDATE OF pa,i"));
 const allocationHistory=statements.findIndex(sql=>sql.includes("FROM public.payment_allocation_reversals"));
 assert.ok(paymentLock>=0,"source payment row must be locked");
 assert.ok(idempotencyReservation>paymentLock,"idempotency reservation must occur after the source payment lock");
 assert.ok(allocationLock>idempotencyReservation,"allocation and invoice rows must be locked after idempotency reservation");
 assert.ok(allocationHistory>allocationLock,"allocation reversal history must be read after source allocation locks");
});

test("multiple allocations to one invoice are aggregated into one balanced invoice and ledger adjustment",async()=>{
 const pool=new ReversalPool();
 const original=pool.client.query.bind(pool.client);
 const secondAllocationId="93000000-0000-4000-8000-000000000002";
 pool.client.query=async<Row=unknown>(sql:string,values?:readonly unknown[]):Promise<CloudQueryResult<Row>>=>{
  if(sql.includes("FROM public.payment_allocations pa JOIN public.invoices")){
   return{rows:[
    {allocation_id:allocationId,invoice_id:invoiceId,allocated_amount:"30.00",invoice_number:"INV-REV-001",document_type:"sale",party_id:"40000000-0000-4000-8000-000000000001",paid_amount:"80.00",remaining_amount:"20.00",status:"paid"},
    {allocation_id:secondAllocationId,invoice_id:invoiceId,allocated_amount:"50.00",invoice_number:"INV-REV-001",document_type:"sale",party_id:"40000000-0000-4000-8000-000000000001",paid_amount:"80.00",remaining_amount:"20.00",status:"paid"}
   ] as Row[],rowCount:2};
  }
  if(sql.includes("FROM public.payment_allocation_reversals")){
   return{rows:[] as Row[],rowCount:0};
  }
  return original(sql,values);
 };
 const result=await postReversal({reversalDate:"2026-12-22",amount:"50.00",reason:"Split allocation refund"},"payment-reversal-aggregate-0001","shop_owner",pool);
 assert.equal(result.status,201);
 const reversal=(result.body as {reversal:{allocationReversals:Array<{amount:string}>;invoices:Array<{reversedAmount:string;paidAmount:string;remainingAmount:string}>}}).reversal;
 assert.deepEqual(reversal.allocationReversals.map(x=>x.amount),["30.00","20.00"]);
 assert.equal(reversal.invoices.length,1);
 assert.deepEqual(reversal.invoices[0],{invoiceId,invoiceNumber:"INV-REV-001",reversedAmount:"50.00",paidAmount:"30.00",remainingAmount:"70.00",status:"part_paid"});
 const invoiceWrites=pool.client.statements.filter(x=>x.sql.startsWith("UPDATE public.invoices SET paid_amount"));
 const ledgerWrites=pool.client.statements.filter(x=>x.sql.startsWith("INSERT INTO public.party_ledger_entries"));
 assert.equal(invoiceWrites.length,1,"same-invoice allocations must be combined before updating invoice balance");
 assert.deepEqual(invoiceWrites[0]?.values?.slice(3,6),["30.00","70.00","part_paid"]);
 assert.equal(ledgerWrites.length,1,"one invoice reversal must produce one matching party-ledger entry");
 assert.equal(ledgerWrites[0]?.values?.[4],"50.00");
 assert.equal(ledgerWrites[0]?.values?.[6],"50.00");
});

test("invoice balance inconsistency rolls back reversal history and every ledger write",async()=>{
 const pool=new ReversalPool();
 const original=pool.client.query.bind(pool.client);
 pool.client.query=async<Row=unknown>(sql:string,values?:readonly unknown[]):Promise<CloudQueryResult<Row>>=>{
  if(sql.includes("FROM public.payment_allocations pa JOIN public.invoices")){
   return{rows:[{allocation_id:allocationId,invoice_id:invoiceId,allocated_amount:"80.00",invoice_number:"INV-REV-001",document_type:"sale",party_id:"40000000-0000-4000-8000-000000000001",paid_amount:"20.00",remaining_amount:"80.00",status:"part_paid"}] as Row[],rowCount:1};
  }
  if(sql.includes("FROM public.payment_allocation_reversals"))return{rows:[] as Row[],rowCount:0};
  return original(sql,values);
 };
 const result=await postReversal({reversalDate:"2026-12-22",amount:"30.00",reason:"Balance mismatch"},"payment-reversal-balance-guard-0001","shop_owner",pool);
 assert.equal(result.status,409);
 assert.match((result.body as {error:string}).error,/balance is inconsistent/);
 assert.equal(pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.payment_reversals")),true);
 assert.equal(pool.client.calls.some(sql=>sql.startsWith("UPDATE public.invoices SET paid_amount")),false);
 assert.equal(pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.party_ledger_entries")),false);
 assert.equal(pool.client.calls.at(-1),"ROLLBACK");
});
