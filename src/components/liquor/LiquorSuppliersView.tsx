/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Truck, Plus, Edit3, BookOpen, IndianRupee, X, CheckCircle2, AlertCircle } from "lucide-react";
import {
  INDIAN_STATES,
  LiquorPayment,
  LiquorPurchase,
  LiquorReturn,
  LiquorSupplier,
  ModulePermissions
} from "../../types.js";
import { formatMoney, liquorFetch, todayIso } from "./liquorApi";

interface LiquorSuppliersViewProps {
  suppliers: LiquorSupplier[];
  purchases: LiquorPurchase[];
  token: string;
  permissions?: ModulePermissions;
  onRefresh: () => Promise<void>;
}

export default function LiquorSuppliersView({
  suppliers,
  purchases,
  token,
  permissions,
  onRefresh
}: LiquorSuppliersViewProps) {
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<LiquorSupplier | null>(null);
  const [ledgerData, setLedgerData] = useState<{
    supplier: LiquorSupplier;
    purchases: LiquorPurchase[];
    payments: LiquorPayment[];
    returns: LiquorReturn[];
  } | null>(null);
  const [paymentModalSupplier, setPaymentModalSupplier] = useState<LiquorSupplier | null>(null);
  const [payForm, setPayForm] = useState({
    amount: "",
    paymentDate: todayIso(),
    paymentMode: "bank",
    billId: "",
    referenceNo: "",
    notes: ""
  });
  const [banner, setBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    supplierCode: "",
    name: "",
    contactPerson: "",
    mobile: "",
    address: "",
    state: "Maharashtra",
    gstin: "",
    openingBalance: 0,
    paymentTerms: "7 Days Credit",
    notes: "",
    isActive: true
  });

  const openNew = () => {
    setEditing(null);
    setForm({
      supplierCode: "",
      name: "",
      contactPerson: "",
      mobile: "",
      address: "",
      state: "Maharashtra",
      gstin: "",
      openingBalance: 0,
      paymentTerms: "7 Days Credit",
      notes: "",
      isActive: true
    });
    setErrorMsg(null);
    setFormOpen(true);
  };

  const openEdit = (s: LiquorSupplier) => {
    setEditing(s);
    setForm({
      supplierCode: s.supplierCode,
      name: s.name,
      contactPerson: s.contactPerson,
      mobile: s.mobile,
      address: s.address,
      state: s.state,
      gstin: s.gstin || "",
      openingBalance: s.openingBalance,
      paymentTerms: s.paymentTerms || "",
      notes: s.notes || "",
      isActive: s.isActive
    });
    setErrorMsg(null);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      if (editing) {
        await liquorFetch(`/suppliers/${encodeURIComponent(editing.id)}`, token, {
          method: "PUT",
          body: JSON.stringify(form)
        });
        setBanner(`Updated supplier ${form.name}`);
      } else {
        await liquorFetch("/suppliers", token, {
          method: "POST",
          body: JSON.stringify(form)
        });
        setBanner(`Added supplier ${form.name}`);
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save supplier.");
    }
  };

  const openLedger = async (s: LiquorSupplier) => {
    try {
      const res = await liquorFetch(`/suppliers/${encodeURIComponent(s.id)}/ledger`, token);
      setLedgerData(res);
    } catch (err: any) {
      setBanner(err?.message || "Failed to load supplier ledger.");
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalSupplier) return;
    setErrorMsg(null);
    try {
      await liquorFetch("/payments", token, {
        method: "POST",
        body: JSON.stringify({
          direction: "pay_supplier",
          partyId: paymentModalSupplier.id,
          billId: payForm.billId || undefined,
          paymentDate: payForm.paymentDate,
          amount: Number(payForm.amount),
          paymentMode: payForm.paymentMode,
          referenceNo: payForm.referenceNo,
          notes: payForm.notes
        })
      });
      setBanner(`Recorded payment of ${formatMoney(Number(payForm.amount))} to ${paymentModalSupplier.name}`);
      setPaymentModalSupplier(null);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to record supplier payment.");
    }
  };

  const filtered = suppliers.filter(s => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${s.name} ${s.supplierCode} ${s.contactPerson} ${s.mobile} ${s.gstin || ""}`.toLowerCase().includes(q);
  });

  return (
    <div id="liquor-suppliers-view" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Truck className="w-5 h-5 text-emerald-700" />
            <span>Liquor Suppliers & Distributors</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage breweries, wholesalers, purchase history, supplier payments, ledgers, and purchase returns. GSTIN is optional.
          </p>
        </div>

        {permissions?.create !== false && (
          <button
            id="lq-add-supplier-btn"
            type="button"
            onClick={openNew}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Supplier</span>
          </button>
        )}
      </div>

      {banner && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> {banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search supplier name, code, mobile, or GSTIN..."
          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                <th className="py-3 px-4">Code & Supplier Name</th>
                <th className="py-3 px-3">Contact & Mobile</th>
                <th className="py-3 px-3">GSTIN / Terms</th>
                <th className="py-3 px-3 text-right">Total Purchases</th>
                <th className="py-3 px-3 text-right">Outstanding Payable</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">No suppliers registered yet.</td>
                </tr>
              ) : (
                filtered.map(s => {
                  const supPur = purchases.filter(p => p.supplierId === s.id && p.status === "posted");
                  const purSum = supPur.reduce((sum, p) => sum + p.totalPurchaseAmount, 0);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{s.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{s.supplierCode} • {s.state}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div>{s.contactPerson || "—"}</div>
                        <div className="font-mono text-[11px] text-slate-500">{s.mobile || "—"}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-mono text-[11px]">{s.gstin || "Unregistered (No GSTIN)"}</div>
                        <div className="text-[11px] text-slate-500">{s.paymentTerms || "—"}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        <div className="font-semibold text-slate-800">{formatMoney(purSum)}</div>
                        <div className="text-[10px] text-slate-400">{supPur.length} Bills</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-rose-700">
                        {formatMoney(s.currentBalance)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openLedger(s)}
                            className="px-2.5 py-1 border border-slate-200 rounded-lg text-[11px] font-semibold hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <BookOpen className="w-3 h-3" />
                            <span>Ledger</span>
                          </button>
                          {permissions?.update !== false && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setErrorMsg(null);
                                  setPayForm({ amount: String(Math.max(0, s.currentBalance)), paymentDate: todayIso(), paymentMode: "bank", billId: "", referenceNo: "", notes: "" });
                                  setPaymentModalSupplier(s);
                                }}
                                className="px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-[11px] font-semibold hover:bg-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <IndianRupee className="w-3 h-3" />
                                <span>Pay</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEdit(s)}
                                className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                                title="Edit Supplier"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-slate-600" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Supplier Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">{editing ? "Edit Supplier" : "Add Liquor Supplier"}</h3>
              <button type="button" onClick={() => setFormOpen(false)} className="cursor-pointer"><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3 text-xs">
              {errorMsg && <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg font-semibold flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {errorMsg}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Supplier Name *</label>
                  <input id="lq-sup-name" type="text" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Supplier Code</label>
                  <input type="text" value={form.supplierCode} onChange={e => setForm({ ...form, supplierCode: e.target.value })} placeholder="Auto-generated if blank" className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Contact Person</label>
                  <input type="text" value={form.contactPerson} onChange={e => setForm({ ...form, contactPerson: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mobile Number</label>
                  <input type="text" value={form.mobile} onChange={e => setForm({ ...form, mobile: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">GSTIN (Optional)</label>
                  <input type="text" maxLength={15} value={form.gstin} onChange={e => setForm({ ...form, gstin: e.target.value.toUpperCase() })} placeholder="Optional" className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">State</label>
                  <select value={form.state} onChange={e => setForm({ ...form, state: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    {INDIAN_STATES.map(st => <option key={st} value={st}>{st}</option>)}
                  </select>
                </div>
                {!editing && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Opening Payable Balance (₹)</label>
                    <input type="number" step="0.01" value={form.openingBalance} onChange={e => setForm({ ...form, openingBalance: Number(e.target.value) || 0 })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                  </div>
                )}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Payment Terms</label>
                  <input type="text" value={form.paymentTerms} onChange={e => setForm({ ...form, paymentTerms: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Address</label>
                <input type="text" value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Notes</label>
                <input type="text" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 border border-slate-300 rounded-lg font-semibold cursor-pointer">Cancel</button>
                <button id="lq-sup-save-btn" type="submit" className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold cursor-pointer">Save Supplier</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Supplier Payment Modal */}
      {paymentModalSupplier && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Record Supplier Payment — {paymentModalSupplier.name}</h3>
              <button type="button" onClick={() => setPaymentModalSupplier(null)} className="cursor-pointer"><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <form onSubmit={handleRecordPayment} className="p-5 space-y-3 text-xs">
              {errorMsg && <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg font-semibold">{errorMsg}</div>}
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 font-mono">
                Current Payable Balance: <strong>{formatMoney(paymentModalSupplier.currentBalance)}</strong>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Amount Paid (₹) *</label>
                  <input type="number" step="0.01" min="0.01" required value={payForm.amount} onChange={e => setPayForm({ ...payForm, amount: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Payment Date</label>
                  <input type="date" required value={payForm.paymentDate} onChange={e => setPayForm({ ...payForm, paymentDate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mode</label>
                  <select value={payForm.paymentMode} onChange={e => setPayForm({ ...payForm, paymentMode: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                    <option value="bank">Bank / NEFT / RTGS</option>
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Reference / UTR No</label>
                  <input type="text" value={payForm.referenceNo} onChange={e => setPayForm({ ...payForm, referenceNo: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Against Purchase Bill (Optional)</label>
                <select value={payForm.billId} onChange={e => setPayForm({ ...payForm, billId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                  <option value="">On-Account / General Balance</option>
                  {purchases.filter(p => p.supplierId === paymentModalSupplier.id && p.status === "posted" && p.outstandingAmount > 0).map(p => (
                    <option key={p.id} value={p.id}>
                      {p.purchaseNumber} ({p.supplierInvoiceNo}) — Due: {formatMoney(p.outstandingAmount)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Notes</label>
                <input type="text" value={payForm.notes} onChange={e => setPayForm({ ...payForm, notes: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setPaymentModalSupplier(null)} className="px-4 py-2 border border-slate-300 rounded-lg font-semibold cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold cursor-pointer">Save Payment</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Ledger Modal */}
      {ledgerData && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Supplier Ledger — {ledgerData.supplier.name}</h3>
                <p className="text-[11px] font-mono text-slate-500">
                  Opening: {formatMoney(ledgerData.supplier.openingBalance)} • Current Payable: <strong className="text-rose-700">{formatMoney(ledgerData.supplier.currentBalance)}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setLedgerData(null)} className="cursor-pointer"><X className="w-4 h-4 text-slate-500" /></button>
            </div>
            <div className="p-5 space-y-5 text-xs">
              <div>
                <h4 className="font-bold text-slate-800 uppercase text-[11px] mb-2">Purchase History ({ledgerData.purchases.length})</h4>
                <table className="w-full border border-slate-200 text-[11px]">
                  <thead><tr className="bg-slate-50 border-b"><th className="p-2 text-left">Purchase #</th><th className="p-2 text-left">Supplier Inv</th><th className="p-2 text-left">Date</th><th className="p-2 text-right">Amount</th><th className="p-2 text-right">Due</th><th className="p-2 text-center">Status</th></tr></thead>
                  <tbody className="divide-y">
                    {ledgerData.purchases.map(p => (
                      <tr key={p.id}>
                        <td className="p-2 font-mono font-bold">{p.purchaseNumber}</td>
                        <td className="p-2 font-mono">{p.supplierInvoiceNo}</td>
                        <td className="p-2 font-mono">{p.purchaseDate}</td>
                        <td className="p-2 text-right font-mono">{formatMoney(p.totalPurchaseAmount)}</td>
                        <td className="p-2 text-right font-mono">{formatMoney(p.outstandingAmount)}</td>
                        <td className="p-2 text-center uppercase">{p.status}</td>
                      </tr>
                    ))}
                    {ledgerData.purchases.length === 0 && <tr><td colSpan={6} className="p-4 text-center text-slate-400">No purchases yet.</td></tr>}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h4 className="font-bold text-slate-800 uppercase text-[11px] mb-2">Payments Made ({ledgerData.payments.length})</h4>
                  <table className="w-full border border-slate-200 text-[11px]">
                    <thead><tr className="bg-slate-50 border-b"><th className="p-2 text-left">Voucher</th><th className="p-2 text-left">Date</th><th className="p-2 text-left">Mode</th><th className="p-2 text-right">Amount</th></tr></thead>
                    <tbody className="divide-y">
                      {ledgerData.payments.map(pay => (
                        <tr key={pay.id}><td className="p-2 font-mono">{pay.paymentNumber}</td><td className="p-2 font-mono">{pay.paymentDate}</td><td className="p-2 uppercase">{pay.paymentMode}</td><td className="p-2 text-right font-mono font-bold text-emerald-700">{formatMoney(pay.amount)}</td></tr>
                      ))}
                      {ledgerData.payments.length === 0 && <tr><td colSpan={4} className="p-4 text-center text-slate-400">No payments recorded.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <div>
                  <h4 className="font-bold text-slate-800 uppercase text-[11px] mb-2">Purchase Returns ({ledgerData.returns.length})</h4>
                  <table className="w-full border border-slate-200 text-[11px]">
                    <thead><tr className="bg-slate-50 border-b"><th className="p-2 text-left">Return #</th><th className="p-2 text-left">Date</th><th className="p-2 text-right">Bottles</th><th className="p-2 text-right">Amount</th></tr></thead>
                    <tbody className="divide-y">
                      {ledgerData.returns.map(r => (
                        <tr key={r.id}><td className="p-2 font-mono">{r.returnNumber}</td><td className="p-2 font-mono">{r.returnDate}</td><td className="p-2 text-right font-mono">{r.totalBottles}</td><td className="p-2 text-right font-mono">{formatMoney(r.totalAmount)}</td></tr>
                      ))}
                      {ledgerData.returns.length === 0 && <tr><td colSpan={4} className="p-4 text-center text-slate-400">No purchase returns.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
