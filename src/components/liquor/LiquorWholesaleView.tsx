/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import {
  Users,
  Sliders,
  FileText,
  Plus,
  Edit3,
  BookOpen,
  IndianRupee,
  Trash2,
  CheckCircle2,
  AlertCircle,
  X,
  Lock
} from "lucide-react";
import {
  INDIAN_STATES,
  LiquorProduct,
  LiquorRateCard,
  LiquorRateOverrideLog,
  LiquorWholesaleParty,
  LiquorWholesaleSale,
  ModulePermissions
} from "../../types.js";
import {
  LiquorPrintPayload,
  LiquorWorkspaceTab,
  formatMoney,
  liquorFetch,
  todayIso
} from "./liquorApi";

interface LiquorWholesaleViewProps {
  mode: "liquor_wholesale_parties" | "liquor_wholesale_rates" | "liquor_wholesale_sales";
  products: LiquorProduct[];
  wholesaleParties: LiquorWholesaleParty[];
  rateCards: LiquorRateCard[];
  rateOverrides: LiquorRateOverrideLog[];
  token: string;
  partyPermissions?: ModulePermissions;
  ratePermissions?: ModulePermissions;
  salesPermissions?: ModulePermissions;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: LiquorWorkspaceTab) => void;
  onPrint: (payload: LiquorPrintPayload) => void;
}

interface DraftWholesaleLine {
  productId: string;
  cases: number;
  looseBottles: number;
  rateUnit: "bottle" | "case";
  standardRatePerBottle: number;
  appliedRate: number;
  rateSource: "party_rate_card" | "master_wholesale_rate";
  overrideReason: string;
  discountAmount: number;
  taxPercent: number;
}

export default function LiquorWholesaleView({
  mode,
  products,
  wholesaleParties,
  rateCards,
  rateOverrides,
  token,
  partyPermissions,
  ratePermissions,
  salesPermissions,
  onRefresh,
  onNavigate,
  onPrint
}: LiquorWholesaleViewProps) {
  const [banner, setBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Party states
  const [partyModal, setPartyModal] = useState(false);
  const [editingParty, setEditingParty] = useState<LiquorWholesaleParty | null>(null);
  const [partyForm, setPartyForm] = useState({
    partyCode: "",
    name: "",
    contactPerson: "",
    mobile: "",
    address: "",
    state: "Maharashtra",
    gstin: "",
    licenseNo: "",
    openingBalance: 0,
    creditLimit: 100000,
    creditDays: 15,
    notes: ""
  });
  const [ledgerData, setLedgerData] = useState<any | null>(null);
  const [receiveParty, setReceiveParty] = useState<LiquorWholesaleParty | null>(null);
  const [receiveForm, setReceiveForm] = useState({ amount: "", paymentDate: todayIso(), paymentMode: "bank", billId: "", referenceNo: "", notes: "" });

  // Rate card states
  const [rcPartyId, setRcPartyId] = useState(wholesaleParties[0]?.id || "");
  const [rcProductId, setRcProductId] = useState(products[0]?.id || "");
  const [rcBottleRate, setRcBottleRate] = useState<number>(products[0]?.wholesaleRatePerBottle || 0);
  const [rcCaseRate, setRcCaseRate] = useState<number>(products[0]?.wholesaleRatePerCase || 0);
  const [rcNotes, setRcNotes] = useState("");

  // Wholesale Sale Bill states
  const [salePartyId, setSalePartyId] = useState(wholesaleParties[0]?.id || "");
  const [saleDate, setSaleDate] = useState(todayIso());
  const [otherCharges, setOtherCharges] = useState(0);
  const [salePaymentMode, setSalePaymentMode] = useState<"credit" | "cash" | "upi" | "bank" | "card">("credit");
  const [salePaidAmount, setSalePaidAmount] = useState(0);
  const [saleNotes, setSaleNotes] = useState("");
  const [savingSale, setSavingSale] = useState(false);

  const canOverrideRates = ratePermissions?.update !== false;

  const resolveLocalRate = (partyId: string, prodId: string) => {
    const prod = products.find(p => p.id === prodId);
    if (!prod) return { bottleRate: 0, caseRate: 0, source: "master_wholesale_rate" as const };
    const card = rateCards.find(rc => rc.wholesalePartyId === partyId && rc.productId === prod.id);
    if (card) {
      return { bottleRate: card.bottleRate, caseRate: card.caseRate, source: "party_rate_card" as const };
    }
    return {
      bottleRate: prod.wholesaleRatePerBottle,
      caseRate: prod.wholesaleRatePerCase || prod.wholesaleRatePerBottle * prod.bottlesPerCase,
      source: "master_wholesale_rate" as const
    };
  };

  const buildInitialSaleLine = (partyId: string, prodId: string): DraftWholesaleLine => {
    const prod = products.find(p => p.id === prodId);
    const resolved = resolveLocalRate(partyId, prodId);
    return {
      productId: prod?.id || "",
      cases: 1,
      looseBottles: 0,
      rateUnit: "bottle",
      standardRatePerBottle: resolved.bottleRate,
      appliedRate: resolved.bottleRate,
      rateSource: resolved.source,
      overrideReason: "",
      discountAmount: 0,
      taxPercent: 0
    };
  };

  const [saleLines, setSaleLines] = useState<DraftWholesaleLine[]>(() => [
    buildInitialSaleLine(wholesaleParties[0]?.id || "", products[0]?.id || "")
  ]);

  const salePreview = useMemo(() => {
    const prodMap = new Map(products.map(p => [p.id, p]));
    const computed = saleLines.map(row => {
      const prod = prodMap.get(row.productId);
      const bpc = prod?.bottlesPerCase || 12;
      const totalBottles = Math.max(0, Math.floor(row.cases)) * bpc + Math.max(0, Math.floor(row.looseBottles));
      const appliedBottleRate = row.rateUnit === "case" ? Number((row.appliedRate / bpc).toFixed(2)) : row.appliedRate;
      const isOverridden = Math.abs(appliedBottleRate - row.standardRatePerBottle) > 0.02;
      const gross = Number((totalBottles * appliedBottleRate).toFixed(2));
      const disc = Math.min(gross, Math.max(0, Number(row.discountAmount) || 0));
      const taxable = Number((gross - disc).toFixed(2));
      const tax = Number(((taxable * (Number(row.taxPercent) || 0)) / 100).toFixed(2));
      const lineTotal = Number((taxable + tax).toFixed(2));
      return { ...row, prod, bpc, totalBottles, appliedBottleRate, isOverridden, lineTotal };
    });
    const totalBottles = computed.reduce((s, r) => s + r.totalBottles, 0);
    const totalAmount = Number((computed.reduce((s, r) => s + r.lineTotal, 0) + (Number(otherCharges) || 0)).toFixed(2));
    return { lines: computed, totalBottles, totalAmount };
  }, [saleLines, products, otherCharges]);

  const handleSaveParty = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      if (editingParty) {
        await liquorFetch(`/wholesale-parties/${encodeURIComponent(editingParty.id)}`, token, {
          method: "PUT",
          body: JSON.stringify(partyForm)
        });
        setBanner(`Updated wholesale party ${partyForm.name}`);
      } else {
        await liquorFetch("/wholesale-parties", token, {
          method: "POST",
          body: JSON.stringify(partyForm)
        });
        setBanner(`Added wholesale party ${partyForm.name}`);
      }
      setPartyModal(false);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save wholesale party.");
    }
  };

  const handleReceivePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveParty) return;
    setErrorMsg(null);
    try {
      await liquorFetch("/payments", token, {
        method: "POST",
        body: JSON.stringify({
          direction: "receive_wholesale",
          partyId: receiveParty.id,
          billId: receiveForm.billId || undefined,
          paymentDate: receiveForm.paymentDate,
          amount: Number(receiveForm.amount),
          paymentMode: receiveForm.paymentMode,
          referenceNo: receiveForm.referenceNo,
          notes: receiveForm.notes
        })
      });
      setBanner(`Received ${formatMoney(Number(receiveForm.amount))} from ${receiveParty.name}`);
      setReceiveParty(null);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to record payment.");
    }
  };

  const handleSaveRateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await liquorFetch("/rate-cards", token, {
        method: "POST",
        body: JSON.stringify({
          wholesalePartyId: rcPartyId,
          productId: rcProductId,
          bottleRate: rcBottleRate,
          caseRate: rcCaseRate,
          notes: rcNotes
        })
      });
      setBanner("Saved party-wise wholesale rate card.");
      setRcNotes("");
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save rate card.");
    }
  };

  const handleDeleteRateCard = async (id: string) => {
    try {
      await liquorFetch(`/rate-cards/${encodeURIComponent(id)}`, token, { method: "DELETE" });
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to delete rate card.");
    }
  };

  const handlePostWholesaleSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavingSale(true);
    try {
      const res = await liquorFetch<{ wholesaleSale: LiquorWholesaleSale }>("/wholesale-sales", token, {
        method: "POST",
        body: JSON.stringify({
          wholesalePartyId: salePartyId,
          saleDate,
          items: saleLines.map(l => ({
            productId: l.productId,
            cases: l.cases,
            looseBottles: l.looseBottles,
            rateUnit: l.rateUnit,
            appliedRate: l.appliedRate,
            overrideReason: l.overrideReason,
            discountAmount: l.discountAmount,
            taxPercent: l.taxPercent
          })),
          otherCharges,
          paymentMode: salePaymentMode,
          paidAmount: salePaidAmount,
          notes: saleNotes
        })
      });
      setBanner(`Posted Wholesale Bill ${res.wholesaleSale.billNumber} (${formatMoney(res.wholesaleSale.totalAmount)})`);
      setSaleLines([buildInitialSaleLine(salePartyId, products[0]?.id || "")]);
      setSalePaidAmount(0);
      setOtherCharges(0);
      setSaleNotes("");
      await onRefresh();
      onPrint({
        kind: "wholesale",
        sale: res.wholesaleSale,
        party: wholesaleParties.find(w => w.id === res.wholesaleSale.wholesalePartyId)
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to create wholesale sale.");
    } finally {
      setSavingSale(false);
    }
  };

  // MODE 1: Wholesale Parties
  if (mode === "liquor_wholesale_parties") {
    return (
      <div id="liquor-wholesale-parties-view" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-700" />
              <span>Wholesale Parties (Permit Rooms, Bars & Bulk Buyers)</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">Manage wholesale buyers, excise permit/license numbers, credit limits, receivables & ledgers.</p>
          </div>
          {partyPermissions?.create !== false && (
            <button
              id="lq-add-wp-btn"
              type="button"
              onClick={() => {
                setEditingParty(null);
                setPartyForm({ partyCode: "", name: "", contactPerson: "", mobile: "", address: "", state: "Maharashtra", gstin: "", licenseNo: "", openingBalance: 0, creditLimit: 100000, creditDays: 15, notes: "" });
                setErrorMsg(null);
                setPartyModal(true);
              }}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Wholesale Party</span>
            </button>
          )}
        </div>

        {banner && (
          <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold flex items-center justify-between">
            <span>{banner}</span>
            <button type="button" onClick={() => setBanner(null)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                  <th className="py-3 px-4">Code & Party Name</th>
                  <th className="py-3 px-3">Contact & Mobile</th>
                  <th className="py-3 px-3">License / GSTIN</th>
                  <th className="py-3 px-3 text-right">Credit Limit</th>
                  <th className="py-3 px-3 text-right">Receivable Balance</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {wholesaleParties.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-slate-400">No wholesale parties added yet.</td></tr>
                ) : (
                  wholesaleParties.map(w => (
                    <tr key={w.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{w.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{w.partyCode} • {w.state}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div>{w.contactPerson || "—"}</div>
                        <div className="font-mono text-[11px] text-slate-500">{w.mobile || "—"}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px]">
                        <div>{w.licenseNo || "—"}</div>
                        <div className="text-slate-500">{w.gstin || "No GSTIN"}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono">{formatMoney(w.creditLimit)} ({w.creditDays}d)</td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700">{formatMoney(w.currentBalance)}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await liquorFetch(`/wholesale-parties/${encodeURIComponent(w.id)}/ledger`, token);
                              setLedgerData(res);
                            }}
                            className="px-2.5 py-1 border border-slate-200 rounded-lg text-[11px] font-semibold hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <BookOpen className="w-3 h-3" /> Ledger
                          </button>
                          {partyPermissions?.update !== false && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setErrorMsg(null);
                                  setReceiveForm({ amount: String(Math.max(0, w.currentBalance)), paymentDate: todayIso(), paymentMode: "bank", billId: "", referenceNo: "", notes: "" });
                                  setReceiveParty(w);
                                }}
                                className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-[11px] font-semibold hover:bg-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <IndianRupee className="w-3 h-3" /> Receive
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingParty(w);
                                  setPartyForm({
                                    partyCode: w.partyCode,
                                    name: w.name,
                                    contactPerson: w.contactPerson,
                                    mobile: w.mobile,
                                    address: w.address,
                                    state: w.state,
                                    gstin: w.gstin || "",
                                    licenseNo: w.licenseNo || "",
                                    openingBalance: w.openingBalance,
                                    creditLimit: w.creditLimit,
                                    creditDays: w.creditDays,
                                    notes: w.notes || ""
                                  });
                                  setErrorMsg(null);
                                  setPartyModal(true);
                                }}
                                className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-slate-600" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Party Modal */}
        {partyModal && (
          <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold">{editingParty ? "Edit Wholesale Party" : "Add Wholesale Party"}</h3>
                <button type="button" onClick={() => setPartyModal(false)} className="cursor-pointer"><X className="w-4 h-4 text-slate-500" /></button>
              </div>
              <form onSubmit={handleSaveParty} className="p-5 space-y-3 text-xs">
                {errorMsg && <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg font-semibold">{errorMsg}</div>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><label className="block font-bold mb-1">Party Name *</label><input id="lq-wp-name" required type="text" value={partyForm.name} onChange={e => setPartyForm({ ...partyForm, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
                  <div><label className="block font-bold mb-1">License / Permit No</label><input type="text" value={partyForm.licenseNo} onChange={e => setPartyForm({ ...partyForm, licenseNo: e.target.value })} placeholder="e.g. FL-III-104" className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" /></div>
                  <div><label className="block font-bold mb-1">Contact Person</label><input type="text" value={partyForm.contactPerson} onChange={e => setPartyForm({ ...partyForm, contactPerson: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
                  <div><label className="block font-bold mb-1">Mobile</label><input type="text" value={partyForm.mobile} onChange={e => setPartyForm({ ...partyForm, mobile: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" /></div>
                  <div><label className="block font-bold mb-1">GSTIN (Optional)</label><input type="text" value={partyForm.gstin} onChange={e => setPartyForm({ ...partyForm, gstin: e.target.value.toUpperCase() })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase" /></div>
                  <div><label className="block font-bold mb-1">State</label><select value={partyForm.state} onChange={e => setPartyForm({ ...partyForm, state: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">{INDIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}</select></div>
                  {!editingParty && <div><label className="block font-bold mb-1">Opening Receivable (₹)</label><input type="number" step="0.01" value={partyForm.openingBalance} onChange={e => setPartyForm({ ...partyForm, openingBalance: Number(e.target.value) || 0 })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" /></div>}
                  <div><label className="block font-bold mb-1">Credit Limit (₹)</label><input type="number" step="0.01" value={partyForm.creditLimit} onChange={e => setPartyForm({ ...partyForm, creditLimit: Number(e.target.value) || 0 })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" /></div>
                </div>
                <div><label className="block font-bold mb-1">Address</label><input type="text" value={partyForm.address} onChange={e => setPartyForm({ ...partyForm, address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
                <div className="flex justify-end gap-2 pt-2 border-t"><button type="button" onClick={() => setPartyModal(false)} className="px-4 py-2 border border-slate-300 rounded-lg cursor-pointer">Cancel</button><button id="lq-wp-save-btn" type="submit" className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold cursor-pointer">Save Party</button></div>
              </form>
            </div>
          </div>
        )}

        {/* Receive Payment Modal */}
        {receiveParty && (
          <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between"><h3 className="text-sm font-bold">Receive Payment — {receiveParty.name}</h3><button type="button" onClick={() => setReceiveParty(null)} className="cursor-pointer"><X className="w-4 h-4" /></button></div>
              {errorMsg && <div className="p-2 bg-rose-50 text-rose-800 rounded-lg">{errorMsg}</div>}
              <form onSubmit={handleReceivePayment} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="block font-bold mb-1">Amount (₹) *</label><input type="number" step="0.01" min="0.01" required value={receiveForm.amount} onChange={e => setReceiveForm({ ...receiveForm, amount: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" /></div>
                  <div><label className="block font-bold mb-1">Date</label><input type="date" required value={receiveForm.paymentDate} onChange={e => setReceiveForm({ ...receiveForm, paymentDate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="block font-bold mb-1">Mode</label><select value={receiveForm.paymentMode} onChange={e => setReceiveForm({ ...receiveForm, paymentMode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"><option value="bank">Bank / NEFT</option><option value="upi">UPI</option><option value="cash">Cash</option><option value="card">Card</option></select></div>
                  <div><label className="block font-bold mb-1">Reference No</label><input type="text" value={receiveForm.referenceNo} onChange={e => setReceiveForm({ ...receiveForm, referenceNo: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" /></div>
                </div>
                <div className="flex justify-end gap-2"><button type="button" onClick={() => setReceiveParty(null)} className="px-4 py-2 border border-slate-300 rounded-lg cursor-pointer">Cancel</button><button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-lg font-bold cursor-pointer">Save Receipt</button></div>
              </form>
            </div>
          </div>
        )}

        {/* Ledger Modal */}
        {ledgerData && (
          <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-3xl max-h-[85vh] overflow-y-auto p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b pb-3">
                <div><h3 className="text-sm font-bold">Wholesale Ledger — {ledgerData.wholesaleParty.name}</h3><p className="font-mono text-[11px] text-slate-500">Current Receivable: {formatMoney(ledgerData.wholesaleParty.currentBalance)}</p></div>
                <button type="button" onClick={() => setLedgerData(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
              </div>
              <table className="w-full border border-slate-200 text-[11px]">
                <thead><tr className="bg-slate-50 border-b"><th className="p-2 text-left">Bill #</th><th className="p-2 text-left">Date</th><th className="p-2 text-right">Amount</th><th className="p-2 text-right">Due</th><th className="p-2 text-center">Status</th></tr></thead>
                <tbody className="divide-y">
                  {ledgerData.sales.map((s: any) => (<tr key={s.id}><td className="p-2 font-mono font-bold">{s.billNumber}</td><td className="p-2 font-mono">{s.saleDate}</td><td className="p-2 text-right font-mono">{formatMoney(s.totalAmount)}</td><td className="p-2 text-right font-mono">{formatMoney(s.outstandingAmount)}</td><td className="p-2 text-center uppercase">{s.status}</td></tr>))}
                  {ledgerData.sales.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-slate-400">No wholesale bills yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // MODE 2: Party-Wise Wholesale Rate Cards & Override Audit
  if (mode === "liquor_wholesale_rates") {
    return (
      <div id="liquor-wholesale-rates-view" className="space-y-5">
        <div className="border-b border-slate-200 pb-4">
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Sliders className="w-5 h-5 text-emerald-700" />
            <span>Wholesale Party Rate Cards & Override Log</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Define party-specific bottle and case rates. Wholesale Billing auto-loads these contracted rates before master defaults.
          </p>
        </div>

        {banner && <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold">{banner}</div>}
        {errorMsg && <div className="px-4 py-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold">{errorMsg}</div>}

        {ratePermissions?.update !== false && (
          <form onSubmit={handleSaveRateCard} className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs items-end">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Wholesale Party *</label>
              <select id="lq-rc-party" required value={rcPartyId} onChange={e => setRcPartyId(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
                {wholesaleParties.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Product & Size *</label>
              <select
                id="lq-rc-product"
                required
                value={rcProductId}
                onChange={e => {
                  const prod = products.find(p => p.id === e.target.value);
                  setRcProductId(e.target.value);
                  if (prod) {
                    setRcBottleRate(prod.wholesaleRatePerBottle);
                    setRcCaseRate(prod.wholesaleRatePerCase || prod.wholesaleRatePerBottle * prod.bottlesPerCase);
                  }
                }}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {products.filter(p => p.isActive).map(p => (
                  <option key={p.id} value={p.id}>{p.brandName} {p.productName} ({p.sizeLabel} • {p.bottlesPerCase}/Cs)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Bottle Rate (₹)</label>
              <input
                id="lq-rc-bottle-rate"
                type="number"
                step="0.01"
                min={0.01}
                required
                value={rcBottleRate}
                onChange={e => {
                  const val = Number(e.target.value) || 0;
                  const bpc = products.find(p => p.id === rcProductId)?.bottlesPerCase || 12;
                  setRcBottleRate(val);
                  setRcCaseRate(Number((val * bpc).toFixed(2)));
                }}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Case Rate (₹)</label>
              <input
                id="lq-rc-case-rate"
                type="number"
                step="0.01"
                min={0.01}
                required
                value={rcCaseRate}
                onChange={e => {
                  const val = Number(e.target.value) || 0;
                  const bpc = products.find(p => p.id === rcProductId)?.bottlesPerCase || 12;
                  setRcCaseRate(val);
                  setRcBottleRate(Number((val / bpc).toFixed(2)));
                }}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <button id="lq-rc-save-btn" type="submit" className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold cursor-pointer">
                Save Rate Card
              </button>
            </div>
          </form>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase text-slate-700">Configured Party Rate Cards ({rateCards.length})</div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                  <th className="py-2.5 px-4">Wholesale Party</th>
                  <th className="py-2.5 px-3">Product & Size</th>
                  <th className="py-2.5 px-3 text-right">Bottle Rate</th>
                  <th className="py-2.5 px-3 text-right">Case Rate</th>
                  <th className="py-2.5 px-3">Updated By</th>
                  <th className="py-2.5 px-4 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rateCards.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-slate-400">No party rate cards configured yet.</td></tr>
                ) : (
                  rateCards.map(rc => (
                    <tr key={rc.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-bold">{rc.wholesalePartyName}</td>
                      <td className="py-2.5 px-3">{rc.brandName} {rc.productName} ({rc.sizeMl} ml)</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">{formatMoney(rc.bottleRate)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatMoney(rc.caseRate)}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">{rc.updatedBy}</td>
                      <td className="py-2.5 px-4 text-right">
                        {ratePermissions?.delete !== false && (
                          <button type="button" onClick={() => handleDeleteRateCard(rc.id)} className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Rate Override Audit Log */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase text-slate-700">Wholesale Rate Override Audit History ({rateOverrides.length})</div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                  <th className="py-2.5 px-4">Bill # & Date</th>
                  <th className="py-2.5 px-3">Party</th>
                  <th className="py-2.5 px-3">Product</th>
                  <th className="py-2.5 px-3 text-right">Standard Rate</th>
                  <th className="py-2.5 px-3 text-right">Applied Rate</th>
                  <th className="py-2.5 px-4">Override Reason & Authorizer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rateOverrides.length === 0 ? (
                  <tr><td colSpan={6} className="py-6 text-center text-slate-400">No wholesale rate overrides logged.</td></tr>
                ) : (
                  rateOverrides.map(o => (
                    <tr key={o.id}>
                      <td className="py-2.5 px-4 font-mono font-bold">{o.billNumber} <span className="font-normal text-slate-500">({o.saleDate})</span></td>
                      <td className="py-2.5 px-3">{o.wholesalePartyName}</td>
                      <td className="py-2.5 px-3">{o.productLabel}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatMoney(o.expectedRatePerBottle)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-700">{formatMoney(o.appliedRatePerBottle)}</td>
                      <td className="py-2.5 px-4">{o.reason} <span className="text-[10px] font-mono text-slate-500">({o.authorizedBy})</span></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // MODE 3: Wholesale Sales Entry
  return (
    <div id="liquor-wholesale-sales-view" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-5 h-5 text-emerald-700" />
            <span>Wholesale Sales Billing</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Select a wholesale party to auto-load contracted rate cards. Overrides require authorization & reason without altering master rates.
          </p>
        </div>
        <button type="button" onClick={() => onNavigate("liquor_sales_bills")} className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-xs font-semibold cursor-pointer">
          View All Sales Bills
        </button>
      </div>

      {banner && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> {banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handlePostWholesaleSale} className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Wholesale Party *</label>
            <select
              id="lq-whs-party"
              required
              value={salePartyId}
              onChange={e => {
                const pid = e.target.value;
                setSalePartyId(pid);
                setSaleLines(prev =>
                  prev.map(line => {
                    const resolved = resolveLocalRate(pid, line.productId);
                    const rate = line.rateUnit === "case" ? resolved.caseRate : resolved.bottleRate;
                    return {
                      ...line,
                      standardRatePerBottle: resolved.bottleRate,
                      appliedRate: rate,
                      rateSource: resolved.source,
                      overrideReason: ""
                    };
                  })
                );
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
            >
              <option value="">Select Wholesale Party...</option>
              {wholesaleParties.filter(w => w.isActive).map(w => (
                <option key={w.id} value={w.id}>{w.name} ({w.partyCode})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Sale Date</label>
            <input id="lq-whs-date" type="date" required value={saleDate} onChange={e => setSaleDate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Notes</label>
            <input type="text" value={saleNotes} onChange={e => setSaleNotes(e.target.value)} placeholder="Transport pass / permit notes..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-700">Wholesale Bill Items</span>
            <button
              type="button"
              onClick={() => setSaleLines([...saleLines, buildInitialSaleLine(salePartyId, products[0]?.id || "")])}
              className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Product
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 text-[11px] uppercase bg-slate-50/50">
                  <th className="py-2.5 px-3 min-w-[230px]">Product (Stock)</th>
                  <th className="py-2.5 px-2 text-right w-20">Cases</th>
                  <th className="py-2.5 px-2 text-right w-20">Loose</th>
                  <th className="py-2.5 px-2 text-right w-20">Btl</th>
                  <th className="py-2.5 px-2 w-24">Unit</th>
                  <th className="py-2.5 px-2 text-right w-28">Rate (₹)</th>
                  <th className="py-2.5 px-2 min-w-[160px]">Rate Source / Override Reason</th>
                  <th className="py-2.5 px-3 text-right">Line Total</th>
                  <th className="py-2.5 px-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salePreview.lines.map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3">
                      <select
                        value={row.productId}
                        onChange={e => {
                          const next = [...saleLines];
                          next[idx] = buildInitialSaleLine(salePartyId, e.target.value);
                          setSaleLines(next);
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                      >
                        <option value="">Select Product...</option>
                        {products.filter(p => p.isActive).map(p => (
                          <option key={p.id} value={p.id}>{p.brandName} {p.productName} ({p.sizeLabel} • Avail: {p.stockBottles} Btl)</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-2">
                      <input type="number" min={0} value={row.cases} onChange={e => { const n = [...saleLines]; n[idx] = { ...n[idx], cases: Math.max(0, Number(e.target.value) || 0) }; setSaleLines(n); }} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono" />
                    </td>
                    <td className="py-2 px-2">
                      <input type="number" min={0} value={row.looseBottles} onChange={e => { const n = [...saleLines]; n[idx] = { ...n[idx], looseBottles: Math.max(0, Number(e.target.value) || 0) }; setSaleLines(n); }} className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono" />
                    </td>
                    <td className="py-2 px-2 text-right font-mono font-bold">{row.totalBottles}</td>
                    <td className="py-2 px-2">
                      <select
                        value={row.rateUnit}
                        onChange={e => {
                          const u = e.target.value === "case" ? "case" : "bottle";
                          const resolved = resolveLocalRate(salePartyId, row.productId);
                          const n = [...saleLines];
                          n[idx] = { ...n[idx], rateUnit: u, appliedRate: u === "case" ? resolved.caseRate : resolved.bottleRate };
                          setSaleLines(n);
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="bottle">Per Btl</option>
                        <option value="case">Per Case</option>
                      </select>
                    </td>
                    <td className="py-2 px-2">
                      <input
                        id={`lq-whs-rate-${idx}`}
                        type="number"
                        step="0.01"
                        min={0}
                        disabled={!canOverrideRates}
                        value={row.appliedRate}
                        onChange={e => {
                          const n = [...saleLines];
                          n[idx] = { ...n[idx], appliedRate: Math.max(0, Number(e.target.value) || 0) };
                          setSaleLines(n);
                        }}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono disabled:bg-slate-100"
                      />
                    </td>
                    <td className="py-2 px-2">
                      {row.isOverridden ? (
                        <input
                          id={`lq-whs-override-reason-${idx}`}
                          type="text"
                          required
                          value={row.overrideReason}
                          onChange={e => {
                            const n = [...saleLines];
                            n[idx] = { ...n[idx], overrideReason: e.target.value };
                            setSaleLines(n);
                          }}
                          placeholder="Mandatory override reason..."
                          className="w-full px-2 py-1.5 border border-amber-400 bg-amber-50 rounded-lg text-[11px]"
                        />
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-600">
                          {!canOverrideRates && <Lock className="w-3 h-3 text-slate-400" />}
                          {row.rateSource === "party_rate_card" ? "Contracted Rate Card" : "Master Wholesale Rate"}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold">{formatMoney(row.lineTotal)}</td>
                    <td className="py-2 px-2 text-right">
                      {saleLines.length > 1 && (
                        <button type="button" onClick={() => setSaleLines(saleLines.filter((_, i) => i !== idx))} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-4 items-end text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Other Charges (₹)</label>
            <input type="number" step="0.01" min={0} value={otherCharges} onChange={e => setOtherCharges(Math.max(0, Number(e.target.value) || 0))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Payment Mode</label>
            <select value={salePaymentMode} onChange={e => setSalePaymentMode(e.target.value as any)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
              <option value="credit">Credit (Party Ledger)</option>
              <option value="bank">Bank / NEFT</option>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="card">Card</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">Paid Amount (₹)</label>
            <input id="lq-whs-paid" type="number" step="0.01" min={0} max={salePreview.totalAmount} value={salePaidAmount} onChange={e => setSalePaidAmount(Math.max(0, Number(e.target.value) || 0))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
          </div>
          <div className="space-y-1.5 text-right">
            <div className="font-mono text-xs text-slate-600">Total Bottles: <strong>{salePreview.totalBottles}</strong></div>
            <div className="font-mono text-lg font-black text-slate-900">Net Total: {formatMoney(salePreview.totalAmount)}</div>
            {salesPermissions?.create !== false && (
              <button id="lq-whs-submit-btn" type="submit" disabled={savingSale || salePreview.totalBottles <= 0 || !salePartyId} className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-lg font-bold uppercase tracking-wider cursor-pointer">
                {savingSale ? "Posting Bill..." : "Post Wholesale Bill"}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
