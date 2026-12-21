import React,{useEffect,useState} from "react";
import {AlertCircle,CheckCircle2,Eye,RefreshCw,Truck,RotateCcw,Search,Plus,Trash2} from "lucide-react";
import {getJson,postJson} from "./cloudApi";

type Item={id:string;name:string;hsn?:string|null;baseUnit?:string|null;salePrice?:string|null;gstRate?:string|null};
type Party={id:string;name:string;partyType:string};
type Godown={id:string;name:string;is_default?:boolean};
type ChallanRow={id:string;challan_number:string;challan_date:string;purpose:string;party_name_snapshot:string;status:string;vehicle_number?:string|null;transporter_name?:string|null;total_amount?:string|null;billing_mode?:string|null;converted_invoice_id?:string|null};
type ChallanLine={id:string;line_number:number;item_id:string;godown_id:string;item_name_snapshot:string;hsn_snapshot?:string|null;quantity:string;unit:string;unit_price:string;gst_rate:string;amount_before_tax:string;tax_amount:string;total_amount:string;line_notes?:string|null};
type ChallanCharge={id:string;charge_type:string;payer:string;amount:string;notes?:string|null};
type ChallanDetail={challan:Record<string,any>;lines:ChallanLine[];charges:ChallanCharge[]};
type DraftLine={itemId:string;godownId:string;quantity:string;unitPrice:string;gstRate:string;lineNotes:string};
type DraftCharge={chargeType:string;payer:string;amount:string;notes:string};
type Props={tenantId:string;shopId:string};
const today=()=>new Date().toLocaleDateString("en-CA");
const money=(v:unknown)=>"₹"+Number(v||0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const date=(v:string)=>v?new Date(v+"T00:00:00").toLocaleDateString("en-IN"):"—";
const blankLine=():DraftLine=>({itemId:"",godownId:"",quantity:"1",unitPrice:"0",gstRate:"0",lineNotes:""});
export default function CloudDeliveryChallans({tenantId,shopId}:Props){
 const base="/api/v2/tenants/"+tenantId+"/shops/"+shopId;
 const challanBase=base+"/delivery-challans";
 const [items,setItems]=useState<Item[]>([]),[parties,setParties]=useState<Party[]>([]),[godowns,setGodowns]=useState<Godown[]>([]);
 const [rows,setRows]=useState<ChallanRow[]>([]),[detail,setDetail]=useState<ChallanDetail|null>(null),[search,setSearch]=useState(""),[status,setStatus]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState(""),[showCreate,setShowCreate]=useState(false);
 const [challanNumber,setChallanNumber]=useState("DC-"+Date.now().toString().slice(-7)),[challanDate,setChallanDate]=useState(today()),[purpose,setPurpose]=useState("dispatch"),[partyId,setPartyId]=useState(""),[billingMode,setBillingMode]=useState("gst");
 const [shipTo,setShipTo]=useState(""),[dispatchFrom,setDispatchFrom]=useState(""),[vehicleNumber,setVehicleNumber]=useState(""),[transporterName,setTransporterName]=useState(""),[driverName,setDriverName]=useState(""),[driverPhone,setDriverPhone]=useState(""),[lrNumber,setLrNumber]=useState(""),[ewayBillNumber,setEwayBillNumber]=useState("");
 const [grossWeight,setGrossWeight]=useState(""),[netWeight,setNetWeight]=useState(""),[weightUnit,setWeightUnit]=useState("KG"),[weightSlipNo,setWeightSlipNo]=useState(""),[packageCount,setPackageCount]=useState(""),[notes,setNotes]=useState("");
 const [lines,setLines]=useState<DraftLine[]>([blankLine()]),[charges,setCharges]=useState<DraftCharge[]>([]),[chargeType,setChargeType]=useState("packing"),[chargePayer,setChargePayer]=useState("sender"),[chargeAmount,setChargeAmount]=useState(""),[chargeNotes,setChargeNotes]=useState("");
 const refresh=async()=>{setBusy(true);setError("");try{const q=new URLSearchParams();if(search.trim())q.set("q",search.trim());if(status)q.set("status",status);const [result,i,p,g]=await Promise.all([getJson<{items:ChallanRow[]}>(challanBase+(q.size?"?"+q.toString():"")),getJson<{items:Item[]}>(base+"/items"),getJson<{items:Party[]}>(base+"/parties?type=customer"),getJson<{items:Godown[]}>(base+"/godowns")]);setRows(result.items||[]);setItems(i.items||[]);setParties(p.items||[]);setGodowns(g.items||[]);if(!partyId&&p.items?.[0])setPartyId(p.items[0].id);if(lines.length===1&&!lines[0].godownId&&g.items?.[0])setLines(old=>old.map((l,index)=>index===0?{...l,godownId:g.items[0].id}:l));if(detail&&!(result.items||[]).some(x=>x.id===detail.challan.id))setDetail(null);}catch(e){setError(e instanceof Error?e.message:"Unable to load delivery challans and catalog data.");}finally{setBusy(false);}};
 useEffect(()=>{void refresh();},[tenantId,shopId,search,status]);
 const updateLine=(index:number,patch:Partial<DraftLine>)=>setLines(old=>old.map((line,i)=>i===index?{...line,...patch}:line));
 const chooseItem=(index:number,id:string)=>{const item=items.find(x=>x.id===id);updateLine(index,{itemId:id,unitPrice:item?.salePrice||"0",gstRate:billingMode==="non_gst"?"0":item?.gstRate||"0"});};
 const resetForm=()=>{setChallanNumber("DC-"+Date.now().toString().slice(-7));setChallanDate(today());setPurpose("dispatch");setPartyId(parties[0]?.id||"");setBillingMode("gst");setShipTo("");setDispatchFrom("");setVehicleNumber("");setTransporterName("");setDriverName("");setDriverPhone("");setLrNumber("");setEwayBillNumber("");setGrossWeight("");setNetWeight("");setWeightUnit("KG");setWeightSlipNo("");setPackageCount("");setNotes("");setLines([blankLine()]);setCharges([]);};
 const createChallan=async(e:React.FormEvent)=>{e.preventDefault();if(!lines.length||lines.some(l=>!l.itemId||!l.godownId)){setError("Select a catalog item and stock location for every line.");return;}if(!partyId){setError("Select a customer before saving the challan.");return;}if(billingMode==="non_gst"&&lines.some(l=>Number(l.gstRate)!==0)){setError("Non-GST challans must have zero GST on every line.");return;}setBusy(true);setError("");setSuccess("");try{const payload={challanNumber,challanDate,purpose,partyId,shipTo,dispatchFrom,vehicleNumber,transporterName,driverName,driverPhone,lrNumber,ewayBillNumber,grossWeight:grossWeight||null,netWeight:netWeight||null,weightUnit,weightSlipNo,packageCount:packageCount||null,notes,billingMode,lines,charges};const result=await postJson<{challan:{id:string;challanNumber:string;totalAmount:string}}>(challanBase,payload);setSuccess("Delivery Challan "+result.challan.challanNumber+" saved as pending · Total "+money(result.challan.totalAmount));setShowCreate(false);resetForm();await refresh();if(result.challan.id)await openDetail(result.challan.id);}catch(e){setError(e instanceof Error?e.message:"Unable to save delivery challan.");}finally{setBusy(false);}};
 const openDetail=async(id:string)=>{setBusy(true);setError("");try{setDetail(await getJson<ChallanDetail>(challanBase+"/"+id));}catch(e){setError(e instanceof Error?e.message:"Unable to load challan details.");}finally{setBusy(false);}};
 const act=async(action:"dispatch"|"cancel")=>{if(!detail)return;const id=detail.challan.id;const prompt=action==="dispatch"?"Dispatch this challan and deduct its stock?":"Cancel this challan? If already dispatched, stock will be reversed.";if(!window.confirm(prompt))return;setBusy(true);setError("");setSuccess("");try{await postJson(challanBase+"/"+id+"/"+action,{});setSuccess(action==="dispatch"?"Delivery Challan dispatched successfully.":"Delivery Challan cancelled successfully.");await refresh();await openDetail(id);}catch(e){setError(e instanceof Error?e.message:"Unable to update delivery challan.");}finally{setBusy(false);}};
 const estimatedTotal=lines.reduce((sum,l)=>{const amount=Number(l.quantity||0)*Number(l.unitPrice||0);return sum+amount+amount*Number(l.gstRate||0)/100;},0)+charges.reduce((sum,c)=>sum+Number(c.amount||0),0);
 return <div className="cw-content">
  <div className="cw-section"><div><h2>Delivery Challans</h2><p>Create and track dispatch documents. Stock is deducted only when a pending challan is dispatched.</p></div><div className="cw-section"><button className="cw-primary" onClick={()=>{setShowCreate(v=>!v);setDetail(null);setError("");}}><Plus size={15}/> {showCreate?"Close form":"New challan"}</button><button className="cw-ghost" onClick={()=>void refresh()} disabled={busy}><RefreshCw size={15}/> Refresh</button></div></div>
  {error&&<div className="cw-error"><AlertCircle size={16}/>{error}</div>}{success&&<div className="cw-success"><CheckCircle2 size={16}/>{success}</div>}
  {showCreate&&<form className="cw-product-form" onSubmit={createChallan}>
   <div className="cw-wide"><h3>Create delivery challan</h3><p>New documents are saved as pending. Stock is not deducted until dispatch is confirmed.</p></div>
   <label>Challan number<input required maxLength={80} value={challanNumber} onChange={e=>setChallanNumber(e.target.value)}/></label>
   <label>Date<input required type="date" value={challanDate} onChange={e=>setChallanDate(e.target.value)}/></label>
   <label>Purpose<select value={purpose} onChange={e=>setPurpose(e.target.value)}>{["dispatch","approval","job_work","branch_transfer","exhibition","other"].map(x=><option key={x} value={x}>{x.replace(/_/g," ")}</option>)}</select></label>
   <label>Customer<select required value={partyId} onChange={e=>setPartyId(e.target.value)}><option value="">Select customer</option>{parties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   <label>Billing mode<select value={billingMode} onChange={e=>{setBillingMode(e.target.value);if(e.target.value==="non_gst")setLines(old=>old.map(l=>({...l,gstRate:"0"})));}}><option value="gst">GST</option><option value="non_gst">Non-GST</option></select></label>
   <label>Dispatch from<input maxLength={300} value={dispatchFrom} onChange={e=>setDispatchFrom(e.target.value)}/></label>
   <label className="cw-wide">Ship to<input maxLength={500} value={shipTo} onChange={e=>setShipTo(e.target.value)}/></label>
   <div className="cw-wide"><h3>Items and stock locations</h3></div>
   {lines.map((line,index)=><React.Fragment key={index}>
    <label>Product<select required value={line.itemId} onChange={e=>chooseItem(index,e.target.value)}><option value="">Select catalog item</option>{items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label>Godown / location<select required value={line.godownId} onChange={e=>updateLine(index,{godownId:e.target.value})}><option value="">Select location</option>{godowns.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
    <label>Quantity<input required type="number" min="0.001" step="0.001" value={line.quantity} onChange={e=>updateLine(index,{quantity:e.target.value})}/></label>
    <label>Rate<input required type="number" min="0" step="0.0001" value={line.unitPrice} onChange={e=>updateLine(index,{unitPrice:e.target.value})}/></label>
    <label>GST %<input required type="number" min="0" max="100" step="0.001" disabled={billingMode==="non_gst"} value={line.gstRate} onChange={e=>updateLine(index,{gstRate:e.target.value})}/></label>
    <label>Line notes<input maxLength={500} value={line.lineNotes} onChange={e=>updateLine(index,{lineNotes:e.target.value})}/></label>
    <button type="button" className="cw-ghost" disabled={lines.length===1} onClick={()=>setLines(old=>old.filter((_,i)=>i!==index))}><Trash2 size={14}/> Remove line</button>
   </React.Fragment>)}
   <div className="cw-wide"><button type="button" className="cw-ghost" onClick={()=>setLines(old=>[...old,{...blankLine(),godownId:godowns.find(g=>g.is_default)?.id||godowns[0]?.id||""}])}><Plus size={14}/> Add item</button></div>
   <div className="cw-wide"><h3>Transport details</h3></div>
   <label>Vehicle number<input maxLength={30} value={vehicleNumber} onChange={e=>setVehicleNumber(e.target.value)}/></label>
   <label>Transporter<input maxLength={150} value={transporterName} onChange={e=>setTransporterName(e.target.value)}/></label>
   <label>Driver name<input maxLength={100} value={driverName} onChange={e=>setDriverName(e.target.value)}/></label>
   <label>Driver phone<input maxLength={30} value={driverPhone} onChange={e=>setDriverPhone(e.target.value)}/></label>
   <label>LR number<input maxLength={80} value={lrNumber} onChange={e=>setLrNumber(e.target.value)}/></label>
   <label>E-Way Bill number<input maxLength={80} value={ewayBillNumber} onChange={e=>setEwayBillNumber(e.target.value)}/></label>
   <div className="cw-wide"><h3>Weight and packages</h3></div>
   <label>Gross weight<input type="number" min="0" step="0.001" value={grossWeight} onChange={e=>setGrossWeight(e.target.value)}/></label>
   <label>Net weight<input type="number" min="0" step="0.001" value={netWeight} onChange={e=>setNetWeight(e.target.value)}/></label>
   <label>Weight unit<select value={weightUnit} onChange={e=>setWeightUnit(e.target.value)}>{["KG","MT","G","LB"].map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Weight slip no.<input maxLength={80} value={weightSlipNo} onChange={e=>setWeightSlipNo(e.target.value)}/></label>
   <label>Package count<input type="number" min="0" step="1" value={packageCount} onChange={e=>setPackageCount(e.target.value)}/></label>
   <div className="cw-wide"><h3>Additional charges</h3></div>
   <label>Charge type<select value={chargeType} onChange={e=>setChargeType(e.target.value)}>{["hamali","freight","packing","other"].map(x=><option key={x}>{x}</option>)}</select></label>
   <label>Paid by<select value={chargePayer} onChange={e=>setChargePayer(e.target.value)}>{["sender","receiver","third_party"].map(x=><option key={x}>{x.replace("_"," ")}</option>)}</select></label>
   <label>Amount<input type="number" min="0.01" step="0.01" value={chargeAmount} onChange={e=>setChargeAmount(e.target.value)}/></label>
   <label>Charge notes<input maxLength={500} value={chargeNotes} onChange={e=>setChargeNotes(e.target.value)}/></label>
   <div className="cw-wide"><button type="button" className="cw-ghost" onClick={()=>{if(Number(chargeAmount)>0){setCharges(old=>[...old,{chargeType,payer:chargePayer,amount:chargeAmount,notes:chargeNotes}]);setChargeAmount("");setChargeNotes("");}}}><Plus size={14}/> Add charge</button>{charges.map((c,i)=><div className="cw-section" key={i}><span>{c.chargeType} · {c.payer} · {money(c.amount)}</span><button type="button" className="cw-ghost" onClick={()=>setCharges(old=>old.filter((_,n)=>n!==i))}>Remove</button></div>)}</div>
   <label className="cw-wide">Notes<textarea maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
   <div className="cw-wide cw-section"><b>Estimated total: {money(estimatedTotal)}</b><button className="cw-primary" disabled={busy||!items.length||!godowns.length}>{busy?"Saving…":"Save pending challan"}</button></div>
  </form>}
  <div className="cw-tools"><div><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search challan number or party"/></div><select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{["pending","dispatched","converted","cancelled"].map(s=><option key={s} value={s}>{s[0].toUpperCase()+s.slice(1)}</option>)}</select><small>{rows.length} challans</small></div>
  <div className="cw-table"><table><thead><tr><th>Challan No.</th><th>Date</th><th>Party</th><th>Purpose</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td><b>{row.challan_number}</b></td><td>{date(row.challan_date)}</td><td>{row.party_name_snapshot||"—"}</td><td>{row.purpose?.replace(/_/g," ")||"—"}</td><td>{money(row.total_amount)}</td><td><span className="cw-status">{row.status}</span></td><td><button className="cw-ghost cw-compact" onClick={()=>void openDetail(row.id)}><Eye size={14}/> View</button></td></tr>)}{!rows.length&&<tr><td colSpan={7} className="cw-no-data">{busy?"Loading delivery challans…":"No delivery challans found."}</td></tr>}</tbody></table></div>
  {detail&&<section className="cw-panel" style={{marginTop:20}}><div className="cw-section"><div><small>DELIVERY CHALLAN</small><h2>{detail.challan.challan_number}</h2><p>{detail.challan.party_name_snapshot} · {date(detail.challan.challan_date)} · <b>{detail.challan.status}</b></p></div><button className="cw-ghost" onClick={()=>setDetail(null)}>Close</button></div>
   <div className="cw-stats"><article><small>Purpose</small><b>{String(detail.challan.purpose||"—").replace(/_/g," ")}</b></article><article><small>Billing mode</small><b>{detail.challan.billing_mode||"—"}</b></article><article><small>Total</small><b>{money(detail.challan.total_amount)}</b></article></div>
   <div className="cw-stats"><article><small>Vehicle</small><b>{detail.challan.vehicle_number||"—"}</b></article><article><small>Transporter</small><b>{detail.challan.transporter_name||"—"}</b></article><article><small>Ship to</small><b>{detail.challan.ship_to_snapshot||"—"}</b></article></div>
   <h3>Items</h3><div className="cw-table"><table><thead><tr><th>#</th><th>Item</th><th>Qty</th><th>Rate</th><th>GST</th><th>Total</th></tr></thead><tbody>{(detail.lines||[]).map(line=><tr key={line.id}><td>{line.line_number}</td><td><b>{line.item_name_snapshot}</b><small>{line.hsn_snapshot||""}</small></td><td>{line.quantity} {line.unit}</td><td>{money(line.unit_price)}</td><td>{line.gst_rate}%</td><td>{money(line.total_amount)}</td></tr>)}</tbody></table></div>
   {!!detail.charges?.length&&<><h3>Additional charges</h3>{detail.charges.map(c=><p key={c.id}>{c.charge_type} · {c.payer} · {money(c.amount)}</p>)}</>}
   <div className="cw-actions">{detail.challan.status==="pending"&&<button className="cw-primary" disabled={busy} onClick={()=>void act("dispatch")}><Truck size={15}/> Dispatch & deduct stock</button>}{["pending","dispatched"].includes(detail.challan.status)&&<button className="cw-ghost" disabled={busy} onClick={()=>void act("cancel")}><RotateCcw size={15}/> Cancel challan</button>}{detail.challan.status==="converted"&&<small>Converted challans cannot be cancelled.</small>}</div>
  </section>}
 </div>;
}
