import React,{useEffect,useState} from "react";
import {AlertCircle,CheckCircle2,Plus,RefreshCw,Tag} from "lucide-react";
import {getJson,patchJson,postJson,putJson} from "./cloudApi";

type OfferType="buy_x_get_y"|"percentage_discount"|"flat_discount"|"bill_slab_discount"|"cashback";
type Offer={id:string;title:string;type:OfferType;targetType:string;targetValue:string;buyQuantity:number;freeQuantity:number;freeItemId:string;freeItemName:string;discountPercent:number;discountAmount:number;cashbackPercent:number;cashbackAmount:number;maxCashbackAmount:number;minBillAmount:number;minItemQty:number;startDate:string;endDate:string;isActive:boolean;notes:string};
type Props={tenantId:string;shopId:string};
const blank=():Omit<Offer,"id">=>({title:"",type:"percentage_discount",targetType:"all",targetValue:"",buyQuantity:1,freeQuantity:1,freeItemId:"",freeItemName:"",discountPercent:10,discountAmount:0,cashbackPercent:5,cashbackAmount:0,maxCashbackAmount:200,minBillAmount:0,minItemQty:0,startDate:new Date().toLocaleDateString("en-CA"),endDate:"",isActive:true,notes:""});
export default function CloudOffers({tenantId,shopId}:Props){
 const base="/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/offers";
 const [offers,setOffers]=useState<Offer[]>([]),[form,setForm]=useState(blank()),[editingId,setEditingId]=useState(""),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const refresh=async()=>{setBusy(true);setError("");try{const r=await getJson<{items:Offer[]}>(base);setOffers(r.items||[]);}catch(e){setError(e instanceof Error?e.message:"Unable to load offers.");}finally{setBusy(false);}};
 useEffect(()=>{void refresh();},[tenantId,shopId]);
 const save=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError("");setSuccess("");try{const payload={...form,targetValue:form.targetType==="all"?"":form.targetValue.trim(),endDate:form.endDate||undefined};if(editingId)await putJson(base+"/"+editingId,payload);else await postJson(base,payload);setSuccess(editingId?"Promotion scheme updated.":"Promotion scheme created.");setOpen(false);setEditingId("");setForm(blank());await refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to save promotion scheme.");}finally{setBusy(false);}};
 const edit=(o:Offer)=>{setEditingId(o.id);const {id,...rest}=o;setForm(rest);setOpen(true);};
 const toggle=async(o:Offer)=>{setBusy(true);setError("");try{await patchJson(base+"/"+o.id+"/status",{isActive:!o.isActive});setSuccess("Scheme status updated.");await refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to update scheme status.");}finally{setBusy(false);}};
 const change=(key:keyof Omit<Offer,"id">,value:string|number|boolean)=>setForm(old=>({...old,[key]:value}));
 return <div className="cw-content">
  <div className="cw-section"><div><h2>Promotional Offers & Dynamic Schemes</h2><p>Manage percentage and flat discounts, bill slabs, Buy X Get Y and cashback schemes.</p></div><button className="cw-refresh" onClick={()=>void refresh()} disabled={busy}><RefreshCw size={17}/></button></div>
  {error&&<div className="cw-error"><AlertCircle size={16}/>{error}</div>}{success&&<div className="cw-success"><CheckCircle2 size={16}/>{success}</div>}
  <div className="cw-section"><div><b>{offers.length} schemes</b><p>Offers are stored against this organization and business location.</p></div><button className="cw-primary cw-compact" onClick={()=>{setEditingId("");setForm(blank());setOpen(!open);}} disabled={busy}><Plus size={15}/> New Scheme</button></div>
  {open&&<form className="cw-product-form" onSubmit={save}>
   <label>Scheme title<input required maxLength={160} value={form.title} onChange={e=>change("title",e.target.value)}/></label>
   <label>Scheme type<select value={form.type} onChange={e=>change("type",e.target.value as OfferType)}><option value="percentage_discount">Percentage discount</option><option value="flat_discount">Flat discount</option><option value="bill_slab_discount">Bill value slab</option><option value="buy_x_get_y">Buy X Get Y</option><option value="cashback">Cashback</option></select></label>
   <label>Applies to<select value={form.targetType} onChange={e=>change("targetType",e.target.value)}><option value="all">All items</option><option value="category">Category</option><option value="brand">Brand</option><option value="item">Item</option></select></label>
   {form.targetType!=="all"&&<label>Target value<input required maxLength={160} value={form.targetValue} onChange={e=>change("targetValue",e.target.value)}/></label>}
   {form.type==="buy_x_get_y"?<><label>Buy quantity<input type="number" min="0.001" step="0.001" required value={form.buyQuantity} onChange={e=>change("buyQuantity",Number(e.target.value))}/></label><label>Free quantity<input type="number" min="0.001" step="0.001" required value={form.freeQuantity} onChange={e=>change("freeQuantity",Number(e.target.value))}/></label><label>Free item name<input required maxLength={160} value={form.freeItemName} onChange={e=>change("freeItemName",e.target.value)}/></label></>:null}
   {form.type==="percentage_discount"&&<label>Discount %<input type="number" min="0" max="100" step="0.01" value={form.discountPercent} onChange={e=>change("discountPercent",Number(e.target.value))}/></label>}
   {(form.type==="flat_discount"||form.type==="bill_slab_discount")&&<label>Discount amount ₹<input type="number" min="0" step="0.01" value={form.discountAmount} onChange={e=>change("discountAmount",Number(e.target.value))}/></label>}
   {form.type==="cashback"&&<><label>Cashback %<input type="number" min="0" max="100" step="0.01" value={form.cashbackPercent} onChange={e=>change("cashbackPercent",Number(e.target.value))}/></label><label>Flat cashback ₹<input type="number" min="0" step="0.01" value={form.cashbackAmount} onChange={e=>change("cashbackAmount",Number(e.target.value))}/></label><label>Maximum cashback ₹<input type="number" min="0" step="0.01" value={form.maxCashbackAmount} onChange={e=>change("maxCashbackAmount",Number(e.target.value))}/></label></>}
   <label>Minimum bill ₹<input type="number" min="0" step="0.01" value={form.minBillAmount} onChange={e=>change("minBillAmount",Number(e.target.value))}/></label>
   <label>Minimum item quantity<input type="number" min="0" step="0.001" value={form.minItemQty} onChange={e=>change("minItemQty",Number(e.target.value))}/></label>
   <label>Start date<input type="date" required value={form.startDate} onChange={e=>change("startDate",e.target.value)}/></label>
   <label>End date<input type="date" min={form.startDate} value={form.endDate} onChange={e=>change("endDate",e.target.value)}/></label>
   <label className="cw-wide">Notes<textarea maxLength={2000} value={form.notes} onChange={e=>change("notes",e.target.value)}/></label>
   <div className="cw-wide cw-section"><button className="cw-primary" disabled={busy}>{busy?"Saving…":editingId?"Update scheme":"Save scheme"}</button><button type="button" className="cw-ghost" disabled={busy} onClick={()=>setOpen(false)}>Cancel</button></div>
  </form>}
  <div className="cw-table"><table className="cw-table"><thead><tr><th>Scheme</th><th>Type</th><th>Target</th><th>Validity</th><th>Status</th><th>Actions</th></tr></thead><tbody>{offers.map(o=><tr key={o.id}><td><b>{o.title}</b><div><small>{o.notes}</small></div></td><td>{o.type.replaceAll("_"," ")}</td><td>{o.targetType==="all"?"All items":o.targetType+": "+o.targetValue}</td><td>{o.startDate||"—"}{o.endDate?" to "+o.endDate:""}</td><td>{o.isActive?"Active":"Inactive"}</td><td><div className="cw-section"><button className="cw-ghost" disabled={busy} onClick={()=>edit(o)}>Edit</button><button className="cw-ghost" disabled={busy} onClick={()=>void toggle(o)}>{o.isActive?"Deactivate":"Activate"}</button></div></td></tr>)}{!offers.length&&<tr><td colSpan={6}><Tag size={16}/> No promotion schemes found.</td></tr>}</tbody></table></div>
 </div>;
}
