import React,{useEffect,useState} from "react";
import {AlertCircle,RefreshCw} from "lucide-react";
import {getJson} from "./cloudApi";
type Props={tenantId:string;shopId:string};
type Report={from:string;to:string;invoiceTotals:Array<any>;taxSummary:Array<any>;paymentSummary:Array<any>;outstanding:Array<any>;stockValuation:Array<any>;profitAndLoss:{salesRevenue:string;purchaseAmount:string;costOfGoodsSold:string;grossProfit:string}};
const today=()=>new Date().toLocaleDateString("en-CA");
const money=(v:string|number)=>"₹"+Number(v||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
function Table({headers,rows,empty}:{headers:string[];rows:any[][];empty:string}){return <div className="co-table"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}{!rows.length&&<tr><td colSpan={headers.length} className="co-empty">{empty}</td></tr>}</tbody></table></div>}
export default function CloudReports({tenantId,shopId}:Props){
 const [from,setFrom]=useState(today()),[to,setTo]=useState(today()),[report,setReport]=useState<Report|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const base="/api/v2/tenants/"+tenantId+"/shops/"+shopId;
 const load=async()=>{setBusy(true);setError("");try{setReport(await getJson<Report>(base+"/reports/summary?from="+from+"&to="+to));}catch(e){setError(e instanceof Error?e.message:"Unable to load business reports.");}finally{setBusy(false);}};
 useEffect(()=>{void load();},[tenantId,shopId]);
 return <div className="co-wrap"><div className="co-heading"><div><h2>Business Reports</h2><p>Invoice totals, GST components, payment collection, party outstanding and stock valuation.</p></div><button className="cw-ghost" onClick={load} disabled={busy}><RefreshCw size={14}/> Refresh</button></div>{error&&<div className="cw-error"><AlertCircle size={15}/>{error}</div>}
 <div className="co-toolbar"><label className="co-field">From date<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="co-field">To date<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label><button className="cw-primary" onClick={load} disabled={busy}>{busy?"Loading…":"Run report"}</button></div>
 {report&&<><div className="co-grid co-report-cards"><div className="co-card"><span>Sales revenue</span><strong>{money(report.profitAndLoss.salesRevenue)}</strong></div><div className="co-card"><span>Purchase amount</span><strong>{money(report.profitAndLoss.purchaseAmount)}</strong></div><div className="co-card"><span>Cost of goods sold</span><strong>{money(report.profitAndLoss.costOfGoodsSold)}</strong></div><div className="co-card"><span>Gross profit</span><strong>{money(report.profitAndLoss.grossProfit)}</strong></div></div>
 <div className="co-subhead"><div><h3>Invoice summary</h3><p>{report.from} to {report.to}</p></div></div><Table headers={["Document","Count","Subtotal","Discount","Tax","Total","Paid","Balance"]} rows={report.invoiceTotals.map(x=>[x.document_type,x.document_count,money(x.subtotal),money(x.discount_total),money(x.tax_total),money(x.total_amount),money(x.paid_amount),money(x.remaining_amount)])} empty="No invoices in this date range."/>
 <div className="co-subhead"><div><h3>GST summary</h3></div></div><Table headers={["Document","CGST","SGST","IGST","Total tax"]} rows={report.taxSummary.map(x=>[x.document_type,money(x.cgst),money(x.sgst),money(x.igst),money(x.total_tax)])} empty="No GST lines in this date range."/>
 <div className="co-subhead"><div><h3>Payment summary</h3></div></div><Table headers={["Direction","Mode","Count","Amount"]} rows={report.paymentSummary.map(x=>[x.direction,x.payment_mode,x.payment_count,money(x.amount)])} empty="No payments in this date range."/>
 <div className="co-subhead"><div><h3>Party outstanding</h3><p>Positive balances are receivable; negative balances are payable.</p></div></div><Table headers={["Party","Balance"]} rows={report.outstanding.map(x=>[x.name,money(x.balance)])} empty="No outstanding party balances."/>
 <div className="co-subhead"><div><h3>Current stock valuation</h3><p>Values use the current product purchase price.</p></div></div><Table headers={["Product","Quantity","Unit","Unit cost","Stock value"]} rows={report.stockValuation.map(x=>[x.name,Number(x.quantity).toLocaleString("en-IN"),x.base_unit,money(x.unit_cost),money(x.stock_value)])} empty="No tracked stock balances."/>
 </>}
 </div>;
}
