import React,{useEffect,useMemo,useState} from "react";
import {AlertCircle,CheckCircle2,Plus,RefreshCw,Trash2} from "lucide-react";
import {getJson,postJson,putJson} from "./cloudApi";

type Item={id:string;name:string;hsn:string;baseUnit:string;salePrice:string;gstRate:string};
type Party={id:string;name:string;partyType:string};
type Quotation={id:string;quotation_number:string;quotation_date:string;valid_until:string|null;party_name_snapshot:string;status:string;total_amount:string;updated_at?:string};
type Line={itemId:string;itemName:string;hsn:string;quantity:string;unit:string;unitPrice:string;discountAmount:string;gstRate:string};
type Charge={title:string;amount:string};
type Props={tenantId:string;shopId:string};
const today=()=>new Date().toLocaleDateString("en-CA");
const dateAfterDays=(days:number)=>{const d=new Date();d.setDate(d.getDate()+days);return d.toLocaleDateString("en-CA");};
const emptyLine=():Line=>({itemId:"",itemName:"",hsn:"",quantity:"1",unit:"PCS",unitPrice:"0",discountAmount:"0",gstRate:"0"});
export default function CloudQuotations({tenantId,shopId}:Props){
 const base="/api/v2/tenants/"+tenantId+"/shops/"+shopId;
 const [items,setItems]=useState<Item[]>([]),[parties,setParties]=useState<Party[]>([]),[quotations,setQuotations]=useState<Quotation[]>([]);
 const [quotationNumber,setQuotationNumber]=useState("QTN-"+Date.now().toString().slice(-7)),[quotationDate,setQuotationDate]=useState(today()),[validUntil,setValidUntil]=useState(dateAfterDays(15)),[partyId,setPartyId]=useState(""),[notes,setNotes]=useState(""),[terms,setTerms]=useState("");
 const [lines,setLines]=useState<Line[]>([emptyLine()]),[extraCharges,setExtraCharges]=useState<Charge[]>([]),[chargeTitle,setChargeTitle]=useState(""),[chargeAmount,setChargeAmount]=useState(""),[discountAmount,setDiscountAmount]=useState("0"),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const [editingId,setEditingId]=useState(""),[expectedUpdatedAt,setExpectedUpdatedAt]=useState("");
 const total=useMemo(()=>lines.reduce((sum,line)=>{const gross=Number(line.quantity||0)*Number(line.unitPrice||0),discount=Number(line.discountAmount||0),taxable=Math.max(0,gross-discount);return sum+taxable+taxable*Number(line.gstRate||0)/100;},0)+extraCharges.reduce((sum,charge)=>sum+Number(charge.amount||0),0)-Number(discountAmount||0),[lines,extraCharges,discountAmount]);
 const refresh=async()=>{setBusy(true);setError("");try{const [i,p,q]=await Promise.all([getJson<{items:Item[]}>(base+"/items"),getJson<{items:Party[]}>(base+"/parties?type=customer"),getJson<{items:Quotation[]}>(base+"/quotations")]);setItems(i.items||[]);setParties(p.items||[]);setQuotations(q.items||[]);if(!partyId&&p.items?.[0])setPartyId(p.items[0].id);}catch(e){setError(e instanceof Error?e.message:"Unable to load quotations.");}finally{setBusy(false);}};
 useEffect(()=>{void refresh();},[tenantId,shopId]);
 const changeLine=(index:number,patch:Partial<Line>)=>setLines(old=>old.map((line,i)=>i===index?{...line,...patch}:line));
 const chooseItem=(index:number,id:string)=>{const item=items.find(x=>x.id===id);changeLine(index,item?{itemId:id,itemName:item.name,hsn:item.hsn||"",unit:item.baseUnit||"PCS",unitPrice:item.salePrice||"0",gstRate:item.gstRate||"0"}:{itemId:""});};
 const resetForm=()=>{setEditingId("");setExpectedUpdatedAt("");setQuotationNumber("QTN-"+Date.now().toString().slice(-7));setQuotationDate(today());setValidUntil(dateAfterDays(15));setPartyId(parties[0]?.id||"");setLines([emptyLine()]);setExtraCharges([]);setChargeTitle("");setChargeAmount("");setDiscountAmount("0");setNotes("");setTerms("");};
 const editQuotation=async(id:string)=>{setBusy(true);setError("");setSuccess("");try{const detail=await getJson<{quotation:Record<string,any>;lines:Record<string,any>[];extraCharges:Record<string,any>[]}>(base+"/quotations/"+id);const q=detail.quotation;setEditingId(id);setExpectedUpdatedAt(String(q.updated_at||""));setQuotationNumber(String(q.quotation_number||""));setQuotationDate(String(q.quotation_date).slice(0,10));setValidUntil(q.valid_until?String(q.valid_until).slice(0,10):"");setPartyId(String(q.party_id||""));setNotes(String(q.notes||""));setTerms(String(q.terms||""));setDiscountAmount(String(Math.max(0,Number(q.discount_total||0)-detail.lines.reduce((n,l)=>n+Number(l.discount_amount||0),0))));setLines(detail.lines.map(l=>({itemId:String(l.item_id||""),itemName:String(l.item_name_snapshot||""),hsn:String(l.hsn_snapshot||""),quantity:String(l.quantity||"1"),unit:String(l.unit||"PCS"),unitPrice:String(l.unit_price||"0"),discountAmount:String(l.discount_amount||"0"),gstRate:String(l.gst_rate||"0")})));setExtraCharges(detail.extraCharges.map(c=>({title:String(c.title||""),amount:String(c.amount||"0")})));setSuccess("Editing quotation "+String(q.quotation_number||""));window.scrollTo({top:0,behavior:"smooth"});}catch(e){setError(e instanceof Error?e.message:"Unable to load quotation for editing.");}finally{setBusy(false);}};
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(!partyId){setError("Select a customer before saving the quotation.");return;}if(!lines.some(line=>line.itemId)){setError("Add at least one product from the catalog.");return;}setBusy(true);setError("");setSuccess("");try{const payload={quotationNumber,quotationDate,validUntil:validUntil||null,partyId,notes,terms,lines,extraCharges:extraCharges.map(charge=>({title:charge.title,amount:charge.amount})),discountAmount};if(editingId){if(!expectedUpdatedAt)throw new Error("Quotation version is missing. Reload it before saving.");const result=await putJson<{quotation:{quotationNumber:string;totalAmount:string}}>(base+"/quotations/"+editingId,{...payload,expectedUpdatedAt});setSuccess("Quotation "+result.quotation.quotationNumber+" updated · Total ₹"+result.quotation.totalAmount);}else{const result=await postJson<{quotation:{quotationNumber:string;totalAmount:string}}>(base+"/quotations",payload);setSuccess("Quotation "+result.quotation.quotationNumber+" saved · Total ₹"+result.quotation.totalAmount);}resetForm();await refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to save quotation.");}finally{setBusy(false);}};
 return <div className="cw-content">
  <div className="cw-section"><div><h2>Quotations</h2><p>Create and track estimates before converting them to sales invoices.</p></div><button className="cw-refresh" onClick={()=>void refresh()} disabled={busy}><RefreshCw size={17}/></button></div>
  {error&&<div className="cw-error"><AlertCircle size={16}/>{error}</div>}{success&&<div className="cw-success"><CheckCircle2 size={16}/>{success}</div>}
  <form className="cw-product-form" onSubmit={submit}>
   <label>Quotation number<input required maxLength={80} value={quotationNumber} onChange={e=>setQuotationNumber(e.target.value)}/></label>
   <label>Date<input required type="date" value={quotationDate} onChange={e=>setQuotationDate(e.target.value)}/></label>
   <label>Valid until<input type="date" min={quotationDate} value={validUntil} onChange={e=>setValidUntil(e.target.value)}/></label>
   <label>Customer<select required value={partyId} onChange={e=>setPartyId(e.target.value)}><option value="">Walk-in / not selected</option>{parties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   <div className="cw-wide"><h3>Quotation items</h3></div>
   {lines.map((line,index)=><React.Fragment key={index}>
    <label>Product<select value={line.itemId} onChange={e=>chooseItem(index,e.target.value)}><option value="">Custom line</option>{items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label>Item description<input required value={line.itemName} onChange={e=>changeLine(index,{itemName:e.target.value})} maxLength={200}/></label>
    <label>Qty<input required type="number" min="0.001" step="0.001" value={line.quantity} onChange={e=>changeLine(index,{quantity:e.target.value})}/></label>
    <label>Unit<input required value={line.unit} onChange={e=>changeLine(index,{unit:e.target.value})} maxLength={20}/></label>
    <label>Rate<input required type="number" min="0" step="0.0001" value={line.unitPrice} onChange={e=>changeLine(index,{unitPrice:e.target.value})}/></label>
    <label>Discount<input type="number" min="0" step="0.01" value={line.discountAmount} onChange={e=>changeLine(index,{discountAmount:e.target.value})}/></label>
    <label>GST %<input type="number" min="0" max="100" step="0.001" value={line.gstRate} onChange={e=>changeLine(index,{gstRate:e.target.value})}/></label>
    <label>HSN<input value={line.hsn} onChange={e=>changeLine(index,{hsn:e.target.value})} maxLength={20}/></label>
    <button type="button" className="cw-ghost" onClick={()=>setLines(old=>old.filter((_,i)=>i!==index))} disabled={lines.length===1}><Trash2 size={15}/> Remove line</button>
   </React.Fragment>)}
   <div className="cw-wide"><button type="button" className="cw-ghost" onClick={()=>setLines(old=>[...old,emptyLine()])}><Plus size={15}/> Add line</button></div>
   <div className="cw-wide"><h3>Extra charges</h3><div className="cw-product-form"><label>Charge title<input value={chargeTitle} onChange={e=>setChargeTitle(e.target.value)} maxLength={100} placeholder="Freight / Delivery"/></label><label>Amount<input type="number" min="0.01" step="0.01" value={chargeAmount} onChange={e=>setChargeAmount(e.target.value)}/></label><button type="button" className="cw-ghost" onClick={()=>{if(chargeTitle.trim()&&Number(chargeAmount)>0){setExtraCharges(old=>[...old,{title:chargeTitle.trim(),amount:chargeAmount}]);setChargeTitle("");setChargeAmount("");}}}>Add charge</button></div>{extraCharges.map((charge,index)=><div key={index} className="cw-section"><span>{charge.title} · ₹{Number(charge.amount).toFixed(2)}</span><button type="button" className="cw-ghost" onClick={()=>setExtraCharges(old=>old.filter((_,i)=>i!==index))}>Remove</button></div>)}</div>
   <label>Overall discount<input type="number" min="0" step="0.01" value={discountAmount} onChange={e=>setDiscountAmount(e.target.value)}/></label>
   <label className="cw-wide">Notes<textarea value={notes} onChange={e=>setNotes(e.target.value)} maxLength={2000}/></label>
   <label className="cw-wide">Terms & conditions<textarea value={terms} onChange={e=>setTerms(e.target.value)} maxLength={5000}/></label>
   <div className="cw-wide cw-section"><b>Estimated total: ₹{total.toFixed(2)}</b><div className="cw-section"><button className="cw-primary" disabled={busy}>{busy?(editingId?"Updating…":"Saving…"):(editingId?"Update quotation":"Save quotation")}</button>{editingId&&<button type="button" className="cw-ghost" disabled={busy} onClick={resetForm}>Cancel edit</button>}</div></div>
  </form>
  <div className="cw-section"><div><h3>Recent quotations</h3><p>Latest 200 quotations for this business location.</p></div></div>
  <div className="cw-table"><table className="cw-table"><thead><tr><th>Quotation</th><th>Date</th><th>Customer</th><th>Status</th><th>Total</th><th>Action</th></tr></thead><tbody>{quotations.map(q=><tr key={q.id}><td>{q.quotation_number}</td><td>{String(q.quotation_date).slice(0,10)}</td><td>{q.party_name_snapshot||"—"}</td><td>{q.status}</td><td>₹{Number(q.total_amount).toFixed(2)}</td><td>{q.status==="draft"&&<button type="button" className="cw-ghost" disabled={busy} onClick={()=>void editQuotation(q.id)} aria-label={"Edit "+q.quotation_number}>Edit</button>}</td></tr>)}{!quotations.length&&<tr><td colSpan={6}>No quotations found.</td></tr>}</tbody></table></div>
 </div>;
}
