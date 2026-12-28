import React,{useEffect,useMemo,useState} from "react";
import {Activity,ArrowDownLeft,ArrowRight,ArrowUpRight,AlertTriangle,BarChart3,ClipboardList,Package,RefreshCw,ShoppingCart,Wallet} from "lucide-react";
import {getJson} from "./cloudApi";

type Props={tenantId:string;shopId:string;shopName:string;onNavigate:(tab:any)=>void};
type Item={id:string;name:string;baseUnit:string;purchasePrice:string;minStockAlert:string;trackStock:boolean};
type StockRow={item_id:string;name:string;godown_id:string;godown_name:string;quantity:string};
type Invoice={id:string;invoice_number:string;document_type:string;document_date:string;party_name_snapshot:string;total_amount:string;paid_amount:string;remaining_amount:string;status:string};
type Report={from:string;to:string;outstanding:Array<{party_id:string;name:string;balance:string}>;stockValuation:Array<{item_id:string;name:string;quantity:string;unit_cost:string;stock_value:string}>;profitAndLoss:{salesRevenue:string;purchaseAmount:string;costOfGoodsSold:string;grossProfit:string;otherIncome:string;expenses:string;netProfit:string}};
const iso=(date:Date)=>{const y=date.getFullYear(),m=String(date.getMonth()+1).padStart(2,"0"),d=String(date.getDate()).padStart(2,"0");return y+"-"+m+"-"+d;};
const money=(value:unknown)=>"₹"+Number(value||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const number=(value:unknown)=>Number(value||0);
export default function CloudDashboard({tenantId,shopId,shopName,onNavigate}:Props){
 const [report,setReport]=useState<Report|null>(null),[items,setItems]=useState<Item[]>([]),[stock,setStock]=useState<StockRow[]>([]),[invoices,setInvoices]=useState<Invoice[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const base="/api/v2/tenants/"+encodeURIComponent(tenantId)+"/shops/"+encodeURIComponent(shopId);
 const refresh=async()=>{
  setBusy(true);setError("");
  const now=new Date(),from=new Date(now.getFullYear(),now.getMonth(),1);
  const results=await Promise.allSettled([
   getJson<Report>(base+"/reports/summary?from="+iso(from)+"&to="+iso(now)),
   getJson<{items:Item[]}>(base+"/items"),
   getJson<{items:StockRow[]}>(base+"/stock"),
   getJson<{items:Invoice[]}>(base+"/invoices")
  ]);
  if(results[0].status==="fulfilled")setReport(results[0].value);else setReport(null);
  if(results[1].status==="fulfilled")setItems(results[1].value.items||[]);else setItems([]);
  if(results[2].status==="fulfilled")setStock(results[2].value.items||[]);else setStock([]);
  if(results[3].status==="fulfilled")setInvoices(results[3].value.items||[]);else setInvoices([]);
  const failed=results.filter(x=>x.status==="rejected").length;
  if(failed)setError(failed===4?"Dashboard data could not be loaded. Check your access and connection.":"Some dashboard sections are unavailable for your current role; available figures are shown.");
  setBusy(false);
 };
 useEffect(()=>{void refresh();},[tenantId,shopId]);
 const metrics=useMemo(()=>{
  const balances=report?.outstanding||[];
  const receivables=balances.reduce((sum,p)=>sum+Math.max(0,number(p.balance)),0);
  const payables=balances.reduce((sum,p)=>sum+Math.max(0,-number(p.balance)),0);
  const stockByItem=new Map<string,number>();
  stock.forEach(row=>stockByItem.set(row.item_id,(stockByItem.get(row.item_id)||0)+number(row.quantity)));
  const lowStock=items.filter(item=>item.trackStock&&number(item.minStockAlert)>0&&(stockByItem.get(item.id)||0)<=number(item.minStockAlert)).map(item=>({...item,quantity:stockByItem.get(item.id)||0})).slice(0,8);
  const sales=number(report?.profitAndLoss.salesRevenue),purchases=number(report?.profitAndLoss.purchaseAmount);
  const trend=Array.from({length:10},(_,i)=>{const d=new Date();d.setDate(d.getDate()-(9-i));return{date:iso(d),sales:0,purchases:0};});
  const byDate=new Map(trend.map(row=>[row.date,row]));
  invoices.forEach(inv=>{const row=byDate.get(String(inv.document_date).slice(0,10));if(!row)return;if(inv.document_type==="sale")row.sales+=number(inv.total_amount);if(inv.document_type==="purchase")row.purchases+=number(inv.total_amount);});
  const max=Math.max(1,...trend.flatMap(x=>[x.sales,x.purchases]));
  return{receivables,payables,sales,purchases,stockValue:(report?.stockValuation||[]).reduce((sum,row)=>sum+number(row.stock_value),0),lowStock,trend,max,recent:invoices.slice(0,8)};
 },[report,items,stock,invoices]);
 return <div className="co-wrap cloud-dashboard">
  <div className="co-heading"><div><h2>{shopName}</h2><p>Business Dashboard · Live overview · Month to date {report?report.from+" to "+report.to:""}</p></div><button className="cw-ghost" onClick={()=>void refresh()} disabled={busy}><RefreshCw size={14}/>{busy?"Refreshing…":"Refresh"}</button></div>
  {error&&<div className="cw-error">{error}</div>}
  <div className="cloud-dashboard-kpis">
   <article><span><ArrowUpRight size={16}/> To Receive</span><strong>{money(metrics.receivables)}</strong><small>Outstanding customer balances</small></article>
   <article><span><ArrowDownLeft size={16}/> To Pay</span><strong>{money(metrics.payables)}</strong><small>Outstanding supplier balances</small></article>
   <article><span><ShoppingCart size={16}/> Sales · Month to date</span><strong>{money(metrics.sales)}</strong><small>Posted sales invoices</small></article>
   <article><span><Wallet size={16}/> Purchases · Month to date</span><strong>{money(metrics.purchases)}</strong><small>Posted purchase invoices</small></article>
  </div>
  <div className="cloud-dashboard-grid">
   <section className="cloud-dashboard-panel cloud-dashboard-trend"><div className="cloud-dashboard-panel-head"><div><h3>Sales vs Purchases</h3><p>Recent 10 days · based on latest 200 invoices</p></div><BarChart3 size={18}/></div>
    <div className="cloud-dashboard-chart">{metrics.trend.map(day=><div className="cloud-dashboard-day" key={day.date}><div className="cloud-dashboard-bars"><span title={"Sales "+money(day.sales)} style={{height:(day.sales/metrics.max*100)+"%"}}/><span title={"Purchases "+money(day.purchases)} style={{height:(day.purchases/metrics.max*100)+"%"}}/></div><small>{day.date.slice(5)}</small></div>)}</div>
    <div className="cloud-dashboard-legend"><span><i/> Sales</span><span><i/> Purchases</span></div>
   </section>
   <section className="cloud-dashboard-panel"><div className="cloud-dashboard-panel-head"><div><h3>Financial Summary</h3><p>Month to date</p></div><Activity size={18}/></div>
    {report?<div className="cloud-dashboard-finance"><div><span>Cost of goods sold</span><b>{money(report.profitAndLoss.costOfGoodsSold)}</b></div><div><span>Gross profit</span><b>{money(report.profitAndLoss.grossProfit)}</b></div><div><span>Other income</span><b>{money(report.profitAndLoss.otherIncome)}</b></div><div><span>Expenses</span><b>{money(report.profitAndLoss.expenses)}</b></div><div className="net"><span>Net profit</span><b>{money(report.profitAndLoss.netProfit)}</b></div></div>:<p className="cloud-dashboard-muted">Financial summary is not available for this role.</p>}
    <div className="cloud-dashboard-stock-value"><Package size={16}/><span>Current stock value</span><b>{money(metrics.stockValue)}</b></div>
   </section>
  </div>
  <div className="cloud-dashboard-grid">
   <section className="cloud-dashboard-panel"><div className="cloud-dashboard-panel-head"><div><h3><AlertTriangle size={15}/> Low Stock Alerts</h3><p>{metrics.lowStock.length} products at or below minimum level</p></div><button className="cw-ghost cw-compact" onClick={()=>onNavigate("stock")}>View stock <ArrowRight size={13}/></button></div>
    <div className="cloud-dashboard-list">{metrics.lowStock.map(item=><div key={item.id}><b>{item.name}</b><span>{item.quantity.toLocaleString("en-IN")} {item.baseUnit} / Min {number(item.minStockAlert).toLocaleString("en-IN")}</span></div>)}{!metrics.lowStock.length&&<p className="cloud-dashboard-muted">No low-stock products based on configured minimum levels.</p>}</div>
   </section>
   <section className="cloud-dashboard-panel"><div className="cloud-dashboard-panel-head"><div><h3><ClipboardList size={15}/> Recent Bills</h3><p>Latest posted sales and purchase invoices</p></div><button className="cw-ghost cw-compact" onClick={()=>onNavigate("invoices")}>View all <ArrowRight size={13}/></button></div>
    <div className="cloud-dashboard-list">{metrics.recent.map(inv=><div key={inv.id}><b>{inv.invoice_number} · {inv.party_name_snapshot||"Walk-in"}</b><span>{inv.document_date} · {inv.document_type==="sale"?"Sale":"Purchase"} · {money(inv.total_amount)}</span></div>)}{!metrics.recent.length&&<p className="cloud-dashboard-muted">No posted invoices found.</p>}</div>
   </section>
  </div>
  <section className="cloud-dashboard-panel"><div className="cloud-dashboard-panel-head"><div><h3>Quick Access</h3><p>Open a workspace</p></div></div><div className="cloud-dashboard-shortcuts"><button onClick={()=>onNavigate("invoices")}><ShoppingCart size={17}/> Sales & Purchases <ArrowRight size={14}/></button><button onClick={()=>onNavigate("products")}><Package size={17}/> Product Master <ArrowRight size={14}/></button><button onClick={()=>onNavigate("parties")}><Wallet size={17}/> Party Master <ArrowRight size={14}/></button><button onClick={()=>onNavigate("reports")}><BarChart3 size={17}/> Business Reports <ArrowRight size={14}/></button></div></section>
 </div>;
}
