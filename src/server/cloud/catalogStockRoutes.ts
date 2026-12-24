import { createHash, randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import { createCloudSessionMiddleware } from "./cloudSession.ts";
import { withAuthorizedShopTransaction } from "./tenantTransaction.ts";
import type { CloudPgClient, CloudPgPool } from "./tenantTransaction.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY = /^[A-Za-z0-9._:-]{16,128}$/;
const BARCODE_TYPES = new Set(["custom", "manufacturer", "pack", "variant"]);
const MOVEMENT_TYPES = new Set(["opening", "adjustment_in", "adjustment_out"]);

interface ItemRow {
  id: string; name: string; sku: string | null; hsn: string; category: string | null;
  brand: string | null; base_unit: string; purchase_price: string; sale_price: string;
  mrp: string | null; wholesale_price: string | null; gst_rate: string;
  min_stock_alert: string; track_stock: boolean; is_active: boolean;
  created_at: Date; updated_at: Date;
}
interface BarcodeRow { id: string; barcode: string; barcode_type: string; label: string | null; is_primary: boolean; }
interface IdempotencyRow { request_hash: string; response_status: number | null; response_body: Record<string, unknown> | null; }

function itemDto(row: ItemRow) {
  return {
    id: row.id, name: row.name, sku: row.sku, hsn: row.hsn,
    category: row.category, brand: row.brand, baseUnit: row.base_unit,
    purchasePrice: row.purchase_price, salePrice: row.sale_price, mrp: row.mrp,
    wholesalePrice: row.wholesale_price, gstRate: row.gst_rate,
    minStockAlert: row.min_stock_alert, trackStock: row.track_stock,
    isActive: row.is_active, createdAt: row.created_at, updatedAt: row.updated_at
  };
}

function validAmount(value: unknown, maxDecimals: number, allowZero = true): string | null {
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  const pattern = maxDecimals === 3
    ? /^(?:0|[1-9]\d{0,14})(?:\.\d{1,3})?$/
    : maxDecimals === 4
      ? /^(?:0|[1-9]\d{0,13})(?:\.\d{1,4})?$/
      : /^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/;
  if (!pattern.test(raw)) return null;
  if (!allowZero && Number(raw) <= 0) return null;
  return raw;
}

function idempotencyKey(req: { get(name: string): string | undefined }): string | null {
  const key = req.get("idempotency-key");
  return key && IDEMPOTENCY.test(key) ? key : null;
}

async function reserveIdempotency(
  client: CloudPgClient, tenantId: string, shopId: string, key: string, requestHash: string
): Promise<{ replay?: { status: number; body: Record<string, unknown> }; conflict?: boolean }> {
  await client.query(
    "DELETE FROM public.idempotency_keys WHERE tenant_id=$1 AND shop_id=$2 " +
    "AND idempotency_key=$3 AND expires_at <= clock_timestamp()",
    [tenantId, shopId, key]
  );
  const inserted = await client.query<{ id: string }>(
    "INSERT INTO public.idempotency_keys(tenant_id,shop_id,idempotency_key,request_hash,expires_at) " +
    "VALUES($1,$2,$3,$4,clock_timestamp()+interval '24 hours') " +
    "ON CONFLICT(tenant_id,shop_id,idempotency_key) DO NOTHING RETURNING id",
    [tenantId, shopId, key, requestHash]
  );
  if (inserted.rows[0]) return {};
  const prior = await client.query<IdempotencyRow>(
    "SELECT request_hash,response_status,response_body FROM public.idempotency_keys " +
    "WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3 FOR UPDATE",
    [tenantId, shopId, key]
  );
  const row = prior.rows[0];
  if (!row || row.request_hash !== requestHash) return { conflict: true };
  if (row.response_status && row.response_body) {
    return { replay: { status: row.response_status, body: row.response_body } };
  }
  return { conflict: true };
}

async function saveIdempotentResponse(
  client: CloudPgClient, tenantId: string, shopId: string, key: string,
  status: number, body: Record<string, unknown>
) {
  await client.query(
    "UPDATE public.idempotency_keys SET response_status=$4,response_body=$5::jsonb " +
    "WHERE tenant_id=$1 AND shop_id=$2 AND idempotency_key=$3",
    [tenantId, shopId, key, status, JSON.stringify(body)]
  );
}

function sendDbConflict(error: unknown, res: { status(code: number): { json(body: unknown): void } }): boolean {
  const code = (error as { code?: string })?.code;
  if (code === "23505") {
    res.status(409).json({ error: "A record with the same unique value already exists." });
    return true;
  }
  if (code === "23514" || code === "23503") {
    res.status(400).json({ error: "The supplied values violate a business or reference constraint." });
    return true;
  }
  return false;
}

export function createCatalogStockRouter(pool: CloudPgPool, sessionMiddleware: RequestHandler = createCloudSessionMiddleware(pool)) {
  const router = Router();
  router.use(sessionMiddleware);

  router.get("/tenants/:tenantId/shops/:shopId/items", async (req, res, next) => {
    try {
      const { tenantId, shopId } = req.params;
      if (!UUID.test(tenantId) || !UUID.test(shopId)) { res.status(400).json({ error: "Valid tenant and shop IDs are required." }); return; }
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      if (q.length > 100) { res.status(400).json({ error: "Search query is too long." }); return; }
      const page = Number(req.query.page ?? 1), pageSize = Number(req.query.pageSize ?? 50);
      if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
        res.status(400).json({ error: "Pagination values are invalid." }); return;
      }
      const result = await withAuthorizedShopTransaction(pool,
        { userId: String(res.locals.cloudUserId), tenantId, shopId }, "catalog.read",
        async client => {
          const values = [tenantId, shopId, q];
          const where = "tenant_id=$1 AND shop_id=$2 AND is_active=true AND ($3='' OR " +
            "position(lower($3) in lower(name))>0 OR position(lower($3) in lower(coalesce(sku,'')))>0 " +
            "OR EXISTS(SELECT 1 FROM public.item_barcodes b WHERE b.tenant_id=items.tenant_id " +
            "AND b.shop_id=items.shop_id AND b.item_id=items.id AND position($3 in b.barcode)>0))";
          const count = await client.query<{ total: string }>("SELECT count(*)::text AS total FROM public.items WHERE "+where, values);
          const rows = await client.query<ItemRow>(
            "SELECT id,name,sku,hsn,category,brand,base_unit,purchase_price::text,sale_price::text," +
            "mrp::text,wholesale_price::text,gst_rate::text,min_stock_alert::text,track_stock,is_active,created_at,updated_at " +
            "FROM public.items WHERE "+where+" ORDER BY lower(name),id LIMIT $4 OFFSET $5",
            [...values, pageSize, (page-1)*pageSize]
          );
          return { items: rows.rows.map(itemDto), total: Number(count.rows[0]?.total ?? 0), page, pageSize };
        });
      res.setHeader("Cache-Control", "no-store"); res.json(result);
    } catch (error) { if (!sendDbConflict(error,res)) next(error); }
  });

  router.get("/tenants/:tenantId/shops/:shopId/items/barcode/:barcode", async (req,res,next) => {
    try {
      const {tenantId,shopId,barcode}=req.params;
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!barcode||barcode.length>128){res.status(400).json({error:"Valid tenant, shop and barcode are required."});return;}
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"catalog.read",async client=>{
        const found=await client.query<ItemRow & {barcode:string;barcode_type:string;barcode_label:string|null}>(
          "SELECT i.id,i.name,i.sku,i.hsn,i.category,i.brand,i.base_unit,i.purchase_price::text,i.sale_price::text,"+
          "i.mrp::text,i.wholesale_price::text,i.gst_rate::text,i.min_stock_alert::text,i.track_stock,i.is_active,"+
          "i.created_at,i.updated_at,b.barcode,b.barcode_type,b.label AS barcode_label FROM public.item_barcodes b "+
          "JOIN public.items i ON i.tenant_id=b.tenant_id AND i.shop_id=b.shop_id AND i.id=b.item_id "+
          "WHERE b.tenant_id=$1 AND b.shop_id=$2 AND b.barcode=$3 AND i.is_active=true",
          [tenantId,shopId,barcode]);
        const row=found.rows[0]; return row?{item:itemDto(row),barcode:{value:row.barcode,type:row.barcode_type,label:row.barcode_label}}:null;
      });
      if(!result){res.status(404).json({error:"Barcode was not found."});return;}
      res.setHeader("Cache-Control","no-store");res.json(result);
    }catch(error){next(error);}
  });

  router.post("/tenants/:tenantId/shops/:shopId/items", async (req,res,next) => {
    try {
      const {tenantId,shopId}=req.params, key=idempotencyKey(req), body=req.body as Record<string,unknown>|null;
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      if(!body||typeof body!=="object"||Array.isArray(body)){res.status(400).json({error:"An item object is required."});return;}
      const allowed=new Set(["name","sku","hsn","category","brand","baseUnit","purchasePrice","salePrice","mrp","wholesalePrice","gstRate","minStockAlert","trackStock","barcode","barcodeType","barcodeLabel"]);
      if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Item contains unsupported properties."});return;}
      const name=typeof body.name==="string"?body.name.trim():"";
      const baseUnit=typeof body.baseUnit==="string"?body.baseUnit.trim():"";
      if(!name||name.length>200||!baseUnit||baseUnit.length>30){res.status(400).json({error:"Item name and base unit are required."});return;}
      const money=(v:unknown,field:string)=>{const x=validAmount(v,2);if(x===null)throw new TypeError(field+" is invalid.");return x;};
      let purchasePrice:string,salePrice:string,mrp:string|null=null,wholesalePrice:string|null=null,gstRate:string,minStockAlert:string;
      try{purchasePrice=money(body.purchasePrice??"0","Purchase price");salePrice=money(body.salePrice??"0","Sale price");
        if(body.mrp!==undefined&&body.mrp!==null&&body.mrp!=="")mrp=money(body.mrp,"MRP");
        if(body.wholesalePrice!==undefined&&body.wholesalePrice!==null&&body.wholesalePrice!=="")wholesalePrice=money(body.wholesalePrice,"Wholesale price");
        gstRate=validAmount(body.gstRate??"0",3)!;minStockAlert=validAmount(body.minStockAlert??"0",3)!;
        if(Number(gstRate)>100)throw new TypeError("GST rate cannot exceed 100.");
      }catch(e){res.status(400).json({error:e instanceof Error?e.message:"Item prices are invalid."});return;}
      const optionalText=(v:unknown,max:number)=>{if(v===undefined||v===null)return "";if(typeof v!=="string"||v.length>max)throw new TypeError("Item text field is invalid.");return v.trim();};
      let sku:string,hsn:string,category:string,brand:string,barcode:string,barcodeType:string,barcodeLabel:string;
      try{sku=optionalText(body.sku,80);hsn=optionalText(body.hsn,20);category=optionalText(body.category,100);brand=optionalText(body.brand,100);
        barcode=optionalText(body.barcode,128);barcodeType=body.barcodeType===undefined?"custom":optionalText(body.barcodeType,20);
        barcodeLabel=optionalText(body.barcodeLabel,100);
      }catch(e){res.status(400).json({error:e instanceof Error?e.message:"Item text field is invalid."});return;}
      if(barcode&&!BARCODE_TYPES.has(barcodeType)){res.status(400).json({error:"Barcode type is invalid."});return;}
      if(body.trackStock!==undefined&&typeof body.trackStock!=="boolean"){res.status(400).json({error:"trackStock must be a boolean."});return;}
      const request={name,sku,hsn,category,brand,baseUnit,purchasePrice,salePrice,mrp,wholesalePrice,gstRate,minStockAlert,trackStock:body.trackStock??true,barcode,barcodeType,barcodeLabel};
      const hash=createHash("sha256").update(JSON.stringify(request)).digest("hex");
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"catalog.manage",async client=>{
        const reservation=await reserveIdempotency(client,tenantId,shopId,key,hash);
        if(reservation.conflict)return{status:409,body:{error:"Idempotency key was already used for a different request or is still processing."}};
        if(reservation.replay)return reservation.replay;
        const inserted=await client.query<ItemRow>(
          "INSERT INTO public.items(tenant_id,shop_id,name,sku,hsn,category,brand,base_unit,purchase_price,sale_price,mrp,wholesale_price,gst_rate,min_stock_alert,track_stock) "+
          "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id,name,sku,hsn,category,brand,base_unit,purchase_price::text,sale_price::text,mrp::text,wholesale_price::text,gst_rate::text,min_stock_alert::text,track_stock,is_active,created_at,updated_at",
          [tenantId,shopId,name,sku||null,hsn,category||null,brand||null,baseUnit,purchasePrice,salePrice,mrp,wholesalePrice,gstRate,minStockAlert,request.trackStock]);
        const item=inserted.rows[0];if(!item)throw new Error("Item insert returned no row.");
        let barcodeDto:BarcodeRow|null=null;
        if(barcode){const b=await client.query<BarcodeRow>(
          "INSERT INTO public.item_barcodes(tenant_id,shop_id,item_id,barcode,barcode_type,label,is_primary) "+
          "VALUES($1,$2,$3,$4,$5,$6,true) RETURNING id,barcode,barcode_type,label,is_primary",
          [tenantId,shopId,item.id,barcode,barcodeType,barcodeLabel||null]);barcodeDto=b.rows[0]??null;}
        const bodyOut={item:itemDto(item),barcode:barcodeDto};
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) "+
          "VALUES($1,$2,$3,'catalog.item.created','item',$4,$5::jsonb,$6)",
          [tenantId,shopId,String(res.locals.cloudUserId),item.id,JSON.stringify(bodyOut),randomUUID()]);
        await saveIdempotentResponse(client,tenantId,shopId,key,201,bodyOut);return{status:201,body:bodyOut};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){if(!sendDbConflict(error,res))next(error);}
  });

  router.patch("/tenants/:tenantId/shops/:shopId/items/:itemId", async (req,res,next) => {
    try {
      const {tenantId,shopId,itemId}=req.params, key=idempotencyKey(req), body=req.body as Record<string,unknown>|null;
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(itemId)){res.status(400).json({error:"Valid tenant, shop and item IDs are required."});return;}
      if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length===0){res.status(400).json({error:"At least one item field is required."});return;}
      const allowed=new Set(["name","sku","hsn","category","brand","baseUnit","purchasePrice","salePrice","mrp","wholesalePrice","gstRate","minStockAlert","trackStock"]);
      if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Item contains unsupported properties."});return;}

      const patch:Record<string,unknown>={};
      const textFields:Record<string,{column:string;max:number;nullable:boolean}> = {
        name:{column:"name",max:200,nullable:false}, sku:{column:"sku",max:80,nullable:true},
        hsn:{column:"hsn",max:20,nullable:false}, category:{column:"category",max:100,nullable:true},
        brand:{column:"brand",max:100,nullable:true}, baseUnit:{column:"base_unit",max:30,nullable:false}
      };
      const decimalFields:Record<string,{column:string;scale:number;nullable:boolean}> = {
        purchasePrice:{column:"purchase_price",scale:2,nullable:false}, salePrice:{column:"sale_price",scale:2,nullable:false},
        mrp:{column:"mrp",scale:2,nullable:true}, wholesalePrice:{column:"wholesale_price",scale:2,nullable:true},
        gstRate:{column:"gst_rate",scale:3,nullable:false}, minStockAlert:{column:"min_stock_alert",scale:3,nullable:false}
      };
      try {
        for(const [field,spec] of Object.entries(textFields)) {
          if(!Object.prototype.hasOwnProperty.call(body,field)) continue;
          const value=body[field];
          if(value===null&&spec.nullable){patch[field]=null;continue;}
          if(typeof value!=="string"){throw new TypeError(field+" must be text.");}
          const normalized=value.trim();
          if(!normalized||normalized.length>spec.max){
            if(spec.nullable&&normalized===""){patch[field]=null;continue;}
            throw new TypeError(field+" is invalid.");
          }
          patch[field]=normalized;
        }
        for(const [field,spec] of Object.entries(decimalFields)) {
          if(!Object.prototype.hasOwnProperty.call(body,field)) continue;
          const value=body[field];
          if(value===null&&spec.nullable){patch[field]=null;continue;}
          if(value===""&&spec.nullable){patch[field]=null;continue;}
          const normalized=validAmount(value,spec.scale);
          if(normalized===null) throw new TypeError(field+" is invalid.");
          if(field==="gstRate"&&Number(normalized)>100) throw new TypeError("GST rate cannot exceed 100.");
          patch[field]=normalized;
        }
        if(Object.prototype.hasOwnProperty.call(body,"trackStock")){
          if(typeof body.trackStock!=="boolean") throw new TypeError("trackStock must be a boolean.");
          patch.trackStock=body.trackStock;
        }
      } catch(error) {
        res.status(400).json({error:error instanceof Error?error.message:"Item fields are invalid."});return;
      }

      const request=Object.fromEntries(Object.keys(patch).sort().map(field=>[field,patch[field]]));
      const hash=createHash("sha256").update(JSON.stringify({itemId,patch:request})).digest("hex");
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"catalog.manage",async client=>{
        const currentResult=await client.query<ItemRow>(
          "SELECT id,name,sku,hsn,category,brand,base_unit,purchase_price::text,sale_price::text,mrp::text,wholesale_price::text,gst_rate::text,min_stock_alert::text,track_stock,is_active,created_at,updated_at "+
          "FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true FOR UPDATE",
          [tenantId,shopId,itemId]
        );
        const current=currentResult.rows[0];
        if(!current) return {status:404,body:{error:"Active item was not found."}};
        const reservation=await reserveIdempotency(client,tenantId,shopId,key,hash);
        if(reservation.conflict) return {status:409,body:{error:"Idempotency key was already used for a different request or is still processing."}};
        if(reservation.replay) return reservation.replay;

        if(Object.prototype.hasOwnProperty.call(patch,"baseUnit")&&patch.baseUnit!==current.base_unit) {
          const history=await client.query<{has_history:boolean}>(
            "SELECT EXISTS(SELECT 1 FROM public.stock_movements WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3) OR "+
            "EXISTS(SELECT 1 FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3) AS has_history",
            [tenantId,shopId,itemId]
          );
          if(history.rows[0]?.has_history) {
            const out={error:"Base unit cannot be changed after stock balances or movement history exist."};
            await saveIdempotentResponse(client,tenantId,shopId,key,409,out);
            return {status:409,body:out};
          }
        }
        if(patch.trackStock===false&&current.track_stock) {
          const positive=await client.query<{has_stock:boolean}>(
            "SELECT EXISTS(SELECT 1 FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND quantity>0) AS has_stock",
            [tenantId,shopId,itemId]
          );
          if(positive.rows[0]?.has_stock) {
            const out={error:"Stock tracking cannot be disabled while positive stock remains."};
            await saveIdempotentResponse(client,tenantId,shopId,key,409,out);
            return {status:409,body:out};
          }
        }

        const columns:Record<string,string> = {
          name:"name",sku:"sku",hsn:"hsn",category:"category",brand:"brand",baseUnit:"base_unit",
          purchasePrice:"purchase_price",salePrice:"sale_price",mrp:"mrp",wholesalePrice:"wholesale_price",
          gstRate:"gst_rate",minStockAlert:"min_stock_alert",trackStock:"track_stock"
        };
        const values:unknown[]=[tenantId,shopId,itemId];
        const assignments:string[]=[];
        for(const field of Object.keys(patch).sort()) {
          values.push(patch[field]);
          assignments.push(columns[field]+"=$"+values.length);
        }
        const updatedResult=await client.query<ItemRow>(
          "UPDATE public.items SET "+assignments.join(",")+",updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 "+
          "RETURNING id,name,sku,hsn,category,brand,base_unit,purchase_price::text,sale_price::text,mrp::text,wholesale_price::text,gst_rate::text,min_stock_alert::text,track_stock,is_active,created_at,updated_at",
          values
        );
        const updated=updatedResult.rows[0];
        if(!updated) throw new Error("Item update returned no row.");
        const out={item:itemDto(updated)};
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) "+
          "VALUES($1,$2,$3,'catalog.item.updated','item',$4,$5::jsonb,$6::jsonb,$7)",
          [tenantId,shopId,String(res.locals.cloudUserId),itemId,JSON.stringify({item:itemDto(current)}),JSON.stringify(out),randomUUID()]
        );
        await saveIdempotentResponse(client,tenantId,shopId,key,200,out);
        return {status:200,body:out};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    } catch(error) { if(!sendDbConflict(error,res)) next(error); }
  });

  router.post("/tenants/:tenantId/shops/:shopId/items/:itemId/barcodes",async(req,res,next)=>{
    try{
      const {tenantId,shopId,itemId}=req.params,key=idempotencyKey(req),body=req.body as Record<string,unknown>|null;
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(itemId)){res.status(400).json({error:"Valid tenant, shop and item IDs are required."});return;}
      if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const barcode=typeof body?.barcode==="string"?body.barcode.trim():"",type=typeof body?.barcodeType==="string"?body.barcodeType:"custom",label=typeof body?.label==="string"?body.label.trim():"";
      if(!barcode||barcode.length>128||!BARCODE_TYPES.has(type)||label.length>100){res.status(400).json({error:"Barcode details are invalid."});return;}
      const hash=createHash("sha256").update(JSON.stringify({itemId,barcode,type,label})).digest("hex");
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"catalog.manage",async client=>{
        const reservation=await reserveIdempotency(client,tenantId,shopId,key,hash);
        if(reservation.conflict)return{status:409,body:{error:"Idempotency key conflict."}};if(reservation.replay)return reservation.replay;
        const inserted=await client.query<BarcodeRow>("INSERT INTO public.item_barcodes(tenant_id,shop_id,item_id,barcode,barcode_type,label) "+
          "VALUES($1,$2,$3,$4,$5,$6) RETURNING id,barcode,barcode_type,label,is_primary",[tenantId,shopId,itemId,barcode,type,label||null]);
        const bodyOut={barcode:inserted.rows[0]};await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) "+
          "VALUES($1,$2,$3,'catalog.barcode.created','item',$4,$5::jsonb,$6)",
          [tenantId,shopId,String(res.locals.cloudUserId),itemId,JSON.stringify(bodyOut),randomUUID()]);
        await saveIdempotentResponse(client,tenantId,shopId,key,201,bodyOut);return{status:201,body:bodyOut};
      });res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){if(!sendDbConflict(error,res))next(error);}
  });

  router.get("/tenants/:tenantId/shops/:shopId/godowns",async(req,res,next)=>{
    try{const{tenantId,shopId}=req.params;if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      const rows=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"stock.read",client=>
        client.query<{id:string;name:string;is_default:boolean}>("SELECT id,name,is_default FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 ORDER BY is_default DESC,lower(name)",[tenantId,shopId]));
      res.setHeader("Cache-Control","no-store");res.json({items:rows.rows});
    }catch(error){next(error);}
  });

  router.post("/tenants/:tenantId/shops/:shopId/godowns",async(req,res,next)=>{
    try{const{tenantId,shopId}=req.params,key=idempotencyKey(req),body=req.body as Record<string,unknown>|null;
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const name=typeof body?.name==="string"?body.name.trim():"";if(!name||name.length>150){res.status(400).json({error:"Godown name is required."});return;}
      const hash=createHash("sha256").update(JSON.stringify({name})).digest("hex");
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"stock.adjust",async client=>{
        const reservation=await reserveIdempotency(client,tenantId,shopId,key,hash);if(reservation.conflict)return{status:409,body:{error:"Idempotency key conflict."}};if(reservation.replay)return reservation.replay;
        const created=await client.query<{id:string;name:string;is_default:boolean}>(
          "INSERT INTO public.godowns(tenant_id,shop_id,name,is_default) VALUES($1,$2,$3,NOT EXISTS(SELECT 1 FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2)) RETURNING id,name,is_default",
          [tenantId,shopId,name]);
        const out={godown:created.rows[0]};await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) "+
          "VALUES($1,$2,$3,'stock.godown.created','godown',$4,$5::jsonb,$6)",
          [tenantId,shopId,String(res.locals.cloudUserId),created.rows[0]?.id,JSON.stringify(out),randomUUID()]);
        await saveIdempotentResponse(client,tenantId,shopId,key,201,out);return{status:201,body:out};
      });res.status(result.status).json(result.body);
    }catch(error){if(!sendDbConflict(error,res))next(error);}
  });

  router.get("/tenants/:tenantId/shops/:shopId/stock",async(req,res,next)=>{
    try{const{tenantId,shopId}=req.params;if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      const q=typeof req.query.q==="string"?req.query.q.trim():"";if(q.length>100){res.status(400).json({error:"Search query is too long."});return;}
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"stock.read",async client=>{
        const rows=await client.query("SELECT i.id AS item_id,i.name,i.sku,i.base_unit,g.id AS godown_id,g.name AS godown_name,b.id AS batch_id,b.batch_number,s.quantity::text AS quantity,s.updated_at "+
          "FROM public.stock_balances s JOIN public.items i ON i.tenant_id=s.tenant_id AND i.shop_id=s.shop_id AND i.id=s.item_id "+
          "JOIN public.godowns g ON g.tenant_id=s.tenant_id AND g.shop_id=s.shop_id AND g.id=s.godown_id "+
          "LEFT JOIN public.item_batches b ON b.tenant_id=s.tenant_id AND b.shop_id=s.shop_id AND b.id=s.batch_id "+
          "WHERE s.tenant_id=$1 AND s.shop_id=$2 AND ($3='' OR position(lower($3) in lower(i.name))>0 OR position(lower($3) in lower(coalesce(i.sku,'')))>0) "+
          "ORDER BY lower(i.name),lower(g.name),b.batch_number LIMIT 500",[tenantId,shopId,q]);
        return{items:rows.rows};
      });res.setHeader("Cache-Control","no-store");res.json(result);
    }catch(error){next(error);}
  });

  router.get("/tenants/:tenantId/shops/:shopId/stock/movements",async(req,res,next)=>{
    try{
      const{tenantId,shopId}=req.params;
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      const itemId=typeof req.query.itemId==="string"?req.query.itemId:"";
      if(itemId&&!UUID.test(itemId)){res.status(400).json({error:"Item ID is invalid."});return;}
      const limit=Number(req.query.limit??100);
      if(!Number.isSafeInteger(limit)||limit<1||limit>200){res.status(400).json({error:"Limit must be from 1 to 200."});return;}
      const rows=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"stock.read",client=>
        client.query("SELECT m.id,m.item_id,i.name AS item_name,m.godown_id,g.name AS godown_name,m.batch_id,m.movement_type,m.quantity_delta::text AS quantity_delta,m.unit,m.source_type,m.unit_cost::text AS unit_cost,m.occurred_at,m.reason "+
          "FROM public.stock_movements m JOIN public.items i ON i.tenant_id=m.tenant_id AND i.shop_id=m.shop_id AND i.id=m.item_id "+
          "JOIN public.godowns g ON g.tenant_id=m.tenant_id AND g.shop_id=m.shop_id AND g.id=m.godown_id "+
          "WHERE m.tenant_id=$1 AND m.shop_id=$2 AND ($3='' OR m.item_id=$3::uuid) "+
          "ORDER BY m.occurred_at DESC,m.id DESC LIMIT $4",[tenantId,shopId,itemId,limit]));
      res.setHeader("Cache-Control","no-store");res.json({items:rows.rows});
    }catch(error){next(error);}
  });

  router.post("/tenants/:tenantId/shops/:shopId/stock/adjustments",async(req,res,next)=>{
    try{
      const{tenantId,shopId}=req.params,key=idempotencyKey(req),body=req.body as Record<string,unknown>|null;
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const itemId=typeof body?.itemId==="string"?body.itemId:"",godownId=typeof body?.godownId==="string"?body.godownId:"";
      const batchId=body?.batchId===undefined||body.batchId===null||body.batchId===""?null:typeof body.batchId==="string"?body.batchId:"invalid";
      const type=typeof body?.movementType==="string"?body.movementType:"";
      const quantity=validAmount(body?.quantity,3,false),reason=typeof body?.reason==="string"?body.reason.trim():"";
      if(!UUID.test(itemId)||!UUID.test(godownId)||(batchId!==null&&!UUID.test(batchId))||!MOVEMENT_TYPES.has(type)||!quantity||!reason||reason.length>500){
        res.status(400).json({error:"Item, godown, positive quantity, supported movement type and reason are required."});return;
      }
      const unitCost=body?.unitCost===undefined||body.unitCost===null||body.unitCost===""?null:validAmount(body.unitCost,4);
      if(body?.unitCost!==undefined&&body.unitCost!==null&&body.unitCost!==""&&unitCost===null){res.status(400).json({error:"Unit cost is invalid."});return;}
      const signedDelta=type==="adjustment_out"?"-"+quantity:quantity;
      const request={itemId,godownId,batchId,type,quantity,reason,unitCost};
      const hash=createHash("sha256").update(JSON.stringify(request)).digest("hex");
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"stock.adjust",async client=>{
        const item=await client.query<{base_unit:string;track_stock:boolean}>(
          "SELECT base_unit,track_stock FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true FOR UPDATE",
          [tenantId,shopId,itemId]);
        if(!item.rows[0])return{status:404,body:{error:"Active item was not found."}};
        if(!item.rows[0].track_stock)return{status:400,body:{error:"Stock tracking is disabled for this item."}};
        const godown=await client.query("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR SHARE",[tenantId,shopId,godownId]);
        if(!godown.rows[0])return{status:400,body:{error:"Godown does not belong to this shop."}};
        if(batchId){const batch=await client.query("SELECT id FROM public.item_batches WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND id=$4 FOR SHARE",[tenantId,shopId,itemId,batchId]);
          if(!batch.rows[0])return{status:400,body:{error:"Batch does not belong to this item and shop."}};}
        const reservation=await reserveIdempotency(client,tenantId,shopId,key,hash);
        if(reservation.conflict)return{status:409,body:{error:"Idempotency key conflict."}};if(reservation.replay)return reservation.replay;
        if(type==="opening"){
          const priorOpening=await client.query("SELECT 1 FROM public.stock_movements WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NOT DISTINCT FROM $5::uuid AND movement_type='opening' LIMIT 1",[tenantId,shopId,itemId,godownId,batchId]);
          if(priorOpening.rows[0]){
            const conflictBody={error:"Opening stock has already been recorded for this item, godown and batch."};
            await saveIdempotentResponse(client,tenantId,shopId,key,409,conflictBody);
            return{status:409,body:conflictBody};
          }
        }
        await client.query("INSERT INTO public.stock_balances(tenant_id,shop_id,item_id,godown_id,batch_id,quantity) "+
          "VALUES($1,$2,$3,$4,$5,0) ON CONFLICT(tenant_id,shop_id,item_id,godown_id,batch_id) DO NOTHING",
          [tenantId,shopId,itemId,godownId,batchId]);
        const updated=await client.query<{quantity:string}>(
          "UPDATE public.stock_balances SET quantity=quantity+$6,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NOT DISTINCT FROM $5::uuid AND quantity+$6>=0 RETURNING quantity::text AS quantity",
          [tenantId,shopId,itemId,godownId,batchId,signedDelta]);
        if(!updated.rows[0]){
          const conflictBody={error:"Insufficient stock for this adjustment."};
          await saveIdempotentResponse(client,tenantId,shopId,key,409,conflictBody);
          return{status:409,body:conflictBody};
        }
        const movement=await client.query<{id:string}>(
          "INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,unit_cost,actor_user_id,reason) "+
          "VALUES($1,$2,$3,$4,$5,$6,$7,$8,'manual_adjustment',$9,$10,$11) RETURNING id",
          [tenantId,shopId,itemId,godownId,batchId,type,signedDelta,item.rows[0].base_unit,unitCost,String(res.locals.cloudUserId),reason]);
        const out={movementId:movement.rows[0]?.id,itemId,godownId,batchId,movementType:type,quantityDelta:signedDelta,unit:item.rows[0].base_unit,balance:updated.rows[0].quantity};
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,reason,after_snapshot,request_id) "+
          "VALUES($1,$2,$3,'stock.adjusted','item',$4,$5,$6::jsonb,$7)",
          [tenantId,shopId,String(res.locals.cloudUserId),itemId,reason,JSON.stringify(out),randomUUID()]);
        await saveIdempotentResponse(client,tenantId,shopId,key,201,out);return{status:201,body:out};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){if(!sendDbConflict(error,res))next(error);}
  });

  router.get("/tenants/:tenantId/shops/:shopId/items/:itemId/batches",async(req,res,next)=>{
    try{
      const{tenantId,shopId,itemId}=req.params;
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(itemId)){res.status(400).json({error:"Valid tenant, shop and item IDs are required."});return;}
      const rows=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"stock.read",client=>
        client.query("SELECT id,batch_number,manufacture_date,expiry_date,purchase_price::text,sale_price::text,mrp::text,created_at FROM public.item_batches WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 ORDER BY expiry_date NULLS LAST,batch_number",[tenantId,shopId,itemId]));
      res.setHeader("Cache-Control","no-store");res.json({items:rows.rows});
    }catch(error){next(error);}
  });

  router.post("/tenants/:tenantId/shops/:shopId/items/:itemId/batches",async(req,res,next)=>{
    try{
      const{tenantId,shopId,itemId}=req.params,key=idempotencyKey(req),body=req.body as Record<string,unknown>|null;
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(itemId)){res.status(400).json({error:"Valid tenant, shop and item IDs are required."});return;}
      if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const batchNumber=typeof body?.batchNumber==="string"?body.batchNumber.trim():"";
      const manufactureDate=body?.manufactureDate===undefined||body.manufactureDate===null||body.manufactureDate===""?null:typeof body.manufactureDate==="string"?body.manufactureDate:"invalid";
      const expiryDate=body?.expiryDate===undefined||body.expiryDate===null||body.expiryDate===""?null:typeof body.expiryDate==="string"?body.expiryDate:"invalid";
      const datePattern=/^\d{4}-\d{2}-\d{2}$/;
      const dateOk=(v:string|null)=>v===null||(datePattern.test(v)&&!Number.isNaN(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v);
      if(!batchNumber||batchNumber.length>100||!dateOk(manufactureDate)||!dateOk(expiryDate)||(manufactureDate&&expiryDate&&expiryDate<manufactureDate)){res.status(400).json({error:"Batch number and valid manufacture/expiry dates are required."});return;}
      const amount=(v:unknown)=>v===undefined||v===null||v===""?null:validAmount(v,2);
      const purchasePrice=amount(body?.purchasePrice),salePrice=amount(body?.salePrice),mrp=amount(body?.mrp);
      if([body?.purchasePrice,body?.salePrice,body?.mrp].some((v,i)=>v!==undefined&&v!==null&&v!==""&&[purchasePrice,salePrice,mrp][i]===null)){res.status(400).json({error:"Batch prices are invalid."});return;}
      const request={itemId,batchNumber,manufactureDate,expiryDate,purchasePrice,salePrice,mrp};
      const hash=createHash("sha256").update(JSON.stringify(request)).digest("hex");
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"catalog.manage",async client=>{
        const item=await client.query("SELECT id FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true FOR SHARE",[tenantId,shopId,itemId]);
        if(!item.rows[0])return{status:404,body:{error:"Active item was not found."}};
        const reservation=await reserveIdempotency(client,tenantId,shopId,key,hash);
        if(reservation.conflict)return{status:409,body:{error:"Idempotency key conflict."}};if(reservation.replay)return reservation.replay;
        const inserted=await client.query<{id:string;batch_number:string;manufacture_date:string|null;expiry_date:string|null;purchase_price:string|null;sale_price:string|null;mrp:string|null;created_at:Date}>("INSERT INTO public.item_batches(tenant_id,shop_id,item_id,batch_number,manufacture_date,expiry_date,purchase_price,sale_price,mrp) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,batch_number,manufacture_date,expiry_date,purchase_price::text,sale_price::text,mrp::text,created_at",[tenantId,shopId,itemId,batchNumber,manufactureDate,expiryDate,purchasePrice,salePrice,mrp]);
        const batch=inserted.rows[0];const out={batch};
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'catalog.batch.created','item_batch',$4,$5::jsonb,$6)",[tenantId,shopId,String(res.locals.cloudUserId),batch.id,JSON.stringify(out),randomUUID()]);
        await saveIdempotentResponse(client,tenantId,shopId,key,201,out);return{status:201,body:out};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){if(!sendDbConflict(error,res))next(error);}
  });

  router.patch("/tenants/:tenantId/shops/:shopId/items/:itemId/batches/:batchId",async(req,res,next)=>{
    try{
      const{tenantId,shopId,itemId,batchId}=req.params,key=idempotencyKey(req),body=req.body as Record<string,unknown>|null;
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(itemId)||!UUID.test(batchId)){res.status(400).json({error:"Valid tenant, shop, item and batch IDs are required."});return;}
      if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length===0){res.status(400).json({error:"At least one batch field is required."});return;}
      const allowed=new Set(["batchNumber","manufactureDate","expiryDate","purchasePrice","salePrice","mrp"]);
      if(Object.keys(body).some(k=>!allowed.has(k))){res.status(400).json({error:"Batch contains unsupported properties."});return;}
      const patch:Record<string,unknown>={};
      if(Object.prototype.hasOwnProperty.call(body,"batchNumber")){
        if(typeof body.batchNumber!=="string"||!body.batchNumber.trim()||body.batchNumber.trim().length>100){res.status(400).json({error:"Batch number is invalid."});return;}
        patch.batchNumber=body.batchNumber.trim();
      }
      const datePattern=/^\d{4}-\d{2}-\d{2}$/;
      const dateOk=(v:string|null)=>v===null||(datePattern.test(v)&&!Number.isNaN(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v);
      for(const field of ["manufactureDate","expiryDate"]){
        if(!Object.prototype.hasOwnProperty.call(body,field))continue;
        const value=body[field];
        if(value===null||value===""){patch[field]=null;continue;}
        if(typeof value!=="string"||!dateOk(value)){res.status(400).json({error:field+" is invalid."});return;}
        patch[field]=value;
      }
      for(const field of ["purchasePrice","salePrice","mrp"]){
        if(!Object.prototype.hasOwnProperty.call(body,field))continue;
        const value=body[field];
        if(value===null||value===""){patch[field]=null;continue;}
        const amount=validAmount(value,2);
        if(amount===null){res.status(400).json({error:field+" is invalid."});return;}
        patch[field]=amount;
      }
      const manufacture=patch.manufactureDate,expiry=patch.expiryDate;
      if(typeof manufacture==="string"&&typeof expiry==="string"&&expiry<manufacture){res.status(400).json({error:"Expiry date cannot be earlier than manufacture date."});return;}
      const request=Object.fromEntries(Object.keys(patch).sort().map(k=>[k,patch[k]]));
      const hash=createHash("sha256").update(JSON.stringify({itemId,batchId,patch:request})).digest("hex");
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"catalog.manage",async client=>{
        const selected=await client.query<{id:string;batch_number:string;manufacture_date:string|null;expiry_date:string|null;purchase_price:string|null;sale_price:string|null;mrp:string|null;created_at:Date}>(
          "SELECT id,batch_number,manufacture_date,expiry_date,purchase_price::text,sale_price::text,mrp::text,created_at FROM public.item_batches WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND id=$4 FOR UPDATE",
          [tenantId,shopId,itemId,batchId]
        );
        const current=selected.rows[0];
        if(!current)return{status:404,body:{error:"Batch was not found for this item."}};
        const reservation=await reserveIdempotency(client,tenantId,shopId,key,hash);
        if(reservation.conflict)return{status:409,body:{error:"Idempotency key conflict."}};
        if(reservation.replay)return reservation.replay;
        if(Object.prototype.hasOwnProperty.call(patch,"batchNumber")&&patch.batchNumber!==current.batch_number||
           Object.prototype.hasOwnProperty.call(patch,"purchasePrice")&&patch.purchasePrice!==current.purchase_price){
          const history=await client.query<{has_history:boolean}>(
            "SELECT EXISTS(SELECT 1 FROM public.stock_movements WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND batch_id=$4) OR EXISTS(SELECT 1 FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND batch_id=$4 AND quantity<>0) AS has_history",
            [tenantId,shopId,itemId,batchId]
          );
          if(history.rows[0]?.has_history){
            const out={error:"Batch number and purchase cost cannot be changed after stock movements or balances exist."};
            await saveIdempotentResponse(client,tenantId,shopId,key,409,out);
            return{status:409,body:out};
          }
        }
        const columns:Record<string,string>={batchNumber:"batch_number",manufactureDate:"manufacture_date",expiryDate:"expiry_date",purchasePrice:"purchase_price",salePrice:"sale_price",mrp:"mrp"};
        const values:unknown[]=[tenantId,shopId,itemId,batchId],assignments:string[]=[];
        for(const field of Object.keys(patch).sort()){values.push(patch[field]);assignments.push(columns[field]+"=$"+values.length);}
        const updated=await client.query(
          "UPDATE public.item_batches SET "+assignments.join(",")+" WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND id=$4 RETURNING id,batch_number,manufacture_date,expiry_date,purchase_price::text,sale_price::text,mrp::text,created_at",
          values
        );
        const out={batch:updated.rows[0]};
        await client.query(
          "INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'catalog.batch.updated','item_batch',$4,$5::jsonb,$6::jsonb,$7)",
          [tenantId,shopId,String(res.locals.cloudUserId),batchId,JSON.stringify({batch:current}),JSON.stringify(out),randomUUID()]
        );
        await saveIdempotentResponse(client,tenantId,shopId,key,200,out);
        return{status:200,body:out};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){if(!sendDbConflict(error,res))next(error);}
  });

  router.post("/tenants/:tenantId/shops/:shopId/stock/transfers",async(req,res,next)=>{
    try{
      const{tenantId,shopId}=req.params,key=idempotencyKey(req),body=req.body as Record<string,unknown>|null;
      if(!UUID.test(tenantId)||!UUID.test(shopId)){res.status(400).json({error:"Valid tenant and shop IDs are required."});return;}
      if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const itemId=typeof body?.itemId==="string"?body.itemId:"",fromGodownId=typeof body?.fromGodownId==="string"?body.fromGodownId:"",toGodownId=typeof body?.toGodownId==="string"?body.toGodownId:"";
      const batchId=body?.batchId===undefined||body.batchId===null||body.batchId===""?null:typeof body.batchId==="string"?body.batchId:"invalid";
      const quantity=validAmount(body?.quantity,3,false),reason=typeof body?.reason==="string"?body.reason.trim():"";
      if(!UUID.test(itemId)||!UUID.test(fromGodownId)||!UUID.test(toGodownId)||fromGodownId===toGodownId||(batchId!==null&&!UUID.test(batchId))||!quantity||!reason||reason.length>500){res.status(400).json({error:"Item, different source and destination godowns, positive quantity and reason are required."});return;}
      const request={itemId,fromGodownId,toGodownId,batchId,quantity,reason};
      const hash=createHash("sha256").update(JSON.stringify(request)).digest("hex");
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"stock.transfer",async client=>{
        const item=await client.query<{base_unit:string;track_stock:boolean}>("SELECT base_unit,track_stock FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 AND is_active=true FOR UPDATE",[tenantId,shopId,itemId]);
        if(!item.rows[0])return{status:404,body:{error:"Active item was not found."}};
        if(!item.rows[0].track_stock)return{status:400,body:{error:"Stock tracking is disabled for this item."}};
        const godowns=await client.query<{id:string}>("SELECT id FROM public.godowns WHERE tenant_id=$1 AND shop_id=$2 AND id=ANY($3::uuid[]) ORDER BY id FOR SHARE",[tenantId,shopId,[fromGodownId,toGodownId]]);
        if(godowns.rows.length!==2)return{status:400,body:{error:"Both godowns must belong to this shop."}};
        if(batchId){const batch=await client.query("SELECT id FROM public.item_batches WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND id=$4 FOR SHARE",[tenantId,shopId,itemId,batchId]);if(!batch.rows[0])return{status:400,body:{error:"Batch does not belong to this item and shop."}};}
        const reservation=await reserveIdempotency(client,tenantId,shopId,key,hash);
        if(reservation.conflict)return{status:409,body:{error:"Idempotency key conflict."}};if(reservation.replay)return reservation.replay;
        const source=await client.query("UPDATE public.stock_balances SET quantity=quantity-$6,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND godown_id=$4 AND batch_id IS NOT DISTINCT FROM $5::uuid AND quantity >= $6 RETURNING quantity::text AS quantity",[tenantId,shopId,itemId,fromGodownId,batchId,quantity]);
        if(!source.rows[0]){const out={error:"Insufficient stock in the source godown."};await saveIdempotentResponse(client,tenantId,shopId,key,409,out);return{status:409,body:out};}
        await client.query("INSERT INTO public.stock_balances(tenant_id,shop_id,item_id,godown_id,batch_id,quantity) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(tenant_id,shop_id,item_id,godown_id,batch_id) DO UPDATE SET quantity=public.stock_balances.quantity+EXCLUDED.quantity,updated_at=now()",[tenantId,shopId,itemId,toGodownId,batchId,quantity]);
        const transferId=randomUUID();
        const movements=await client.query<{id:string}>("INSERT INTO public.stock_movements(tenant_id,shop_id,item_id,godown_id,batch_id,movement_type,quantity_delta,unit,source_type,source_id,actor_user_id,reason) VALUES($1,$2,$3,$4,$5,'transfer_out',-($6::numeric),$7,'stock_transfer',$8,$9,$10),($1,$2,$3,$11,$5,'transfer_in',$6::numeric,$7,'stock_transfer',$8,$9,$10) RETURNING id",[tenantId,shopId,itemId,fromGodownId,batchId,quantity,item.rows[0].base_unit,transferId,String(res.locals.cloudUserId),reason,toGodownId]);
        const out={transferId,itemId,fromGodownId,toGodownId,batchId,quantity,unit:item.rows[0].base_unit,movementIds:movements.rows.map(x=>x.id)};
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,reason,after_snapshot,request_id) VALUES($1,$2,$3,'stock.transferred','stock_transfer',$4,$5,$6::jsonb,$7)",[tenantId,shopId,String(res.locals.cloudUserId),transferId,reason,JSON.stringify(out),randomUUID()]);
        await saveIdempotentResponse(client,tenantId,shopId,key,201,out);return{status:201,body:out};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){if(!sendDbConflict(error,res))next(error);}
  });

  router.get("/tenants/:tenantId/shops/:shopId/items/:itemId/barcodes",async(req,res,next)=>{
    try{
      const{tenantId,shopId,itemId}=req.params;
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(itemId)){res.status(400).json({error:"Valid tenant, shop and item IDs are required."});return;}
      const rows=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"catalog.read",client=>
        client.query("SELECT id,barcode,barcode_type,label,is_primary FROM public.item_barcodes WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 ORDER BY is_primary DESC,barcode",[tenantId,shopId,itemId]));
      res.setHeader("Cache-Control","no-store");res.json({items:rows.rows});
    }catch(error){next(error);}
  });

  router.post("/tenants/:tenantId/shops/:shopId/items/:itemId/barcodes/:barcodeId/primary",async(req,res,next)=>{
    try{
      const{tenantId,shopId,itemId,barcodeId}=req.params,key=idempotencyKey(req);
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(itemId)||!UUID.test(barcodeId)){res.status(400).json({error:"Valid tenant, shop, item and barcode IDs are required."});return;}
      if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const hash=createHash("sha256").update(JSON.stringify({itemId,barcodeId,action:"set_primary"})).digest("hex");
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"catalog.manage",async client=>{
        const found=await client.query<BarcodeRow>("SELECT id,barcode,barcode_type,label,is_primary FROM public.item_barcodes WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND id=$4 FOR UPDATE",[tenantId,shopId,itemId,barcodeId]);
        if(!found.rows[0])return{status:404,body:{error:"Barcode was not found for this item."}};
        const reservation=await reserveIdempotency(client,tenantId,shopId,key,hash);
        if(reservation.conflict)return{status:409,body:{error:"Idempotency key conflict."}};if(reservation.replay)return reservation.replay;
        await client.query("UPDATE public.item_barcodes SET is_primary=false WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND is_primary=true",[tenantId,shopId,itemId]);
        const updated=await client.query<BarcodeRow>("UPDATE public.item_barcodes SET is_primary=true WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND id=$4 RETURNING id,barcode,barcode_type,label,is_primary",[tenantId,shopId,itemId,barcodeId]);
        const out={barcode:updated.rows[0]};
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,after_snapshot,request_id) VALUES($1,$2,$3,'catalog.barcode.primary_changed','item',$4,$5::jsonb,$6)",[tenantId,shopId,String(res.locals.cloudUserId),itemId,JSON.stringify(out),randomUUID()]);
        await saveIdempotentResponse(client,tenantId,shopId,key,200,out);return{status:200,body:out};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){if(!sendDbConflict(error,res))next(error);}
  });

  router.delete("/tenants/:tenantId/shops/:shopId/items/:itemId/barcodes/:barcodeId",async(req,res,next)=>{
    try{
      const{tenantId,shopId,itemId,barcodeId}=req.params,key=idempotencyKey(req);
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(itemId)||!UUID.test(barcodeId)){res.status(400).json({error:"Valid tenant, shop, item and barcode IDs are required."});return;}
      if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const hash=createHash("sha256").update(JSON.stringify({itemId,barcodeId,action:"delete"})).digest("hex");
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"catalog.manage",async client=>{
        const reservation=await reserveIdempotency(client,tenantId,shopId,key,hash);
        if(reservation.conflict)return{status:409,body:{error:"Idempotency key conflict."}};if(reservation.replay)return reservation.replay;
        const deleted=await client.query<BarcodeRow>("DELETE FROM public.item_barcodes WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND id=$4 RETURNING id,barcode,barcode_type,label,is_primary",[tenantId,shopId,itemId,barcodeId]);
        if(!deleted.rows[0]){const out={error:"Barcode was not found for this item."};await saveIdempotentResponse(client,tenantId,shopId,key,404,out);return{status:404,body:out};}
        const out={deletedBarcode:deleted.rows[0]};
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,request_id) VALUES($1,$2,$3,'catalog.barcode.deleted','item',$4,$5::jsonb,$6)",[tenantId,shopId,String(res.locals.cloudUserId),itemId,JSON.stringify(out),randomUUID()]);
        await saveIdempotentResponse(client,tenantId,shopId,key,200,out);return{status:200,body:out};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){if(!sendDbConflict(error,res))next(error);}
  });

  router.post("/tenants/:tenantId/shops/:shopId/items/:itemId/archive",async(req,res,next)=>{
    try{
      const{tenantId,shopId,itemId}=req.params,key=idempotencyKey(req);
      if(!UUID.test(tenantId)||!UUID.test(shopId)||!UUID.test(itemId)){res.status(400).json({error:"Valid tenant, shop and item IDs are required."});return;}
      if(!key){res.status(400).json({error:"A valid Idempotency-Key header is required."});return;}
      const hash=createHash("sha256").update(JSON.stringify({itemId,action:"archive"})).digest("hex");
      const result=await withAuthorizedShopTransaction(pool,{userId:String(res.locals.cloudUserId),tenantId,shopId},"catalog.manage",async client=>{
        const reservation=await reserveIdempotency(client,tenantId,shopId,key,hash);
        if(reservation.conflict)return{status:409,body:{error:"Idempotency key conflict."}};if(reservation.replay)return reservation.replay;
        const item=await client.query<{id:string;name:string;is_active:boolean}>("SELECT id,name,is_active FROM public.items WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 FOR UPDATE",[tenantId,shopId,itemId]);
        if(!item.rows[0]){const out={error:"Item was not found."};await saveIdempotentResponse(client,tenantId,shopId,key,404,out);return{status:404,body:out};}
        const stock=await client.query<{has_stock:boolean}>("SELECT EXISTS(SELECT 1 FROM public.stock_balances WHERE tenant_id=$1 AND shop_id=$2 AND item_id=$3 AND quantity>0) AS has_stock",[tenantId,shopId,itemId]);
        if(stock.rows[0]?.has_stock){const out={error:"Item cannot be archived while positive stock remains. Transfer or adjust stock first."};await saveIdempotentResponse(client,tenantId,shopId,key,409,out);return{status:409,body:out};}
        const updated=await client.query<{id:string;name:string;is_active:boolean;updated_at:Date}>("UPDATE public.items SET is_active=false,updated_at=now() WHERE tenant_id=$1 AND shop_id=$2 AND id=$3 RETURNING id,name,is_active,updated_at",[tenantId,shopId,itemId]);
        const out={item:updated.rows[0]};
        await client.query("INSERT INTO public.audit_logs(tenant_id,shop_id,actor_user_id,action,entity_type,entity_id,before_snapshot,after_snapshot,request_id) VALUES($1,$2,$3,'catalog.item.archived','item',$4,$5::jsonb,$6::jsonb,$7)",[tenantId,shopId,String(res.locals.cloudUserId),itemId,JSON.stringify(item.rows[0]),JSON.stringify(out),randomUUID()]);
        await saveIdempotentResponse(client,tenantId,shopId,key,200,out);return{status:200,body:out};
      });
      res.setHeader("Cache-Control","no-store");res.status(result.status).json(result.body);
    }catch(error){next(error);}
  });

  return router;
}
