import React,{useEffect,useMemo,useState} from "react";
import {AlertTriangle,ArrowRight,CalendarDays,FileText,Lock,Package,RefreshCw,ShoppingBag,TrendingUp,Truck,Unlock,Wallet} from "lucide-react";
import {getJson} from "./cloudApi";

type Props={tenantId:string;shopId:string;shopName:string;onNavigate:(tab:any)=>void};
type Product={id:string;name:string;brand?:string;volume_ml?:number;bottles_per_case?:number;purchase_price?:string;sale_price?:string};
type Summary={
 purchases:Array<{receipt_date:string;receipt_count:number;grand_total:string}>;
 counterSales:Array<{business_date:string;sale_count:number;cash_total:string;upi_total:string;card_total:string;other_total:string;grand_total:string}>;
 wholesaleSales:Array<{document_date:string;invoice_number:string;party_name:string;total_amount:string}>;
 returns:Array<{document_date:string;invoice_number:string;document_type:string;total_amount:string}>;
 stock:Array<{item_id:string;brand:string;name:string;volume_ml:number;bottles_per_case:number;stock_bottles:string;stock_value:string}>;
 closings:Array<{business_date:string;shift_name:string;status:string;variance_value:string;cash_total:string;upi_total:string;card_total:string}>;
 profitAndLoss:{sales_revenue:string;cost_of_goods_sold:string;gross_profit:string;net_after_breakage:string};
};
const iso=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const money=(v:unknown)=>"₹"+Number(v||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const n=(v:unknown)=>Number(v||0);
export default function CloudLiquorDashboard({tenantId,shopId,shopName,onNavigate}:Props){
 const [summary,setSummary]=useState<Summary|null>(null),[products,setProducts]=useState<Product[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const today=iso(new Date());
 const base="/api/v2/tenants/"+encodeURIComponent(tenantId)+"/shops/"+encodeURIComponent(shopId)+"/liquor";
 const refresh=async()=>{
  setBusy(true);setError("");
  const start=new Date();start.setDate(1);const from=iso(start);
  try{
   const [report,catalog]=await Promise.all([
    getJson<Summary>(base+"/reports/summary?from="+from+"&to="+today),
    getJson<{items:Product[]}>(base+"/products")
   ]);
   setSummary(report);setProducts(catalog.items||[]);
  }catch(e){setError(e instanceof Error?e.message:"Unable to load Liquor dashboard.");}
  finally{setBusy(false);}
 };
 useEffect(()=>{void refresh();},[tenantId,shopId]);
 const metrics=useMemo(()=>{
  const counter=summary?.counterSales.filter(x=>x.business_date===today)||[];
  const wholesale=summary?.wholesaleSales.filter(x=>x.document_date===today)||[];
  const purchases=summary?.purchases.filter(x=>x.receipt_date===today)||[];
  const counterTotal=counter.reduce((s,x)=>s+n(x.grand_total),0);
  const wholesaleTotal=wholesale.reduce((s,x)=>s+n(x.total_amount),0);
  const purchaseTotal=purchases.reduce((s,x)=>s+n(x.grand_total),0);
  const stock=summary?.stock||[];
  const stockValue=stock.reduce((s,x)=>s+n(x.stock_value),0);
  const bottles=stock.reduce((s,x)=>s+n(x.stock_bottles),0);
  const outOfStock=stock.filter(x=>n(x.stock_bottles)<=0);
  const closing=(summary?.closings||[]).find(x=>x.business_date===today&&x.status==="finalized"&&x.shift_name==="FULL_DAY");
  const receivables=(summary?.partySales||[]).reduce((s,x)=>s+n(x.outstanding_total),0);
  return {counterTotal,wholesaleTotal,totalSales:counterTotal+wholesaleTotal,purchaseTotal,stockValue,bottles,outOfStock,closing,receivables,stock};
 },[summary,today]);
 const recent=[...(summary?.counterSales||[]).map(x=>({date:x.business_date,label:"Counter sales",detail:x.sale_count+" bills",amount:x.grand_total})),...(summary?.wholesaleSales||[]).map(x=>({date:x.document_date,label:x.invoice_number,detail:x.party_name,amount:x.total_amount}))].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,7);
 return <div className="cw-content cw-liquor-dashboard">
  <div className="cw-section"><div><small className="cw-eyebrow">LIQUOR SHOP OPERATIONS</small><h2>{shopName}</h2><p>Offline-aligned Liquor Shop dashboard · {today}</p></div><button className="cw-ghost" onClick={()=>void refresh()} disabled={busy}><RefreshCw size={14} className={busy?"animate-spin":""}/>{busy?"Refreshing…":"Refresh"}</button></div>
  {error&&<div className="cw-error">{error}</div>}
  <div className="cw-liquor-actions">
   <button className="cw-primary" onClick={()=>onNavigate("counter")}><ShoppingBag size={16}/> New Counter Sale</button>
   <button className="cw-ghost" onClick={()=>onNavigate("wholesale")}><FileText size={16}/> New Wholesale Bill</button>
   <button className="cw-ghost" onClick={()=>onNavigate("purchases")}><Truck size={16}/> New Purchase</button>
  </div>
  <div className="cw-liquor-kpis">
   <article><span><TrendingUp size={16}/> Today Total Sales</span><strong>{money(metrics.totalSales)}</strong><small>Counter {money(metrics.counterTotal)} · Wholesale {money(metrics.wholesaleTotal)}</small></article>
   <article><span><Package size={16}/> Current Inventory Value</span><strong>{money(metrics.stockValue)}</strong><small>{products.length} active SKUs · {metrics.bottles.toLocaleString("en-IN")} bottles</small></article>
   <article><span><Wallet size={16}/> Wholesale Receivables</span><strong>{money(metrics.receivables)}</strong><small>Today purchases: {money(metrics.purchaseTotal)}</small></article>
   <article className={metrics.closing?"is-closed":"is-open"}><span>{metrics.closing?<Lock size={16}/>:<Unlock size={16}/>} Full-Day Closing</span><strong>{metrics.closing?"Closed":"Open for Billing"}</strong><small>{metrics.closing?"Variance: "+money(metrics.closing.variance_value):"DAY + NIGHT combined closing"}</small><button onClick={()=>onNavigate("closing")}>Manage <ArrowRight size={13}/></button></article>
  </div>
  <div className="cw-liquor-panels">
   <section className="cw-panel cw-liquor-stock"><header><div><h3><AlertTriangle size={16}/> Out-of-stock products ({metrics.outOfStock.length})</h3><p>Products with zero or negative available bottles</p></div><button onClick={()=>onNavigate("stock")}>Open Stock <ArrowRight size={13}/></button></header>
    {metrics.outOfStock.length===0?<p className="cw-muted">No zero-stock products in the current report.</p>:<div className="cw-liquor-list">{metrics.outOfStock.slice(0,8).map(x=><div key={x.item_id}><b>{x.brand} — {x.name}</b><span>{x.volume_ml} ml · {n(x.stock_bottles)} bottles</span></div>)}</div>}
   </section>
   <section className="cw-panel"><header><div><h3>Recent Business Activity</h3><p>Latest counter and wholesale sales in this month</p></div><button onClick={()=>onNavigate("reports")}>All Reports <ArrowRight size={13}/></button></header>
    {recent.length===0?<p className="cw-muted">No posted sales found for this month.</p>:<div className="cw-liquor-list">{recent.map((x,i)=><div key={x.date+x.label+i}><span><b>{x.label}</b><small>{x.date} · {x.detail}</small></span><strong>{money(x.amount)}</strong></div>)}</div>}
   </section>
  </div>
  <section className="cw-panel cw-liquor-shortcuts"><header><div><h3>Liquor Shop Menus</h3><p>Open the operational menu you need</p></div></header><div>
   {[["products","Product Master",Package],["parties","Suppliers & Parties",Wallet],["purchases","Purchase Entry & Bills",Truck],["stock","Stock Management",Package],["ratecards","Wholesale Rate Cards",FileText],["wholesale","Wholesale Sales",FileText],["counter","Counter Sales & Bills",ShoppingBag],["stockevents","Stock Adjustments",AlertTriangle],["returns","Sales / Purchase Returns",FileText],["closing","Daily Closing",Lock],["reports","Liquor Reports",TrendingUp],["taxsettings","Tax Settings",CalendarDays]].map(([id,label,Icon])=>{const I=Icon as React.ElementType;return <button key={id as string} onClick={()=>onNavigate(id)}><I size={16}/>{label}<ArrowRight size={13}/></button>;})}
  </div></section>
 </div>;
}
