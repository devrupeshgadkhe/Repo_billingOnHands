/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { Printer, X, FileDown } from "lucide-react";
import { BusinessProfile } from "../../types.js";
import { LiquorPrintPayload, formatMoney, formatCaseBottles, formatSummaryLabel, formatSummaryValue } from "./liquorApi";

interface LiquorPrintModalProps {
  payload: LiquorPrintPayload;
  business: BusinessProfile;
  exciseLicenseNo?: string;
  onClose: () => void;
}

export default function LiquorPrintModal({
  payload,
  business,
  exciseLicenseNo,
  onClose
}: LiquorPrintModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handlePrint = async () => {
    const electronAPI = (window as any).electronAPI;
    if (electronAPI?.print) {
      await electronAPI.print();
    } else {
      window.print();
    }
  };

  const titleMap: Record<LiquorPrintPayload["kind"], string> = {
    purchase: "Purchase Bill / Inward Voucher",
    wholesale: "Wholesale Sale Bill",
    counter: "Counter Sale Receipt",
    closing: "Daily Closing End-of-Day Statement",
    report: "Business Report Statement"
  };

  const modalContent = (
    <div id="liquor-print-portal" className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-6 overflow-y-auto print:static print:bg-white print:p-0 print:block">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden print:max-w-none print:max-h-none print:shadow-none print:border-0 print:rounded-none">
        {/* Modal Toolbar */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0 print:hidden">
          <div>
            <h3 className="text-sm font-bold tracking-tight">{titleMap[payload.kind]}</h3>
            <p className="text-[11px] text-slate-300">Print or save as PDF via your system print dialog</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 hover:bg-slate-800 text-slate-300 hover:text-white rounded-lg cursor-pointer transition"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Canvas */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-8 text-slate-900 text-xs print:overflow-visible print:p-2">
          {/* Store Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
            <div>
              <h1 className="text-lg font-black uppercase tracking-tight text-slate-900">
                {business.name || "Liquor & Wine Shop"}
              </h1>
              {business.address && <p className="text-slate-600 mt-0.5">{business.address}</p>}
              <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-slate-700 mt-1 font-mono">
                {business.phone && <span>Phone: {business.phone}</span>}
                {business.gstin && <span>GSTIN: {business.gstin}</span>}
                {(exciseLicenseNo || business.exciseLicenseNo) && (
                  <span>Excise Lic: {exciseLicenseNo || business.exciseLicenseNo}</span>
                )}
              </div>
            </div>
            <div className="text-left sm:text-right">
              <div className="inline-block px-3 py-1 bg-slate-900 text-white text-[11px] font-bold uppercase tracking-wider rounded">
                {titleMap[payload.kind]}
              </div>
              <p className="text-[11px] text-slate-500 mt-1 font-mono">
                Printed: {new Date().toLocaleString("en-IN")}
              </p>
            </div>
          </div>

          {/* PURCHASE BILL */}
          {payload.kind === "purchase" && (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Supplier Details</div>
                  <div className="font-bold text-sm text-slate-900">{payload.purchase.supplierName}</div>
                  {payload.supplier?.address && <div className="text-slate-600">{payload.supplier.address}</div>}
                  <div className="font-mono text-[11px] text-slate-700">
                    {payload.supplier?.mobile && `Tel: ${payload.supplier.mobile} `}
                    {payload.supplier?.gstin && `• GSTIN: ${payload.supplier.gstin}`}
                  </div>
                </div>
                <div className="space-y-1 sm:text-right font-mono text-[11px]">
                  <div><span className="text-slate-500 font-sans">Purchase No:</span> <strong>{payload.purchase.purchaseNumber}</strong></div>
                  <div><span className="text-slate-500 font-sans">Supplier Invoice:</span> <strong>{payload.purchase.supplierInvoiceNo}</strong> ({payload.purchase.supplierInvoiceDate})</div>
                  <div><span className="text-slate-500 font-sans">Purchase Date:</span> {payload.purchase.purchaseDate}</div>
                  <div><span className="text-slate-500 font-sans">Status:</span> <strong className="uppercase">{payload.purchase.status}</strong> • Payment: <strong className="uppercase">{payload.purchase.paymentStatus}</strong></div>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300 text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Brand / Product</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Size</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Qty (Cs / Loose)</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Total Btl</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Rate</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Alloc Exp</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Landed/Btl</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.purchase.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="border border-slate-300 px-2 py-1.5 font-semibold">{it.brandName} {it.productName}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center">{it.sizeLabel}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">{it.cases} Cs + {it.looseBottles} Btl</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold">{it.totalBottles}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">{formatMoney(it.purchaseRate)}/{it.rateUnit === "case" ? "Cs" : "Btl"}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">{formatMoney(it.allocatedExpense)}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-semibold">{formatMoney(it.landedCostPerBottle)}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold">{formatMoney(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="text-[11px] text-slate-600 space-y-1">
                  <div><strong>Allocation Basis:</strong> {payload.purchase.allocationBasis} • <strong>TCS in Landed Cost:</strong> {payload.purchase.tcsIncludedInLandedCost ? "Yes" : "No"}</div>
                  {payload.purchase.notes && <div><strong>Notes:</strong> {payload.purchase.notes}</div>}
                  <div><strong>Created By:</strong> {payload.purchase.createdBy}</div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 font-mono text-[11px]">
                  <div className="flex justify-between"><span>Basic Amount:</span><span>{formatMoney(payload.purchase.basicAmount)}</span></div>
                  <div className="flex justify-between"><span>Discount:</span><span>-{formatMoney(payload.purchase.discountTotal)}</span></div>
                  <div className="flex justify-between"><span>Tax Amount:</span><span>{formatMoney(payload.purchase.taxTotal)}</span></div>
                  <div className="flex justify-between"><span>TCS Amount:</span><span>{formatMoney(payload.purchase.tcsAmount)}</span></div>
                  <div className="flex justify-between"><span>Freight & Hamali:</span><span>{formatMoney(payload.purchase.freightAmount + payload.purchase.hamaliAmount)}</span></div>
                  <div className="flex justify-between"><span>Other & Addl. Charges:</span><span>{formatMoney(payload.purchase.otherExpenses + payload.purchase.additionalCharges)}</span></div>
                  <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-black"><span>Total Purchase:</span><span>{formatMoney(payload.purchase.totalPurchaseAmount)}</span></div>
                  <div className="flex justify-between text-emerald-700"><span>Paid ({payload.purchase.paymentMode.toUpperCase()}):</span><span>{formatMoney(payload.purchase.paidAmount)}</span></div>
                  <div className="flex justify-between text-rose-700 font-bold"><span>Outstanding:</span><span>{formatMoney(payload.purchase.outstandingAmount)}</span></div>
                </div>
              </div>
            </div>
          )}

          {/* WHOLESALE SALE BILL */}
          {payload.kind === "wholesale" && (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Wholesale Party</div>
                  <div className="font-bold text-sm text-slate-900">{payload.sale.wholesalePartyName}</div>
                  {payload.party?.address && <div className="text-slate-600">{payload.party.address}</div>}
                  <div className="font-mono text-[11px] text-slate-700">
                    {payload.party?.licenseNo && `Permit/Lic: ${payload.party.licenseNo} `}
                    {payload.sale.partyGstin && `• GSTIN: ${payload.sale.partyGstin}`}
                  </div>
                </div>
                <div className="space-y-1 sm:text-right font-mono text-[11px]">
                  <div><span className="text-slate-500 font-sans">Bill No:</span> <strong>{payload.sale.billNumber}</strong></div>
                  <div><span className="text-slate-500 font-sans">Bill Date:</span> {payload.sale.saleDate}</div>
                  <div><span className="text-slate-500 font-sans">Status:</span> <strong className="uppercase">{payload.sale.status}</strong> • Payment: <strong className="uppercase">{payload.sale.paymentStatus}</strong></div>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300 text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Brand / Product</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Size</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Qty (Cs / Loose)</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Total Btl</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Applied Rate/Btl</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Discount</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Tax</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.sale.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="border border-slate-300 px-2 py-1.5 font-semibold">
                        {it.brandName} {it.productName}
                        {it.rateOverridden && <span className="block text-[10px] text-amber-700 font-normal">Rate Override: {it.overrideReason}</span>}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center">{it.sizeLabel}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">{it.cases} Cs + {it.looseBottles} Btl</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold">{it.totalBottles}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">{formatMoney(it.appliedRatePerBottle)}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">{formatMoney(it.discountAmount)}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">{formatMoney(it.taxAmount)}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold">{formatMoney(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-full sm:w-80 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 font-mono text-[11px]">
                  <div className="flex justify-between"><span>Subtotal:</span><span>{formatMoney(payload.sale.subtotal)}</span></div>
                  <div className="flex justify-between"><span>Discount:</span><span>-{formatMoney(payload.sale.discountTotal)}</span></div>
                  <div className="flex justify-between"><span>Tax:</span><span>{formatMoney(payload.sale.taxTotal)}</span></div>
                  <div className="flex justify-between"><span>Other Charges:</span><span>{formatMoney(payload.sale.otherCharges)}</span></div>
                  <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-black"><span>Net Bill Total:</span><span>{formatMoney(payload.sale.totalAmount)}</span></div>
                  <div className="flex justify-between text-emerald-700"><span>Paid ({payload.sale.paymentMode.toUpperCase()}):</span><span>{formatMoney(payload.sale.paidAmount)}</span></div>
                  <div className="flex justify-between text-rose-700 font-bold"><span>Outstanding:</span><span>{formatMoney(payload.sale.outstandingAmount)}</span></div>
                </div>
              </div>
            </div>
          )}

          {/* COUNTER SALE RECEIPT */}
          {payload.kind === "counter" && (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap justify-between gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200 font-mono text-[11px]">
                <div>
                  <div><strong>Receipt No:</strong> {payload.sale.receiptNumber}</div>
                  <div><strong>Entry Type:</strong> {payload.sale.entryType === "formal_bill" ? "Formal Counter Bill" : "Daily Aggregate Entry"}</div>
                </div>
                <div className="text-right">
                  <div><strong>Date:</strong> {payload.sale.saleDate}</div>
                  <div><strong>Shift:</strong> {payload.sale.shiftLabel}</div>
                  {payload.sale.customerName && <div><strong>Customer:</strong> {payload.sale.customerName}</div>}
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300 text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Brand / Product</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-center">Size</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Bottles</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Rate/Btl</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Discount</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.sale.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="border border-slate-300 px-2 py-1.5 font-semibold">{it.brandName} {it.productName}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center">{it.sizeLabel}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold">{it.quantityBottles}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">{formatMoney(it.ratePerBottle)}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono">{formatMoney(it.discountAmount)}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold">{formatMoney(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-full sm:w-80 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 font-mono text-[11px]">
                  <div className="flex justify-between"><span>Total Bottles:</span><span>{payload.sale.totalBottles} Btl</span></div>
                  <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-black"><span>Total Amount:</span><span>{formatMoney(payload.sale.totalAmount)}</span></div>
                  <div className="flex justify-between"><span>Cash:</span><span>{formatMoney(payload.sale.cashAmount)}</span></div>
                  <div className="flex justify-between"><span>UPI:</span><span>{formatMoney(payload.sale.upiAmount)}</span></div>
                  <div className="flex justify-between"><span>Bank Transfer:</span><span>{formatMoney(payload.sale.bankAmount)}</span></div>
                  <div className="flex justify-between"><span>Card:</span><span>{formatMoney(payload.sale.cardAmount)}</span></div>
                </div>
              </div>
            </div>
          )}

          {/* DAILY CLOSING EOD STATEMENT */}
          {payload.kind === "closing" && (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200 font-mono text-[11px]">
                <div><span className="text-slate-500 block font-sans">Closing No</span><strong>{payload.closing.closingNumber}</strong></div>
                <div><span className="text-slate-500 block font-sans">Closing Date</span><strong>{payload.closing.closingDate}</strong></div>
                <div><span className="text-slate-500 block font-sans">Cutoff Time</span><strong>{payload.closing.cutoffTime}</strong></div>
                <div><span className="text-slate-500 block font-sans">Status</span><strong className="uppercase">{payload.closing.status}</strong></div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-[11px]">
                <div className="border border-slate-200 rounded-lg p-2.5"><span className="text-slate-500 font-sans block">Total Sales</span><strong className="text-sm">{formatMoney(payload.closing.totalSales)}</strong></div>
                <div className="border border-slate-200 rounded-lg p-2.5"><span className="text-slate-500 font-sans block">Counter / Wholesale</span><strong>{formatMoney(payload.closing.counterSalesTotal)} / {formatMoney(payload.closing.wholesaleSalesTotal)}</strong></div>
                <div className="border border-slate-200 rounded-lg p-2.5"><span className="text-slate-500 font-sans block">Purchases / TCS</span><strong>{formatMoney(payload.closing.purchaseTotal)} / {formatMoney(payload.closing.tcsTotal)}</strong></div>
                <div className="border border-slate-200 rounded-lg p-2.5"><span className="text-slate-500 font-sans block">Net Profit</span><strong className="text-sm text-emerald-700">{formatMoney(payload.closing.netProfit)}</strong></div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[11px] bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>Cash: <strong>{formatMoney(payload.closing.cashTotal)}</strong></div>
                <div>UPI: <strong>{formatMoney(payload.closing.upiTotal)}</strong></div>
                <div>Bank: <strong>{formatMoney(payload.closing.bankTotal)}</strong></div>
                <div>Card: <strong>{formatMoney(payload.closing.cardTotal)}</strong></div>
                <div>Credit: <strong>{formatMoney(payload.closing.creditSalesTotal)}</strong></div>
              </div>

              <table className="w-full border-collapse border border-slate-300 text-[10.5px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="border border-slate-300 px-2 py-1.5 text-left">SKU / Brand</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Open</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Pur</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Whs</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Ctr</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Calc Close</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Physical</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Variance</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.closing.productSnapshots.map((s) => (
                    <tr key={s.productId}>
                      <td className="border border-slate-300 px-2 py-1">{s.brandName} {s.productName} ({s.sizeMl} ml)</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono">{s.openingBottles}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono">{s.purchaseBottles}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono">{s.wholesaleBottles}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono">{s.counterBottles}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono font-semibold">{formatCaseBottles(s.calculatedClosingBottles, s.bottlesPerCase)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right font-mono">{s.physicalClosingBottles}</td>
                      <td className={`border border-slate-300 px-2 py-1 text-right font-mono font-bold ${s.varianceBottles !== 0 ? "text-rose-700" : ""}`}>{s.varianceBottles}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* GENERIC REPORT PRINTOUT */}
          {payload.kind === "report" && (
            <div className="mt-4 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">{payload.report.title}</h2>
                <p className="text-slate-600 text-[11px]">{payload.report.subtitle}</p>
              </div>
              {payload.report.summary && Object.keys(payload.report.summary).length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {Object.entries(payload.report.summary).map(([sKey, sVal]) => (
                    <div key={sKey} className="border border-slate-200 rounded-lg p-2.5 bg-slate-50">
                      <div className="text-[10px] text-slate-500 uppercase">{formatSummaryLabel(sKey)}</div>
                      <div className="text-xs font-bold font-mono text-slate-900 mt-0.5">{formatSummaryValue(sKey, sVal)}</div>
                    </div>
                  ))}
                </div>
              )}
              <table className="w-full border-collapse border border-slate-300 text-[10.5px]">
                <thead>
                  <tr className="bg-slate-100">
                    {payload.report.columns.map(col => (
                      <th
                        key={col.key}
                        className={`border border-slate-300 px-2 py-1.5 ${
                          col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : "text-left"
                        }`}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {payload.report.rows.map((r, rIdx) => (
                    <tr key={rIdx}>
                      {payload.report.columns.map(col => (
                        <td
                          key={col.key}
                          className={`border border-slate-300 px-2 py-1 ${
                            col.align === "right" ? "text-right font-mono" : col.align === "center" ? "text-center" : "text-left"
                          }`}
                        >
                          {String(r[col.key] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
