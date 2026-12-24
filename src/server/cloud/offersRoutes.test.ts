import test from "node:test";
import assert from "node:assert/strict";
import express,{type RequestHandler} from "express";
import type {AddressInfo} from "node:net";
import {createOffersRouter} from "./offersRoutes.ts";
import type {CloudPgClient,CloudPgPool,CloudQueryResult} from "./tenantTransaction.ts";

const tenantId="10000000-0000-4000-8000-000000000001",shopId="20000000-0000-4000-8000-000000000001",userId="30000000-0000-4000-8000-000000000001",offerId="40000000-0000-4000-8000-000000000001";
class Client implements CloudPgClient{
 calls:{sql:string;values?:readonly unknown[]}[]=[];released=false;
 constructor(private role="shop_owner"){}
 async query<Row=unknown>(sql:string,values?:readonly unknown[]):Promise<CloudQueryResult<Row>>{
  this.calls.push({sql,values});let rows:unknown[]=[];
  if(sql.includes("has_active_tenant_membership"))rows=[{allowed:true}];
  else if(sql.includes("has_active_shop_membership"))rows=[{allowed:true}];
  else if(sql.includes("FROM public.shop_memberships"))rows=[{role:this.role,permissions:{}}];
  else if(sql.startsWith("SELECT id FROM public.items"))rows=[{id:"55555555-5555-4555-8555-555555555555"}];
  else if(sql.startsWith("INSERT INTO public.offer_schemes"))rows=[{id:offerId,name:"10% off",offer_type:"percentage_discount",target_type:"all_items",target_id:null,discount_type:"percentage",discount_value:"10",minimum_quantity:"0",minimum_invoice_value:"500",maximum_discount:null,starts_at:"2026-12-21",ends_at:null,is_active:true,configuration:{discountPercent:10,notes:"Seasonal"}}];
  else if(sql.startsWith("UPDATE public.offer_schemes SET name="))rows=[{id:offerId,name:"Updated offer",offer_type:"percentage_discount",target_type:"all_items",target_id:null,discount_type:"percentage",discount_value:"15",minimum_quantity:"0",minimum_invoice_value:"500",maximum_discount:null,starts_at:"2026-12-21",ends_at:null,is_active:true,configuration:{discountPercent:15}}];
  else if(sql.startsWith("UPDATE public.offer_schemes SET is_active="))rows=[{id:offerId,is_active:false}];
  else if(sql.startsWith("SELECT id,name,offer_type"))rows=[{id:offerId,name:"10% off",offer_type:"percentage_discount",target_type:"all_items",target_id:null,discount_type:"percentage",discount_value:"10",minimum_quantity:"0",minimum_invoice_value:"500",maximum_discount:null,starts_at:"2026-12-21",ends_at:null,is_active:true,configuration:{discountPercent:10,notes:"Seasonal"}}];
  return {rows:rows as Row[],rowCount:rows.length};
 }
 release(){this.released=true;}
}
class Pool implements CloudPgPool{client:Client;constructor(role="shop_owner"){this.client=new Client(role);}async connect(){return this.client;}}
async function request(method:string,path:string,body?:unknown,role="shop_owner"){
 const pool=new Pool(role),app=express();app.use(express.json());const session:RequestHandler=(_req,res,next)=>{res.locals.cloudUserId=userId;next();};
 app.use(createOffersRouter(pool,session));app.use((err:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>res.status(err instanceof Error&&err.name==="CloudAuthorizationError"?403:500).json({error:String(err)}));
 const server=app.listen(0,"127.0.0.1");try{await new Promise<void>(resolve=>server.once("listening",resolve));const a=server.address() as AddressInfo;const response=await fetch("http://127.0.0.1:"+a.port+path,{method,headers:{"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:response.status,body:await response.json(),pool};}finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
}
const path="/tenants/"+tenantId+"/shops/"+shopId+"/offers";
const valid={title:"10% off",type:"percentage_discount",targetType:"all",discountPercent:10,minBillAmount:500,startDate:"2026-12-21",isActive:true,notes:"Seasonal"};

test("offers list is shop-scoped and maps the persisted configuration",async()=>{const r=await request("GET",path);assert.equal(r.status,200);assert.equal((r.body as any).items[0].title,"10% off");assert.equal((r.body as any).items[0].discountPercent,10);assert.ok(r.pool.client.calls.some(x=>x.sql.includes("WHERE tenant_id=$1 AND shop_id=$2")));});
test("offer creation rejects malformed data before opening a database connection",async()=>{const r=await request("POST",path,{...valid,startDate:"2026-02-30"});assert.equal(r.status,400);assert.equal(r.pool.client.calls.length,0);});
test("offer creation requires the offers capability",async()=>{const r=await request("POST",path,valid,"viewer");assert.equal(r.status,403);assert.equal(r.pool.client.calls.some(x=>x.sql.startsWith("INSERT INTO public.offer_schemes")),false);});
test("offer creation persists a validated promotion scheme",async()=>{const r=await request("POST",path,valid);assert.equal(r.status,201);assert.equal((r.body as any).offer.title,"10% off");const insert=r.pool.client.calls.find(x=>x.sql.startsWith("INSERT INTO public.offer_schemes"));assert.ok(insert);assert.equal(insert?.values?.[5],"all_items");assert.equal(insert?.values?.[7],"percentage");});
test("buy X get Y requires positive quantities",async()=>{const r=await request("POST",path,{...valid,type:"buy_x_get_y",buyQuantity:0,freeQuantity:1,freeItemName:"Free item"});assert.equal(r.status,400);assert.equal(r.pool.client.calls.length,0);});
test("buy X get Y requires an identifiable free item",async()=>{const r=await request("POST",path,{...valid,type:"buy_x_get_y",buyQuantity:2,freeQuantity:1});assert.equal(r.status,400);assert.equal(r.pool.client.calls.length,0);});
test("offer validity end date must be later than start date",async()=>{const r=await request("POST",path,{...valid,endDate:valid.startDate});assert.equal(r.status,400);assert.equal(r.pool.client.calls.length,0);});
test("percentage offers require a positive percentage",async()=>{const r=await request("POST",path,{...valid,discountPercent:0});assert.equal(r.status,400);assert.equal(r.pool.client.calls.length,0);});
test("flat offers require a positive amount",async()=>{const r=await request("POST",path,{...valid,type:"flat_discount",discountAmount:0});assert.equal(r.status,400);assert.equal(r.pool.client.calls.length,0);});
test("offer update replaces the scoped scheme",async()=>{const r=await request("PUT",path+"/"+offerId,{...valid,title:"Updated offer",discountPercent:15});assert.equal(r.status,200);assert.equal((r.body as any).offer.title,"Updated offer");});
test("offer status can be toggled without deleting audit-linked scheme rows",async()=>{const r=await request("PATCH",path+"/"+offerId+"/status",{isActive:false});assert.equal(r.status,200);assert.equal((r.body as any).isActive,false);});
