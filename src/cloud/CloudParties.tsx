import React,{useEffect,useState} from "react";
import {AlertCircle,CheckCircle2,Plus,RefreshCw,Search} from "lucide-react";
import {getJson,postJson,patchJson} from "./cloudApi";

type Party={id:string;name:string;partyType:"customer"|"supplier"|"both";phone:string;email:string;address:string;state:string;gstin:string;creditLimit:string|null;creditDays:number|null;isActive:boolean};
type Props={tenantId:string;shopId:string;canManage:boolean};
const empty=()=>({name:"",partyType:"customer" as "customer"|"supplier"|"both",phone:"",email:"",address:"",state:"Maharashtra",gstin:"",creditLimit:"",creditDays:""});
export default function CloudParties({tenantId,shopId,canManage}:Props){
 const [items,setItems]=useState<Party[]>([]),[form,setForm]=useState(empty()),[open,setOpen]=useState(false),[editing,setEditing]=useState(""),[search,setSearch]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const base="/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/parties";
 const refresh=async()=>{setBusy(true);setError("");try{const r=await getJson<{items:Party[]}>(base+"?q="+encodeURIComponent(search));setItems(r.items||[]);}catch(e){setError(e instanceof Error?e.message:"Unable to load parties.");}finally{setBusy(false);}};
 useEffect(()=>{void refresh();},[tenantId,shopId,search]);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError("");setSuccess("");try{const payload={...form,creditLimit:form.creditLimit||null,creditDays:form.creditDays===""?null:Number(form.creditDays),isActive:true};if(editing){await patchJson(base+"/"+editing,payload);setSuccess("Party updated successfully.");}else{await postJson(base,payload);setSuccess("Party created successfully.");}setForm(empty());setEditing("");setOpen(false);await refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to create party.");}finally{setBusy(false);}};
 return <div className="co-wrap"><div className="co-heading"><div><h2>Party Master</h2><p>Manage customers, suppliers and parties shared across this shop.</p></div><div className="co-heading-actions"><button className="cw-ghost" onClick={refresh} disabled={busy}><RefreshCw size={14}/> Refresh</button>{canManage&&<button className="cw-primary cw-compact" onClick={()=>{setForm(empty());setEditing("");setOpen(!open);}}><Plus size={14}/> {open?"Close":"Add party"}</button>}</div></div>
 {error&&<div className="cw-error"><AlertCircle size={15}/>{error}</div>}{success&&<div className="cw-success"><CheckCircle2 size={15}/>{success}</div>}
 {open&&canManage&&<form className="co-form" onSubmit={submit}><div className="co-grid">
 <label className="co-field">Party name<input required maxLength={200} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
 <label className="co-field">Party type<select value={form.partyType} onChange={e=>setForm({...form,partyType:e.target.value as Party["partyType"]})}><option value="customer">Customer</option><option value="supplier">Supplier</option><option value="both">Customer and Supplier</option></select></label>
 <label className="co-field">Phone<input maxLength={30} value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
 <label className="co-field">Email<input type="email" maxLength={320} value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label>
 <label className="co-field">GSTIN<input maxLength={15} value={form.gstin} onChange={e=>setForm({...form,gstin:e.target.value.toUpperCase()})}/></label>
 <label className="co-field">State<input maxLength={100} value={form.state} onChange={e=>setForm({...form,state:e.target.value})}/></label>
 <label className="co-field">Credit limit<input type="number" min="0" step="0.01" value={form.creditLimit} onChange={e=>setForm({...form,creditLimit:e.target.value})}/></label>
 <label className="co-field">Credit days<input type="number" min="0" max="3650" step="1" value={form.creditDays} onChange={e=>setForm({...form,creditDays:e.target.value})}/></label>
 <label className="co-field co-wide">Address<input maxLength={1000} value={form.address} onChange={e=>setForm({...form,address:e.target.value})}/></label>
 </div><div className="co-submit"><span>Party records are shop-scoped and protected by server-side permissions.</span><button type="button" className="cw-ghost" onClick={()=>{setOpen(false);setEditing("");}}>Cancel</button><button className="cw-primary" disabled={busy}>{busy?"Saving…":editing?"Update party":"Save party"}</button></div></form>}
 <div className="co-toolbar"><div className="co-search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, phone or GSTIN"/></div><small>{items.length} parties</small></div>
 <div className="co-table"><table><thead><tr><th>Name</th><th>Type</th><th>Phone</th><th>Email</th><th>GSTIN</th><th>Credit limit</th><th>Action</th></tr></thead><tbody>{items.map(p=><tr key={p.id}><td>{p.name}</td><td>{p.partyType}</td><td>{p.phone||"—"}</td><td>{p.email||"—"}</td><td>{p.gstin||"—"}</td><td>{p.creditLimit? "₹"+Number(p.creditLimit).toLocaleString("en-IN"):"—"}</td><td>{canManage?<button className="cw-ghost cw-compact" onClick={()=>{setEditing(p.id);setForm({name:p.name,partyType:p.partyType,phone:p.phone||"",email:p.email||"",address:p.address||"",state:p.state||"",gstin:p.gstin||"",creditLimit:p.creditLimit||"",creditDays:p.creditDays==null?"":String(p.creditDays)});setOpen(true);}}>Edit</button>:"—"}</td></tr>)}{items.length===0&&<tr><td colSpan={7} className="co-empty">No parties found.</td></tr>}</tbody></table></div>
 </div>;
}
