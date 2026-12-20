import test from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import type { AddressInfo } from "node:net";
import { createFinanceRouter } from "./financeRoutes.ts";
import { CloudAuthorizationError, type CloudPgClient, type CloudPgPool, type CloudQueryResult } from "./tenantTransaction.ts";

const tenantId="10000000-0000-4000-8000-000000000001";
const shopId="20000000-0000-4000-8000-000000000001";
const userId="30000000-0000-4000-8000-000000000001";
const transactionId="40000000-0000-4000-8000-000000000001";
const idempotencyKey="finance-test-key-000001";

class FinanceRouteClient implements CloudPgClient {
  readonly calls:string[]=[];
  released=false;
  constructor(private readonly role:string,private readonly failOnAudit=false){}
  async query<Row=unknown>(sql:string):Promise<CloudQueryResult<Row>>{
    this.calls.push(sql);
    if(sql.startsWith("INSERT INTO public.audit_logs")&&this.failOnAudit)throw new Error("simulated audit persistence failure");
    let rows:unknown[]=[];
    if(sql.includes("has_active_tenant_membership"))rows=[{allowed:true}];
    else if(sql.includes("has_active_shop_membership"))rows=[{allowed:true}];
    else if(sql.includes("FROM public.shop_memberships"))rows=[{role:this.role,permissions:{}}];
    else if(sql.startsWith("INSERT INTO public.idempotency_keys"))rows=[{id:"50000000-0000-4000-8000-000000000001"}];
    else if(sql.startsWith("INSERT INTO public.misc_transactions"))rows=[{id:transactionId}];
    return{rows:rows as Row[],rowCount:rows.length};
  }
  release(){this.released=true;}
}
class FinanceRoutePool implements CloudPgPool{
  readonly client:FinanceRouteClient;
  constructor(role:string,failOnAudit=false){this.client=new FinanceRouteClient(role,failOnAudit);}
  async connect(){return this.client;}
}
async function postFinanceTransaction(role:string,failOnAudit=false){
  const pool=new FinanceRoutePool(role,failOnAudit),app=express();
  app.use(express.json());
  const testSession:RequestHandler=(_req,res,next)=>{res.locals.cloudUserId=userId;next();};
  app.use(createFinanceRouter(pool,testSession));
  app.use((error:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
    res.status(error instanceof Error && error.name==="CloudAuthorizationError"?403:500).json({error:error instanceof Error?error.message:"unexpected error"});
  });
  const server=app.listen(0,"127.0.0.1");
  try{
    await new Promise<void>(resolve=>server.once("listening",resolve));
    const address=server.address() as AddressInfo;
    const response=await fetch(`http://127.0.0.1:${address.port}/tenants/${tenantId}/shops/${shopId}/transactions`,{
      method:"POST",
      headers:{"content-type":"application/json","idempotency-key":idempotencyKey},
      body:JSON.stringify({transactionDate:"2026-12-20",transactionType:"expense",category:"Office supplies",amount:"125.50",paymentMode:"upi",notes:"Monthly stationery"})
    });
    return{status:response.status,body:await response.json(),pool};
  }finally{
    await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
  }
}

test("finance transaction denies a viewer before any financial write query",async()=>{
  const result=await postFinanceTransaction("viewer");
  assert.equal(result.status,403);
  assert.equal(result.pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.misc_transactions")),false);
  assert.equal(result.pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.audit_logs")),false);
  assert.equal(result.pool.client.calls.at(-1),"ROLLBACK");
  assert.equal(result.pool.client.released,true);
});

test("accountant finance transaction commits the record, audit event and idempotency response together",async()=>{
  const result=await postFinanceTransaction("accountant");
  assert.equal(result.status,201);
  assert.equal((result.body as {transaction:{id:string}}).transaction.id,transactionId);
  assert.equal(result.pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.misc_transactions")),true);
  assert.equal(result.pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.audit_logs")),true);
  assert.equal(result.pool.client.calls.some(sql=>sql.startsWith("UPDATE public.idempotency_keys")),true);
  assert.equal(result.pool.client.calls.at(-1),"COMMIT");
  assert.equal(result.pool.client.released,true);
});

test("finance transaction rolls back when its audit event cannot be persisted",async()=>{
  const result=await postFinanceTransaction("accountant",true);
  assert.equal(result.status,500);
  assert.equal(result.pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.misc_transactions")),true);
  assert.equal(result.pool.client.calls.some(sql=>sql.startsWith("INSERT INTO public.audit_logs")),true);
  assert.equal(result.pool.client.calls.at(-1),"ROLLBACK");
  assert.equal(result.pool.client.calls.includes("COMMIT"),false);
  assert.equal(result.pool.client.released,true);
});
