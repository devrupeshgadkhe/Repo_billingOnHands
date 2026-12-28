import React,{useEffect,useState} from "react";
import {AlertCircle,CheckCircle2,Plus,RefreshCw,Save,Trash2} from "lucide-react";
import {getJson,putJson} from "./cloudApi";
import {CloudShop} from "./cloudApi";

type Rule={
 id:string;name:string;kind:"vat"|"gst"|"tcs"|"excise"|"other";ratePercent:number;
 productTypes:string[];appliesTo:Array<"purchase"|"wholesale_sale"|"counter_sale">;
 effectiveFrom:string;effectiveTo?:string;enabled:boolean;priceInclusive:boolean;collectFromBuyer:boolean;
};
const base=(tenantId:string,shopId:string)=>`/api/v2/tenants/${encodeURIComponent(tenantId)}/shops/${encodeURIComponent(shopId)}`;
const blankRule=():Rule=>({id:crypto.randomUUID().replace(/-/g,""),name:"",kind:"vat",ratePercent:0,productTypes:[],appliesTo:["counter_sale","wholesale_sale"],effectiveFrom:new Date().toLocaleDateString("en-CA"),enabled:true,priceInclusive:false,collectFromBuyer:true});
export default function CloudLiquorTaxSettings({tenantId,shop}:{tenantId:string;shop:CloudShop}){
 const [rules,setRules]=useState<Rule[]>([]),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[success,setSuccess]=useState("");
 const load=async()=>{setLoading(true);setError("");try{const r=await getJson<{rules:Rule[]}>(base(tenantId,shop.shop_id)+"/settings/liquor-tax");setRules(r.rules||[]);}catch(e){setError(e instanceof Error?e.message:"Unable to load liquor tax settings.");}finally{setLoading(false);}};
 useEffect(()=>{void load();},[tenantId,shop.shop_id]);
 const update=(index:number,patch:Partial<Rule>)=>setRules(old=>old.map((r,i)=>i===index?{...r,...patch}:r));
 const save=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError("");setSuccess("");try{
  const normalized=rules.map(r=>({...r,name:r.name.trim(),productTypes:r.productTypes.map(x=>x.trim()).filter(Boolean),...(r.effectiveTo?{}:{effectiveTo:undefined})}));
  await putJson<{rules:Rule[]}>(base(tenantId,shop.shop_id)+"/settings/liquor-tax",{rules:normalized});
  setSuccess("Tax rules saved. New postings will use the effective rules; existing documents remain unchanged.");
  await load();
 }catch(e){setError(e instanceof Error?e.message:"Unable to save tax rules.");}finally{setBusy(false);}};
 return <div className="co-wrap">
  <div className="co-heading"><div><h2>Liquor Tax Settings</h2><p>Configure purchase, wholesale and counter-sale tax components by product and effective date.</p></div><button type="button" className="cw-ghost" onClick={()=>void load()} disabled={loading||busy}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="cw-error"><AlertCircle size={15}/>{error}</div>}{success&&<div className="cw-success"><CheckCircle2 size={15}/>{success}</div>}
  {loading?<p className="co-empty">Loading tax rules…</p>:<form className="co-form" onSubmit={save}>
   <div className="co-subhead"><div><h3>Configured tax components</h3><p>Rates are shop-configured. Confirm applicable law and source documents before enabling a rule.</p></div><button type="button" className="cw-ghost" onClick={()=>setRules(old=>[...old,blankRule()])}><Plus size={14}/> Add tax rule</button></div>
   {rules.map((r,i)=><section className="co-report" key={r.id}>
    <div className="co-line">
     <label className="co-field">Component name<input required maxLength={120} value={r.name} onChange={e=>update(i,{name:e.target.value})}/></label>
     <label className="co-field">Tax type<select value={r.kind} onChange={e=>update(i,{kind:e.target.value as Rule["kind"]})}><option value="vat">VAT</option><option value="gst">GST (eligible non-alcoholic products)</option><option value="tcs">TCS</option><option value="excise">Excise</option><option value="other">Other</option></select></label>
     <label className="co-field">Rate (%)<input required type="number" min="0" max="1000" step="0.0001" value={r.ratePercent} onChange={e=>update(i,{ratePercent:Number(e.target.value)})}/></label>
     <label className="co-field">Product types (comma separated)<input value={r.productTypes.join(", ")} onChange={e=>update(i,{productTypes:e.target.value.split(",").map(x=>x.trim()).filter(Boolean)})} placeholder="Blank = all product types"/></label>
     <label className="co-field">Effective from<input required type="date" value={r.effectiveFrom} onChange={e=>update(i,{effectiveFrom:e.target.value})}/></label>
     <label className="co-field">Effective to<input type="date" value={r.effectiveTo||""} onChange={e=>update(i,{effectiveTo:e.target.value||undefined})}/></label>
    </div>
    <div className="co-line-note">
     <label><input type="checkbox" checked={r.appliesTo.includes("purchase")} onChange={e=>update(i,{appliesTo:e.target.checked?[...r.appliesTo,"purchase"]:r.appliesTo.filter(x=>x!=="purchase")})}/> Purchase</label>{" "}
     <label><input type="checkbox" checked={r.appliesTo.includes("wholesale_sale")} onChange={e=>update(i,{appliesTo:e.target.checked?[...r.appliesTo,"wholesale_sale"]:r.appliesTo.filter(x=>x!=="wholesale_sale")})}/> Wholesale sale</label>{" "}
     <label><input type="checkbox" checked={r.appliesTo.includes("counter_sale")} onChange={e=>update(i,{appliesTo:e.target.checked?[...r.appliesTo,"counter_sale"]:r.appliesTo.filter(x=>x!=="counter_sale")})}/> Counter sale</label>
     {" · "}<label><input type="checkbox" checked={r.enabled} onChange={e=>update(i,{enabled:e.target.checked})}/> Enabled</label>{" · "}
     <label><input type="checkbox" checked={r.priceInclusive} onChange={e=>update(i,{priceInclusive:e.target.checked})}/> Price inclusive</label>{" · "}
     <label><input type="checkbox" checked={r.collectFromBuyer} onChange={e=>update(i,{collectFromBuyer:e.target.checked})}/> Collect separately from buyer</label>
     <button type="button" className="co-remove" onClick={()=>setRules(old=>old.filter((_,n)=>n!==i))} aria-label={"Remove "+r.name}><Trash2 size={15}/></button>
    </div>
    {r.kind==="tcs"&&<p className="co-line-note">TCS rules are subject to statutory validation by the server. Qualifying exemption requires supporting declaration evidence; do not rely on a manual toggle.</p>}
   </section>)}
   {rules.length===0&&<p className="co-empty">No tax rules configured. Add a verified rule before posting taxable transactions.</p>}
   <div className="co-submit"><span>Saving settings does not rewrite existing posted invoices or receipts.</span><button className="cw-primary" disabled={busy||loading}><Save size={14}/>{busy?"Saving…":"Save tax settings"}</button></div>
  </form>}
 </div>;
}
