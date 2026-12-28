import React,{useEffect,useState} from "react";
import {AlertCircle,CheckCircle2,Plus,RefreshCw,Trash2} from "lucide-react";
import {getJson,postJson,cloudCsrfHeaders} from "./cloudApi";
import { InvoiceUploadModal, type ParsedInvoiceData } from "../components/InvoiceUploadModal";
type Item={id:string;name:string;baseUnit:string;purchasePrice:string;salePrice:string;gstRate:string;trackStock:boolean;hsn?:string};
type Party={id:string;name:string;partyType:string;gstin?:string};
type Godown={id:string;name:string;is_default:boolean};
type Invoice={id:string;invoice_number:string;document_type:string;document_date:string;party_name_snapshot:string;total_amount:string;paid_amount:string;remaining_amount:string;status:string;points_earned?:string|null;points_redeemed?:string|null;points_discount?:string|null;applied_offer_name?:string|null;applied_offer_type?:string|null;applied_offer_discount?:string|null};
type Line={itemId:string;quantity:string;unitPrice:string;discountAmount:string;gstRate:string};
type PaymentHistoryItem={id:string;allocation_id:string;payment_date:string;direction:string;amount:string;payment_mode:string;reference_number:string|null;notes:string|null;created_at:string;allocated_amount:string;reversed_allocated_amount:string;net_allocated_amount:string;reversals:Array<{id:string;reversal_date:string;amount:string;reason:string}>};

type Props={tenantId:string;shopId:string;businessType?:string;canSale:boolean;canPurchase:boolean;canReceive:boolean;canPay:boolean;canReverse:boolean;canManage:boolean;initialDocumentType?:"sale"|"purchase"};
const newLine=():Line=>({itemId:"",quantity:"1",unitPrice:"0",discountAmount:"0",gstRate:"0"});
const today=()=>new Date().toLocaleDateString("en-CA");
export default function CloudInvoices({tenantId,shopId,businessType,canSale,canPurchase,canReceive,canPay,canReverse,canManage,initialDocumentType}:Props){
 const [documentType,setDocumentType]=useState<"sale"|"purchase">(initialDocumentType??(canSale?"sale":"purchase")),[items,setItems]=useState<Item[]>([]),[parties,setParties]=useState<Party[]>([]),[godowns,setGodowns]=useState<Godown[]>([]),[invoices,setInvoices]=useState<Invoice[]>([]);
 const [invoiceNumber,setInvoiceNumber]=useState("SALE-"+Date.now().toString().slice(-7)),[invoiceDate,setInvoiceDate]=useState(today()),[partyId,setPartyId]=useState(""),[godownId,setGodownId]=useState(""),[billingMode,setBillingMode]=useState("gst"),[notes,setNotes]=useState("");
 const [lines,setLines]=useState<Line[]>([newLine()]),[paymentAmount,setPaymentAmount]=useState(""),[paymentMode,setPaymentMode]=useState("cash"),[pointsToRedeem,setPointsToRedeem]=useState("0");
 const [payingInvoice,setPayingInvoice]=useState<Invoice|null>(null),[settlementAmount,setSettlementAmount]=useState(""),[settlementMode,setSettlementMode]=useState("cash"),[settlementDate,setSettlementDate]=useState(today()),[settlementReference,setSettlementReference]=useState("");
 const [paymentHistoryInvoice,setPaymentHistoryInvoice]=useState<Invoice|null>(null),[paymentHistory,setPaymentHistory]=useState<PaymentHistoryItem[]>([]);
 const [reversingPayment,setReversingPayment]=useState<PaymentHistoryItem|null>(null),[reversalAmount,setReversalAmount]=useState(""),[reversalDate,setReversalDate]=useState(today()),[reversalReason,setReversalReason]=useState("");

 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const [scanAvailable,setScanAvailable]=useState(false),[scanOpen,setScanOpen]=useState(false);
 const base="/api/v2/tenants/"+tenantId+"/shops/"+shopId;
 const refresh=async()=>{setBusy(true);setError("");try{const [i,p,g,v]=await Promise.all([getJson<{items:Item[]}>(base+"/items"),getJson<{items:Party[]}>(base+"/parties?type="+(documentType==="sale"?"customer":"supplier")),getJson<{items:Godown[]}>(base+"/godowns"),getJson<{items:Invoice[]}>(base+"/invoices?documentType="+documentType)]);setItems(i.items||[]);setParties(p.items||[]);setGodowns(g.items||[]);setInvoices(v.items||[]);if(!godownId&&g.items[0])setGodownId(g.items[0].id);if(!partyId&&p.items[0])setPartyId(p.items[0].id);}catch(e){setError(e instanceof Error?e.message:"Unable to load invoice workspace.");}finally{setBusy(false);}};
 useEffect(()=>{setPartyId("");setInvoices([]);void refresh();},[tenantId,shopId,documentType]);
 useEffect(()=>{let active=true;setScanAvailable(false);if(!tenantId||!shopId)return()=>{active=false;};getJson<{available:boolean}>(base+"/invoices/scan-status?documentType="+documentType).then(r=>{if(active)setScanAvailable(r.available===true);}).catch(()=>{if(active)setScanAvailable(false);});return()=>{active=false;};},[tenantId,shopId,documentType]);
 const changeLine=(index:number,patch:Partial<Line>)=>setLines(old=>old.map((line,i)=>i===index?{...line,...patch}:line));
 const chooseItem=(index:number,id:string)=>{const item=items.find(x=>x.id===id);changeLine(index,{itemId:id,unitPrice:item?(documentType==="sale"?item.salePrice:item.purchasePrice):"0",gstRate:item?.gstRate??"0"});};
 const submit=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError("");setSuccess("");try{const payload={documentType,invoiceNumber,invoiceDate,partyId,godownId,billingMode,notes,pointsToRedeem:documentType==="sale"?pointsToRedeem:"0",lines:lines.map(line=>({...line,gstRate:billingMode==="non_gst"?"0":line.gstRate})),payments:paymentAmount&&Number(paymentAmount)>0?[{amount:paymentAmount,paymentMode,referenceNumber:"",notes:""}]:[]};const result=await postJson<{invoice:{invoiceNumber:string;totalAmount:string;remainingAmount:string;pointsEarned?:string;pointsRedeemed?:string;pointsDiscount?:string}}>(base+"/invoices",payload);setSuccess("Invoice "+result.invoice.invoiceNumber+" posted successfully. Total ₹"+result.invoice.totalAmount+" · Balance ₹"+result.invoice.remainingAmount+(Number(result.invoice.pointsEarned??0)>0?" · Loyalty earned "+result.invoice.pointsEarned+" points":"")+(Number(result.invoice.pointsRedeemed??0)>0?" · Redeemed "+result.invoice.pointsRedeemed+" points (₹"+result.invoice.pointsDiscount+")":""));setInvoiceNumber((documentType==="sale"?"SALE-":"PUR-")+Date.now().toString().slice(-7));setLines([newLine()]);setPaymentAmount("");setPointsToRedeem("0");setNotes("");await refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to post invoice.");}finally{setBusy(false);}};

 const applyScannedInvoice=async(data:ParsedInvoiceData)=>{
  setBusy(true);setError("");setSuccess("");
  const clean=(value:string)=>value.trim().toLowerCase();
  const partyType=documentType==="sale"?"customer":"supplier";
  const nextItems=[...items];
  try{
   const scannedPartyName=clean(data.supplierName||"");
   const scannedGstin=(data.supplierGstin||"").trim().toUpperCase();
   let matchedParty=parties.find(p=>{
    if(p.partyType!==partyType&&p.partyType!=="both")return false;
    const partyName=clean(p.name),gstin=(p.gstin||"").trim().toUpperCase();
    return Boolean((scannedGstin&&gstin===scannedGstin)||(scannedPartyName&&partyName&&(partyName.includes(scannedPartyName)||scannedPartyName.includes(partyName))));
   });
   let nextParties=[...parties];
   if(!matchedParty&&canManage&&(data.supplierName?.trim()||scannedGstin)){
    const created=await postJson<{party:Party}>(base+"/parties",{
     name:data.supplierName?.trim()||data.supplierGstin?.trim()||"Scanned "+partyType,
     partyType, gstin:data.supplierGstin||"", address:data.supplierAddress||"",
     state:data.supplierState||"", phone:data.supplierPhone||"", email:data.supplierEmail||""
    });
    matchedParty=created.party;
    nextParties=[...nextParties,created.party];
    setParties(nextParties);
   }
   const nextLines:Line[]=[];
   for(const extracted of data.items||[]){
    const name=clean(extracted.name||"");
    let match=nextItems.find(item=>{
     const itemName=clean(item.name);
     return Boolean(itemName&&(itemName===name||itemName.includes(name)||name.includes(itemName)||(extracted.hsn&&item.hsn===extracted.hsn)));
    });
    if(!match&&canManage&&extracted.name?.trim()){
     const rate=Number(extracted.rate)||0;
     const trackStock=extracted.trackStock!==false;
     const created=await postJson<{item:Item}>(base+"/items",{
      name:extracted.name.trim(),hsn:extracted.hsn||"",baseUnit:extracted.unit||"Nos",
      purchasePrice:String(rate),
      salePrice:String(businessType==="restaurant"&&documentType==="purchase"&&!trackStock?0:Math.round(rate*1.15*100)/100),
      gstRate:String(extracted.gstRate??0),minStockAlert:"5",trackStock
     });
     match=created.item;
     nextItems.push(created.item);
    }
    nextLines.push({
     itemId:match?.id??"",quantity:String(extracted.quantity||1),
     unitPrice:String(extracted.rate||0),discountAmount:String(extracted.discount||0),
     gstRate:String(extracted.gstRate??match?.gstRate??"0")
    });
   }
   setItems(nextItems);
   setPartyId(matchedParty?.id??"");
   if(data.invoiceNumber)setInvoiceNumber(data.invoiceNumber);
   if(data.invoiceDate)setInvoiceDate(data.invoiceDate);
   if(nextLines.length)setLines(nextLines);
   setBillingMode("gst");
   const scanNote="Scanned from "+(data.supplierName||"Supplier")+" Bill #"+(data.invoiceNumber||"");
   setNotes(previous=>previous?previous+" | "+scanNote:scanNote);
   setSuccess("Smart Scan details loaded into the draft. "+(matchedParty?"Party matched/registered. ":"Party selection is required. ")+(nextLines.every(line=>line.itemId)?"Products matched/registered. ":"Some products need manual matching. ")+"Verify every field before posting.");
  }catch(e){
   setItems(nextItems);
   setError(e instanceof Error?e.message:"Unable to register scanned party or products. Review the draft and retry.");
  }finally{setBusy(false);}
 };
 const switchType=(value:"sale"|"purchase")=>{setDocumentType(value);setInvoiceNumber((value==="sale"?"SALE-":"PUR-")+Date.now().toString().slice(-7));setLines([newLine()]);setPaymentAmount("");};
 const loadPaymentHistory=async(invoice:Invoice)=>{setBusy(true);setError("");setPaymentHistoryInvoice(null);setPaymentHistory([]);setReversingPayment(null);setReversingPayment(null);try{const result=await getJson<{items:PaymentHistoryItem[]}>(base+"/invoices/"+invoice.id+"/payments");setPaymentHistory(result.items||[]);setPaymentHistoryInvoice(invoice);}catch(e){setError(e instanceof Error?e.message:"Unable to load payment history.");}finally{setBusy(false);}};
 const submitReversal=async(e:React.FormEvent)=>{e.preventDefault();if(!reversingPayment)return;setBusy(true);setError("");setSuccess("");try{const result=await postJson<{reversal:{remainingPaymentAmount:string;unappliedAmount:string}}>(base+"/payments/"+reversingPayment.id+"/reversals",{reversalDate,amount:reversalAmount,reason:reversalReason});setSuccess("Payment reversal posted. Remaining payment balance ₹"+result.reversal.remainingPaymentAmount+". Unapplied reversal ₹"+result.reversal.unappliedAmount+".");setReversingPayment(null);setReversalAmount("");setReversalReason("");await refresh();if(paymentHistoryInvoice)await loadPaymentHistory(paymentHistoryInvoice);}catch(e){setError(e instanceof Error?e.message:"Unable to reverse payment.");}finally{setBusy(false);}};
 const submitSettlement=async(e:React.FormEvent)=>{e.preventDefault();if(!payingInvoice)return;setBusy(true);setError("");setSuccess("");try{const result=await postJson<{payment:{remainingAmount:string;status:string}}>(base+"/invoices/"+payingInvoice.id+"/payments",{paymentDate:settlementDate,amount:settlementAmount,paymentMode:settlementMode,referenceNumber:settlementReference,notes:""});setSuccess("Payment posted successfully. Outstanding balance ₹"+result.payment.remainingAmount+".");setPayingInvoice(null);setSettlementAmount("");setSettlementReference("");await refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to post payment.");}finally{setBusy(false);}};
 return <div className="co-wrap co-invoices"><InvoiceUploadModal isOpen={scanOpen} onClose={()=>setScanOpen(false)} onInvoiceParsed={applyScannedInvoice} onQuotaExceeded={()=>setScanAvailable(false)} existingParties={parties.map(p=>({...p,type:p.partyType,gstin:p.gstin||""})) as any} existingItems={items as any} businessType={businessType} txType={documentType} cloudMode parseEndpoint={base+"/invoices/scan?documentType="+documentType} requestHeaders={cloudCsrfHeaders} maxFileSizeMB={2.6}/><div className="co-heading"><div><h2>{documentType==="sale"?"Sales Invoices":"Purchase Invoices"}</h2><p>{documentType==="sale"?"Create and manage customer sales, receipts, GST and stock-out movements.":"Create and manage supplier purchases, payments, GST and stock-in movements."}</p></div><div className="cw-actions">{scanAvailable&&<button type="button" className="cw-primary cw-compact" onClick={()=>setScanOpen(true)}>Smart Scan</button>}<button className="cw-ghost" onClick={refresh} disabled={busy}><RefreshCw size={14}/> Refresh</button></div></div>
 {error&&<div className="cw-error"><AlertCircle size={15}/>{error}</div>}{success&&<div className="cw-success"><CheckCircle2 size={15}/>{success}</div>}
 {(documentType==="sale"?canSale:canPurchase)?<form className="co-form" onSubmit={submit}><div className="co-grid">
 {!initialDocumentType&&<label className="co-field">Document type<select value={documentType} onChange={e=>switchType(e.target.value as "sale"|"purchase")}>{canSale&&<option value="sale">Sales invoice</option>}{canPurchase&&<option value="purchase">Purchase invoice</option>}</select></label>}
 <label className="co-field">Invoice number<input required maxLength={80} value={invoiceNumber} onChange={e=>setInvoiceNumber(e.target.value)}/></label>
 <label className="co-field">Invoice date<input required type="date" value={invoiceDate} onChange={e=>setInvoiceDate(e.target.value)}/></label>
 <label className="co-field">Party<select required value={partyId} onChange={e=>setPartyId(e.target.value)}><option value="">Select party</option>{parties.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
 <label className="co-field">Stock location<select required value={godownId} onChange={e=>setGodownId(e.target.value)}><option value="">Select location</option>{godowns.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
 <label className="co-field">Billing mode<select value={billingMode} onChange={e=>setBillingMode(e.target.value)}><option value="gst">GST</option><option value="non_gst">Non-GST</option></select></label>
 </div><div className="co-subhead"><div><h3>Invoice lines</h3><p>Stock is checked for sales and increased for purchases.</p></div><button type="button" className="cw-ghost" onClick={()=>setLines(old=>[...old,newLine()])}><Plus size={14}/> Add line</button></div>
 {lines.map((line,index)=><div className="co-line" key={index}><label className="co-field">Product<select required value={line.itemId} onChange={e=>chooseItem(index,e.target.value)}><option value="">Select product</option>{items.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label className="co-field">Quantity<input required type="number" min="0.001" step="0.001" value={line.quantity} onChange={e=>changeLine(index,{quantity:e.target.value})}/></label><label className="co-field">Unit price<input required type="number" min="0" step="0.01" value={line.unitPrice} onChange={e=>changeLine(index,{unitPrice:e.target.value})}/></label><label className="co-field">Discount<input type="number" min="0" step="0.01" value={line.discountAmount} onChange={e=>changeLine(index,{discountAmount:e.target.value})}/></label><label className="co-field">GST %<input type="number" min="0" max="100" step="0.001" value={line.gstRate} onChange={e=>changeLine(index,{gstRate:e.target.value})} disabled={billingMode==="non_gst"}/></label><button type="button" className="co-remove" disabled={lines.length===1} onClick={()=>setLines(old=>old.filter((_,i)=>i!==index))}><Trash2 size={14}/></button></div>)}
 <div className="co-grid">{documentType==="sale"&&<label className="co-field">Loyalty points to redeem<input type="number" min="0" step="0.001" value={pointsToRedeem} onChange={e=>setPointsToRedeem(e.target.value)} placeholder="0"/></label>}<label className="co-field">Payment received / paid (optional)<input type="number" min="0" step="0.01" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} placeholder="Leave blank for credit"/></label><label className="co-field">Payment mode<select value={paymentMode} onChange={e=>setPaymentMode(e.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank transfer</option><option value="card">Card</option><option value="cheque">Cheque</option><option value="other">Other</option></select></label><label className="co-field co-wide">Notes<input maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/></label></div>
 <div className="co-submit"><span>Posting is atomic: invoice, payment, party ledger and stock movements commit together. Tracked stock cannot be overdrawn.</span><button className="cw-primary" disabled={busy||!partyId||!godownId||!items.length||(documentType==="sale"?!canSale:!canPurchase)}>{busy?"Posting…":"Post invoice"}</button></div></form>:<p className="co-empty">You do not have permission to create this document type.</p>}
 <div className="co-subhead"><div><h3>Recent {documentType==="sale"?"sales":"purchase"} invoices</h3><p>Latest posted invoices for this location.</p></div><span>{invoices.length} documents</span></div>{payingInvoice&&<form className="co-form" onSubmit={submitSettlement}><div className="co-subhead"><div><h3>{documentType==="sale"?"Receive payment":"Pay supplier"}</h3><p>{payingInvoice.invoice_number} · Outstanding ₹{payingInvoice.remaining_amount}</p></div><button type="button" className="cw-ghost" onClick={()=>setPayingInvoice(null)}>Cancel</button></div><div className="co-grid"><label className="co-field">Payment date<input required type="date" value={settlementDate} onChange={e=>setSettlementDate(e.target.value)}/></label><label className="co-field">Amount<input required type="number" min="0.01" max={payingInvoice.remaining_amount} step="0.01" value={settlementAmount} onChange={e=>setSettlementAmount(e.target.value)}/></label><label className="co-field">Payment mode<select value={settlementMode} onChange={e=>setSettlementMode(e.target.value)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank">Bank transfer</option><option value="card">Card</option><option value="cheque">Cheque</option><option value="other">Other</option></select></label><label className="co-field">Reference<input maxLength={120} value={settlementReference} onChange={e=>setSettlementReference(e.target.value)}/></label></div><div className="co-submit"><span>Payment is allocated to this invoice and posted to the party ledger.</span><button className="cw-primary" disabled={busy}>{busy?"Posting…":"Post payment"}</button></div></form>}{paymentHistoryInvoice&&<div className="co-form"><div className="co-subhead"><div><h3>Payment history · {paymentHistoryInvoice.invoice_number}</h3><p>Read-only allocation history. Original payment records are preserved.</p></div><button type="button" className="cw-ghost" onClick={()=>setPaymentHistoryInvoice(null)}>Close</button></div>{reversingPayment&&<form className="co-form" onSubmit={submitReversal}><div className="co-subhead"><div><h3>Reverse payment</h3><p>This reversal is applied to the original payment and its linked invoice allocations.</p></div><button type="button" className="cw-ghost" onClick={()=>setReversingPayment(null)}>Cancel</button></div><div className="co-grid"><label className="co-field">Reversal date<input required type="date" value={reversalDate} onChange={e=>setReversalDate(e.target.value)}/></label><label className="co-field">Amount<input required type="number" min="0.01" max={reversingPayment.amount} step="0.01" value={reversalAmount} onChange={e=>setReversalAmount(e.target.value)}/></label><label className="co-field co-wide">Reason<input required minLength={3} maxLength={500} value={reversalReason} onChange={e=>setReversalReason(e.target.value)} placeholder="Reason for refund / payment reversal"/></label></div><div className="co-submit"><span>Original payment history is retained; affected invoice balances and party ledger are adjusted atomically.</span><button className="cw-primary" disabled={busy}>{busy?"Processing…":"Confirm reversal"}</button></div></form>}<div className="co-table"><table><thead><tr><th>Date</th><th>Direction</th><th>Payment</th><th>Allocated</th><th>Reversed</th><th>Net allocated</th><th>Mode</th><th>Reference</th><th>Notes / reversal history</th><th>Action</th></tr></thead><tbody>{paymentHistory.map(payment=><tr key={payment.allocation_id}><td>{payment.payment_date}</td><td>{payment.direction}</td><td>₹{payment.amount}</td><td>₹{payment.allocated_amount}</td><td>₹{payment.reversed_allocated_amount}</td><td>₹{payment.net_allocated_amount}</td><td>{payment.payment_mode}</td><td>{payment.reference_number||"—"}</td><td>{payment.notes||"—"}{payment.reversals.map(reversal=><div key={reversal.id}>Reversed {reversal.reversal_date}: ₹{reversal.amount} · {reversal.reason}</div>)}</td><td>{canReverse?<button type="button" className="cw-ghost cw-compact" disabled={busy} onClick={()=>{setReversingPayment(payment);setReversalAmount("");setReversalDate(today());setReversalReason("");}}>Reverse</button>:"—"}</td></tr>)}{!paymentHistory.length&&<tr><td colSpan={10} className="co-empty">No payment allocations found.</td></tr>}</tbody></table></div></div>}<div className="co-table"><table><thead><tr><th>Invoice</th><th>Date</th><th>Party</th><th>Total</th><th>Paid</th><th>Balance</th><th>Offer</th><th>Points earned</th><th>Points redeemed</th><th>Status</th><th>Action</th></tr></thead><tbody>{invoices.map(x=><tr key={x.id}><td>{x.invoice_number}</td><td>{x.document_date}</td><td>{x.party_name_snapshot}</td><td>₹{x.total_amount}</td><td>₹{x.paid_amount}</td><td>₹{x.remaining_amount}</td><td>{x.applied_offer_name?x.applied_offer_name+" · ₹"+(x.applied_offer_discount??"0.00"):"—"}</td><td>{Number(x.points_earned??0).toFixed(3)}</td><td>{Number(x.points_redeemed??0).toFixed(3)}{Number(x.points_discount??0)>0?" · ₹"+x.points_discount:""}</td><td>{x.status}</td><td>{((documentType==="sale"&&canReceive)||(documentType==="purchase"&&canPay))&&<button className="cw-ghost cw-compact" onClick={()=>void loadPaymentHistory(x)}>Payments</button>}{Number(x.remaining_amount)>0&&((documentType==="sale"&&canReceive)||(documentType==="purchase"&&canPay))?<button className="cw-ghost cw-compact" onClick={()=>{setPayingInvoice(x);setSettlementAmount(x.remaining_amount);setSettlementDate(today());}}> {documentType==="sale"?"Receive":"Pay"} </button>:Number(x.remaining_amount)>0?"—":"Settled"}</td></tr>)}{!invoices.length&&<tr><td colSpan={11} className="co-empty">No invoices found.</td></tr>}</tbody></table></div>
 </div>;
}
