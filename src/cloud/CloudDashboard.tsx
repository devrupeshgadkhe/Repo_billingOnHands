import React,{useEffect,useMemo,useState} from "react";
import {ArrowDownLeft,ArrowRight,ArrowUpRight,AlertOctagon,Coins,Package,RefreshCw,TrendingDown,TrendingUp,CalendarDays} from "lucide-react";
import {Area,AreaChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from "recharts";
import {APP_VERSION,APP_BUILD_DATE} from "../version";
import {getJson} from "./cloudApi";

type Props={tenantId:string;shopId:string;shopName:string;onNavigate:(tab:any)=>void};
type Item={id:string;name:string;baseUnit:string;purchasePrice:string;minStockAlert:string;trackStock:boolean;hsn?:string};
type StockRow={item_id:string;name:string;godown_id:string;godown_name:string;quantity:string};
type Invoice={id:string;invoice_number:string;document_type:string;document_date:string;party_name_snapshot:string;total_amount:string;paid_amount:string;remaining_amount:string;status:string;payment_type?:string};
type Transaction={id:string;transaction_date:string;transaction_type:string;category:string;amount:string;payment_mode:string};
type Report={from:string;to:string;outstanding:Array<{party_id:string;name:string;balance:string}>;stockValuation:Array<{item_id:string;name:string;quantity:string;unit_cost:string;stock_value:string}>;profitAndLoss:{salesRevenue:string;purchaseAmount:string;costOfGoodsSold:string;grossProfit:string;otherIncome:string;expenses:string;netProfit:string}};
const iso=(date:Date)=>{const y=date.getFullYear(),m=String(date.getMonth()+1).padStart(2,"0"),d=String(date.getDate()).padStart(2,"0");return y+"-"+m+"-"+d;};
const money=(value:unknown)=>"₹"+Number(value||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const number=(value:unknown)=>Number(value||0);
const financialYear=()=>{const now=new Date(),year=now.getMonth()>=3?now.getFullYear():now.getFullYear()-1;return "F.Y. "+year+"-"+String((year+1)%100).padStart(2,"0");};
export default function CloudDashboard({tenantId,shopId,shopName,onNavigate}:Props){
 const [report,setReport]=useState<Report|null>(null),[items,setItems]=useState<Item[]>([]),[stock,setStock]=useState<StockRow[]>([]),[invoices,setInvoices]=useState<Invoice[]>([]),[transactions,setTransactions]=useState<Transaction[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const base="/api/v2/tenants/"+encodeURIComponent(tenantId)+"/shops/"+encodeURIComponent(shopId);
 const refresh=async()=>{
  setBusy(true);setError("");
  const now=new Date(),today=iso(now),from=new Date(now.getFullYear(),now.getMonth(),1),fyStart=new Date(now.getMonth()>=3?now.getFullYear():now.getFullYear()-1,3,1);
  const results=await Promise.allSettled([
   getJson<Report>(base+"/reports/summary?from="+iso(from)+"&to="+today),
   getJson<{items:Item[]}>(base+"/items?page=1&pageSize=100"),
   getJson<{items:StockRow[]}>(base+"/stock"),
   getJson<{items:Invoice[]}>(base+"/invoices"),
   getJson<{items:Transaction[]}>(base+"/transactions?from="+iso(fyStart)+"&to="+today)
  ]);
  if(results[0].status==="fulfilled")setReport(results[0].value);else setReport(null);
  if(results[1].status==="fulfilled")setItems(results[1].value.items||[]);else setItems([]);
  if(results[2].status==="fulfilled")setStock(results[2].value.items||[]);else setStock([]);
  if(results[3].status==="fulfilled")setInvoices(results[3].value.items||[]);else setInvoices([]);
  if(results[4].status==="fulfilled")setTransactions(results[4].value.items||[]);else setTransactions([]);
  const failed=results.filter(x=>x.status==="rejected").length;
  if(failed)setError(failed===5?"Dashboard data could not be loaded. Check your access and connection.":"Some dashboard sections are unavailable for your current role; available figures are shown.");
  setBusy(false);
 };
 useEffect(()=>{void refresh();},[tenantId,shopId]);
 const metrics=useMemo(()=>{
  const balances=report?.outstanding||[];
  const receivables=balances.reduce((sum,p)=>sum+Math.max(0,number(p.balance)),0);
  const payables=balances.reduce((sum,p)=>sum+Math.max(0,-number(p.balance)),0);
  const stockByItem=new Map<string,number>();
  stock.forEach(row=>stockByItem.set(row.item_id,(stockByItem.get(row.item_id)||0)+number(row.quantity)));
  const lowStock=items.filter(item=>item.trackStock&&number(item.minStockAlert)>0&&(stockByItem.get(item.id)||0)<=number(item.minStockAlert)).map(item=>({...item,quantity:stockByItem.get(item.id)||0})).slice(0,5);
  let cashAndBank=0;
  invoices.forEach(inv=>{const paid=number(inv.paid_amount);if(inv.document_type==="sale")cashAndBank+=paid;else if(inv.document_type==="purchase")cashAndBank-=paid;});
  transactions.forEach(tx=>{const amount=number(tx.amount);if(tx.transaction_type==="income")cashAndBank+=amount;else if(tx.transaction_type==="expense")cashAndBank-=amount;});
  const chartData=Array.from({length:10},(_,i)=>{const d=new Date();d.setDate(d.getDate()-(9-i));return{date:iso(d),Sales:0,Purchases:0};});
  const byDate=new Map(chartData.map(row=>[row.date,row]));
  invoices.forEach(inv=>{const row=byDate.get(String(inv.document_date).slice(0,10));if(!row)return;if(inv.document_type==="sale")row.Sales+=number(inv.total_amount);else if(inv.document_type==="purchase")row.Purchases+=number(inv.total_amount);});
  const sales=number(report?.profitAndLoss?.salesRevenue),purchases=number(report?.profitAndLoss?.purchaseAmount);
  return{receivables,payables,cashAndBank,stockValue:(report?.stockValuation||[]).reduce((sum,row)=>sum+number(row.stock_value),0),lowStock,chartData,sales,purchases,profit:sales-purchases,recent:invoices.slice(0,5)};
 },[report,items,stock,invoices,transactions]);
 const profit=metrics.profit>=0;
 return <div className="co-wrap cloud-dashboard" id="v-dashboard-container">
  <div className="co-heading cloud-dashboard-heading"><div><div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}><h2>Dashboard</h2><h3 style={{margin:0,fontSize:14,fontWeight:700,color:"#475569"}}>{shopName}</h3><span style={{fontSize:10,fontWeight:700,color:"#047857",background:"#ecfdf5",border:"1px solid #a7f3d0",borderRadius:999,padding:"4px 9px"}}>v{APP_VERSION} · Active ERP</span></div><p>Overview of your sales, purchases, stock, and balances</p></div><div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}><span style={{display:"inline-flex",alignItems:"center",gap:6,padding:"8px 10px",borderRadius:8,background:"#f1f5f9",fontSize:11,fontWeight:700,color:"#475569"}}><CalendarDays size={14}/>{financialYear()}</span><button className="cw-ghost" onClick={()=>void refresh()} disabled={busy}><RefreshCw size={14} className={busy?"animate-spin":""}/>{busy?"Refreshing…":"Refresh"}</button></div></div>
  {error&&<div className="cw-error">{error}</div>}
  <div className="cloud-dashboard-kpis" id="kpi-cards">
   <button type="button" id="receivables-card" className="cloud-dashboard-kpi cloud-kpi-receive" onClick={()=>onNavigate("parties")}><span><ArrowUpRight size={18}/> To Receive</span><strong>{money(metrics.receivables)}</strong><small><i/>From Customers</small></button>
   <button type="button" id="payables-card" className="cloud-dashboard-kpi cloud-kpi-pay" onClick={()=>onNavigate("parties")}><span><ArrowDownLeft size={18}/> To Pay</span><strong>{money(metrics.payables)}</strong><small><i/>To Suppliers</small></button>
   <div id="cash-liquidity-card" className="cloud-dashboard-kpi cloud-kpi-cash"><span><Coins size={18}/> Cash &amp; Bank</span><strong>{money(metrics.cashAndBank)}</strong><small><i/>Available Balance</small></div>
   <button type="button" id="stock-asset-card" className="cloud-dashboard-kpi cloud-kpi-stock" onClick={()=>onNavigate("products")}><span><Package size={18}/> Stock Value</span><strong>{money(metrics.stockValue)}</strong><small><i/>{metrics.lowStock.length?metrics.lowStock.length+" items low in stock":"Stock is healthy"}</small></button>
  </div>
  <div className="cloud-dashboard-grid" style={{gridTemplateColumns:"minmax(0,2fr) minmax(280px,1fr)"}}>
   <section className="cloud-dashboard-panel"><div className="cloud-dashboard-panel-head"><div><h3>Sales vs Purchases</h3><p>Comparison of sales and purchases over the recent 10 days</p></div></div>
    <div style={{height:288,width:"100%"}}><ResponsiveContainer width="100%" height="100%"><AreaChart data={metrics.chartData} margin={{top:10,right:12,left:-18,bottom:0}}><defs><linearGradient id="cloudSalesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#10b981" stopOpacity={.2}/><stop offset="95%" stopColor="#10b981" stopOpacity={0}/></linearGradient><linearGradient id="cloudPurchasesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#f43f5e" stopOpacity={.16}/><stop offset="95%" stopColor="#f43f5e" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/><XAxis dataKey="date" tickFormatter={v=>String(v).slice(5)} stroke="#94a3b8" tickLine={false} style={{fontSize:10}}/><YAxis stroke="#94a3b8" tickLine={false} axisLine={false} tickFormatter={v=>Number(v)>=1000?(Number(v)/1000).toFixed(0)+"k":String(v)} style={{fontSize:10}}/><Tooltip formatter={(v:any)=>money(v)} labelFormatter={v=>String(v)}/><Area type="monotone" dataKey="Sales" stroke="#10b981" strokeWidth={2.5} fill="url(#cloudSalesFill)"/><Area type="monotone" dataKey="Purchases" stroke="#f43f5e" strokeWidth={2.5} fill="url(#cloudPurchasesFill)"/></AreaChart></ResponsiveContainer></div>
   </section>
   <section className="cloud-dashboard-panel"><div className="cloud-dashboard-panel-head"><div><h3>Financial Summary</h3><p>Month to date</p></div></div>
    <div className="cloud-dashboard-finance"><div><span>Total Sales</span><b style={{color:"#047857"}}>{money(metrics.sales)}</b></div><div><span>Total Purchases</span><b style={{color:"#e11d48"}}>{money(metrics.purchases)}</b></div><div className="net"><span>Estimated Profit</span><b style={{color:profit?"#047857":"#e11d48"}}>{money(metrics.profit)}</b></div></div>
    <div style={{marginTop:24,padding:14,borderRadius:11,display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,background:profit?"#ecfdf5":"#fff1f2",color:profit?"#065f46":"#9f1239",fontSize:11}}><b>Business Status:</b><strong style={{display:"inline-flex",alignItems:"center",gap:5}}>{profit?<TrendingUp size={14}/>:<TrendingDown size={14}/>} {profit?"In Profit":"In Loss"}</strong></div>
   </section>
  </div>
  <div className="cloud-dashboard-grid">
   <section className="cloud-dashboard-panel" id="low-stock-panel"><div className="cloud-dashboard-panel-head"><div><h3>Low Stock Alert</h3><p>Items that need to be reordered</p></div><button className="cw-ghost cw-compact" onClick={()=>onNavigate("stock")}>View All Items <ArrowRight size={13}/></button></div>
    <div className="cloud-dashboard-list">{metrics.lowStock.map(item=><button type="button" className="cloud-dashboard-list-row cloud-dashboard-low-row" key={item.id} onClick={()=>onNavigate("stock")}><b style={{display:"flex",alignItems:"center",gap:7}}><AlertOctagon size={14} color="#d97706"/>{item.name}</b><span>{item.quantity.toLocaleString("en-IN")} {item.baseUnit} · Alert at ≤{number(item.minStockAlert).toLocaleString("en-IN")}</span></button>)}{!metrics.lowStock.length&&<p className="cloud-dashboard-muted">All items have sufficient stock. No low stock warnings.</p>}</div>
   </section>
   <section className="cloud-dashboard-panel" id="recent-bills-panel"><div className="cloud-dashboard-panel-head"><div><h3>Recent Bills</h3><p>Latest sales invoices and purchase bills</p></div><button className="cw-ghost cw-compact" onClick={()=>onNavigate("invoices")}>View All Bills <ArrowRight size={13}/></button></div>
    <div className="cloud-dashboard-list">{metrics.recent.map(inv=><button type="button" className="cloud-dashboard-list-row cloud-dashboard-bill-row" key={inv.id} onClick={()=>onNavigate("invoices")}><b>{inv.invoice_number} · {(inv.party_name_snapshot||"Cash Customer / General").replace(/\s*\((Customer|Supplier)\)/gi,"")}</b><span>{inv.document_type==="sale"?"SALE INVOICE":"PURCHASE BILL"} · {inv.document_date} · {money(inv.total_amount)}</span></button>)}{!metrics.recent.length&&<div style={{padding:22,textAlign:"center"}}><CalendarDays size={30} color="#cbd5e1"/><p className="cloud-dashboard-muted">No bills or invoices created yet.</p><button className="cw-primary" onClick={()=>onNavigate("invoices")}>Create First Bill</button></div>}</div>
   </section>
  </div>
 </div>;
}
