/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  Building2,
  Plus,
  Trash2,
  Eye,
  Edit3,
  Printer,
  Download,
  XCircle,
  RotateCcw,
  Upload,
  CheckCircle2,
  AlertCircle,
  X
} from "lucide-react";
import {
  LiquorProduct,
  LiquorPurchase,
  LiquorSettings,
  LiquorSupplier,
  ModulePermissions
} from "../../types.js";
import { InvoiceUploadModal, ParsedInvoiceData } from "../InvoiceUploadModal.js";
import {
  LiquorPrintPayload,
  LiquorWorkspaceTab,
  downloadLiquorCsv,
  formatCaseBottles,
  formatMoney,
  liquorFetch,
  todayIso
} from "./liquorApi";

interface LiquorPurchasesViewProps {
  mode: "liquor_purchase_entry" | "liquor_purchase_bills" | "liquor_expenses_tcs";
  products: LiquorProduct[];
  suppliers: LiquorSupplier[];
  purchases: LiquorPurchase[];
  settings: LiquorSettings;
  token: string;
  permissions?: ModulePermissions;
  onRefresh: () => Promise<void>;
  onNavigate: (tab: LiquorWorkspaceTab) => void;
  onPrint: (payload: LiquorPrintPayload) => void;
}

interface DraftPurchaseLine {
  productId: string;
  cases: number;
  looseBottles: number;
  rateUnit: "case" | "bottle";
  purchaseRate: number;
  discountAmount: number;
  taxPercent: number;
  taxCreditable: boolean;
  taxComponents: Array<{ ruleId: string; ratePercent: number; taxCreditable: boolean }>;
}

const emptyLine = (products: LiquorProduct[]): DraftPurchaseLine => {
  const first = products.find(p => p.isActive) || products[0];
  return {
    productId: first?.id || "",
    cases: 1,
    looseBottles: 0,
    rateUnit: "case",
    purchaseRate: first ? Number((first.purchasePricePerBottle * first.bottlesPerCase).toFixed(2)) : 0,
    discountAmount: 0,
    taxPercent: 0,
    taxCreditable: false,
    taxComponents: []
  };
};

export default function LiquorPurchasesView({
  mode,
  products,
  suppliers,
  purchases,
  settings,
  token,
  permissions,
  onRefresh,
  onNavigate,
  onPrint
}: LiquorPurchasesViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSmartScanOpen, setIsSmartScanOpen] = useState(false);
  const [isSmartScanAvailable, setIsSmartScanAvailable] = useState(false);
  const [supplierId, setSupplierId] = useState<string>(suppliers[0]?.id || "");
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState("");
  const [supplierInvoiceDate, setSupplierInvoiceDate] = useState(todayIso());
  const [purchaseDate, setPurchaseDate] = useState(todayIso());
  const [lines, setLines] = useState<DraftPurchaseLine[]>(() => [emptyLine(products)]);
  const [tcsAmount, setTcsAmount] = useState(0);
  const [freightAmount, setFreightAmount] = useState(0);
  const [hamaliAmount, setHamaliAmount] = useState(0);
  const [otherExpenses, setOtherExpenses] = useState(0);
  const [additionalCharges, setAdditionalCharges] = useState(0);
  const [allocationBasis, setAllocationBasis] = useState<"quantity" | "value" | "equal">(settings.expenseAllocationBasis || "quantity");
  const [tcsIncluded, setTcsIncluded] = useState(Boolean(settings.tcsIncludedInLandedCost));
  const [paymentMode, setPaymentMode] = useState<"credit" | "cash" | "upi" | "bank" | "card">("credit");
  const [paidAmount, setPaidAmount] = useState(0);
  const [notes, setNotes] = useState("");
  const [attachmentName, setAttachmentName] = useState<string | undefined>(undefined);
  const [attachmentDataUrl, setAttachmentDataUrl] = useState<string | undefined>(undefined);

  // Listing filters
  const [search, setSearch] = useState("");
  const [filterSupplier, setFilterSupplier] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const [sortBy, setSortBy] = useState<"date_desc" | "date_asc" | "amount_desc" | "amount_asc">("date_desc");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  // Modals
  const [detailData, setDetailData] = useState<{ purchase: LiquorPurchase; stockMovements: any[]; auditLogs: any[] } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<LiquorPurchase | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [returnTarget, setReturnTarget] = useState<LiquorPurchase | null>(null);
  const [returnQuantities, setReturnQuantities] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState("");

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/ai/quota-status")
      .then(response => response.ok ? response.json() : null)
      .then(status => { if (active) setIsSmartScanAvailable(status?.available === true); })
      .catch(() => { if (active) setIsSmartScanAvailable(false); });
    return () => { active = false; };
  }, []);

  const handleSmartScanParsed = (data: ParsedInvoiceData) => {
    const clean = (value: unknown) => String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    const supplierGstin = clean(data.supplierGstin);
    const supplierName = clean(data.supplierName);
    const matchedSupplier = suppliers.find(s => supplierGstin && clean(s.gstin) === supplierGstin)
      || suppliers.find(s => supplierName && (clean(s.name).includes(supplierName) || supplierName.includes(clean(s.name))));
    setSupplierId(matchedSupplier?.id || "");
    setSupplierInvoiceNo(data.invoiceNumber || "");
    const invoiceDate = /^\d{4}-\d{2}-\d{2}$/.test(data.invoiceDate || "") ? data.invoiceDate : todayIso();
    setSupplierInvoiceDate(invoiceDate);
    setPurchaseDate(invoiceDate);

    const unmatched: string[] = [];
    const unconfiguredTaxes: string[] = [];
    const scannedLines: DraftPurchaseLine[] = (data.items || []).map(item => {
      const itemName = clean(item.name);
      const productLabel = (p: LiquorProduct) => p.brandName + " " + p.productName + " " + p.sizeLabel;
      const productBase = (p: LiquorProduct) => p.brandName + " " + p.productName;
      const product = products.find(p => clean(productLabel(p)) === itemName)
        || products.find(p => itemName && (clean(productBase(p)).includes(itemName) || itemName.includes(clean(productBase(p)))));
      if (!product) unmatched.push(item.name);
      const unit = String(item.unit || "").trim().toLowerCase();
      const rateUnit: "case" | "bottle" = /case|cs|carton|crate|box/.test(unit) ? "case" : "bottle";
      const quantity = Math.max(0, Number(item.quantity) || 0);
      const wholeQuantity = Math.floor(quantity);
      const cases = rateUnit === "case" ? wholeQuantity : 0;
      const looseBottles = rateUnit === "case" ? 0 : wholeQuantity;
      const taxRule = product && Number(item.gstRate) > 0 ? settings.taxRules.find(rule =>
        rule.enabled && rule.kind === "gst" && rule.appliesTo.includes("purchase")
        && (!rule.productTypes.length || rule.productTypes.some(type => clean(type) === clean(product.productType)))
        && Number(rule.ratePercent) === Number(item.gstRate)
        && invoiceDate >= rule.effectiveFrom && (!rule.effectiveTo || invoiceDate <= rule.effectiveTo)
      ) : undefined;
      if (Number(item.gstRate) > 0 && !taxRule) unconfiguredTaxes.push(item.name);
      return {
        productId: product?.id || "", cases, looseBottles, rateUnit,
        purchaseRate: Math.max(0, Number(item.rate) || 0),
        discountAmount: Math.max(0, Number(item.discount) || 0),
        taxPercent: 0, taxCreditable: false,
        taxComponents: taxRule ? [{ ruleId: taxRule.id, ratePercent: Number(item.gstRate), taxCreditable: false }] : []
      };
    });
    setLines(scannedLines.length ? scannedLines : [emptyLine(products)]);
    setTcsAmount(0);
    setPaidAmount(0);
    setPaymentMode("credit");
    const reviewNotes = [];
    if (unmatched.length) reviewNotes.push("match products: " + unmatched.join(", "));
    if (unconfiguredTaxes.length) reviewNotes.push("verify tax setup for: " + unconfiguredTaxes.join(", "));
    setErrorMsg(reviewNotes.length ? "Review required: " + reviewNotes.join(". ") + "." : null);
    setBanner("Smart Scan extracted " + scannedLines.length + " purchase line(s). Verify every field before posting.");
    setIsSmartScanOpen(false);
  };


  // Compute live preview of purchase totals & landed cost matching server computePurchaseTotals
  const preview = useMemo(() => {
    const prodMap = new Map(products.map(p => [p.id, p]));
    const computedLines = lines.map(row => {
      const prod = prodMap.get(row.productId);
      const bpc = prod?.bottlesPerCase || 12;
      const cases = Math.max(0, Math.floor(Number(row.cases) || 0));
      const loose = Math.max(0, Math.floor(Number(row.looseBottles) || 0));
      const totalBottles = cases * bpc + loose;
      const rate = Math.max(0, Number(row.purchaseRate) || 0);
      const effectiveBottleRate = row.rateUnit === "case" ? rate / bpc : rate;
      const lineGross = Number((totalBottles * effectiveBottleRate).toFixed(2));
      const discount = Math.min(lineGross, Math.max(0, Number(row.discountAmount) || 0));
      const taxable = Number((lineGross - discount).toFixed(2));
      const selectedTaxes = row.taxComponents.map(selection => ({
        selection,
        rule: settings.taxRules.find(rule => rule.id === selection.ruleId)
      })).filter(entry => Boolean(entry.rule));
      const legacyTaxAmount = row.taxComponents.length === 0
        ? Number(((taxable * (Number(row.taxPercent) || 0)) / 100).toFixed(2))
        : 0;
      const taxComponents = selectedTaxes.map(({ selection, rule }) => ({
        ...selection,
        name: rule!.name,
        kind: rule!.kind,
        amount: Number((rule!.priceInclusive ? taxable * selection.ratePercent / (100 + selection.ratePercent || 1) : taxable * selection.ratePercent / 100).toFixed(2)),
        priceInclusive: rule!.priceInclusive,
        collectFromBuyer: rule!.collectFromBuyer
      }));
      const taxAmount = Number((taxComponents.filter(component => component.kind !== "tcs").reduce((sum, component) => sum + component.amount, 0) + legacyTaxAmount).toFixed(2));
      const separatelyCollectedTaxAmount = Number((taxComponents.filter(component => component.collectFromBuyer && !component.priceInclusive).reduce((sum, component) => sum + component.amount, 0) + legacyTaxAmount).toFixed(2));
      const nonCreditableTaxAmount = Number((taxComponents.filter(component => component.kind !== "tcs" && !component.taxCreditable && !component.priceInclusive).reduce((sum, component) => sum + component.amount, 0) + (row.taxComponents.length === 0 && !row.taxCreditable ? legacyTaxAmount : 0)).toFixed(2));
      const lineNetAmount = Number((taxable + separatelyCollectedTaxAmount).toFixed(2));
      return {
        ...row,
        prod,
        bpc,
        totalBottles,
        effectiveBottleRate: Number(effectiveBottleRate.toFixed(4)),
        lineGross,
        discount,
        taxable,
        taxComponents,
        taxAmount,
        separatelyCollectedTaxAmount,
        nonCreditableTaxAmount,
        lineNetAmount
      };
    });

    const totalBottles = computedLines.reduce((s, l) => s + l.totalBottles, 0);
    const basicAmount = Number(computedLines.reduce((s, l) => s + l.lineGross, 0).toFixed(2));
    const discountTotal = Number(computedLines.reduce((s, l) => s + l.discount, 0).toFixed(2));
    const taxTotal = Number(computedLines.reduce((s, l) => s + l.taxAmount, 0).toFixed(2));
    const taxBreakdownMap = new Map<string, number>();
    computedLines.forEach(line => {
      const reportable = line.taxComponents.filter(component => component.kind !== "tcs");
      if (reportable.length) reportable.forEach(component => taxBreakdownMap.set(component.name, Number(((taxBreakdownMap.get(component.name) || 0) + component.amount).toFixed(2))));
      else if (line.taxAmount > 0) taxBreakdownMap.set("Legacy Tax", Number(((taxBreakdownMap.get("Legacy Tax") || 0) + line.taxAmount).toFixed(2)));
    });
    const taxBreakdown = [...taxBreakdownMap.entries()].map(([name, amount]) => ({ name, amount }));
    const componentTcsAmount = Number(computedLines.reduce((sum, line) => sum + line.taxComponents.filter(component => component.kind === "tcs").reduce((part, component) => part + component.amount, 0), 0).toFixed(2));
    const totalTcsAmount = Number(((Number(tcsAmount) || 0) + componentTcsAmount).toFixed(2));
    const netProductAmount = Number(computedLines.reduce((s, l) => s + l.lineNetAmount, 0).toFixed(2));
    const pool = Number(
      (
        (Number(freightAmount) || 0) +
        (Number(hamaliAmount) || 0) +
        (Number(otherExpenses) || 0) +
        (Number(additionalCharges) || 0) +
        (tcsIncluded ? totalTcsAmount : 0)
      ).toFixed(2)
    );
    const totalPurchaseAmount = Number(
      (
        netProductAmount +
        (Number(tcsAmount) || 0) +
        (Number(freightAmount) || 0) +
        (Number(hamaliAmount) || 0) +
        (Number(otherExpenses) || 0) +
        (Number(additionalCharges) || 0)
      ).toFixed(2)
    );

    const basisSum =
      allocationBasis === "quantity"
        ? totalBottles
        : allocationBasis === "value"
          ? computedLines.reduce((s, l) => s + l.lineNetAmount, 0)
          : computedLines.length;

    const withAlloc = computedLines.map(l => {
      const weight =
        allocationBasis === "quantity"
          ? l.totalBottles
          : allocationBasis === "value"
            ? l.lineNetAmount
            : 1;
      const alloc = basisSum > 0 ? Number(((pool * weight) / basisSum).toFixed(2)) : 0;
      const costBase = Number((l.taxable + l.nonCreditableTaxAmount).toFixed(2));
      const landedTotal = Number((costBase + alloc).toFixed(2));
      const landedPerBtl = l.totalBottles > 0 ? Number((landedTotal / l.totalBottles).toFixed(2)) : 0;
      return { ...l, alloc, landedTotal, landedPerBtl };
    });

    return {
      lines: withAlloc,
      totalBottles,
      basicAmount,
      discountTotal,
      taxTotal,
      taxBreakdown,
      totalTcsAmount,
      totalPurchaseAmount
    };
  }, [lines, products, settings.taxRules, tcsAmount, freightAmount, hamaliAmount, otherExpenses, additionalCharges, allocationBasis, tcsIncluded]);

  const resetForm = () => {
    setEditingId(null);
    setSupplierId(suppliers[0]?.id || "");
    setSupplierInvoiceNo("");
    setSupplierInvoiceDate(todayIso());
    setPurchaseDate(todayIso());
    setLines([emptyLine(products)]);
    setTcsAmount(0);
    setFreightAmount(0);
    setHamaliAmount(0);
    setOtherExpenses(0);
    setAdditionalCharges(0);
    setAllocationBasis(settings.expenseAllocationBasis || "quantity");
    setTcsIncluded(Boolean(settings.tcsIncludedInLandedCost));
    setPaymentMode("credit");
    setPaidAmount(0);
    setNotes("");
    setAttachmentName(undefined);
    setAttachmentDataUrl(undefined);
    setErrorMsg(null);
  };

  const loadPurchaseForEdit = (p: LiquorPurchase) => {
    setEditingId(p.id);
    setSupplierId(p.supplierId);
    setSupplierInvoiceNo(p.supplierInvoiceNo);
    setSupplierInvoiceDate(p.supplierInvoiceDate);
    setPurchaseDate(p.purchaseDate);
    setLines(
      p.items.map(it => ({
        productId: it.productId,
        cases: it.cases,
        looseBottles: it.looseBottles,
        rateUnit: it.rateUnit,
        purchaseRate: it.purchaseRate,
        discountAmount: it.discountAmount,
        taxPercent: it.taxPercent,
        taxCreditable: it.taxCreditable,
        taxComponents: (it.taxComponents || []).map(component => ({ ruleId: component.ruleId, ratePercent: component.ratePercent, taxCreditable: component.taxCreditable }))
      }))
    );
    setTcsAmount(p.tcsAmount);
    setFreightAmount(p.freightAmount);
    setHamaliAmount(p.hamaliAmount);
    setOtherExpenses(p.otherExpenses);
    setAdditionalCharges(p.additionalCharges);
    setAllocationBasis(p.allocationBasis);
    setTcsIncluded(p.tcsIncludedInLandedCost);
    setPaymentMode(p.paymentMode);
    setPaidAmount(p.paidAmount);
    setNotes(p.notes || "");
    setAttachmentName(p.attachmentName);
    setAttachmentDataUrl(p.attachmentDataUrl);
    setErrorMsg(null);
    onNavigate("liquor_purchase_entry");
  };

  const handleAttachmentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg("Attachment must be smaller than 5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachmentName(file.name);
      setAttachmentDataUrl(String(reader.result || ""));
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const payload = {
        supplierId,
        supplierInvoiceNo,
        supplierInvoiceDate,
        purchaseDate,
        items: lines,
        tcsAmount,
        freightAmount,
        hamaliAmount,
        otherExpenses,
        additionalCharges,
        allocationBasis,
        tcsIncludedInLandedCost: tcsIncluded,
        paymentMode,
        paidAmount,
        notes,
        attachmentName,
        attachmentDataUrl
      };
      if (editingId) {
        const res = await liquorFetch<{ purchase: LiquorPurchase }>(`/purchases/${encodeURIComponent(editingId)}`, token, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        setBanner(`Updated Purchase Bill ${res.purchase.purchaseNumber}`);
      } else {
        const res = await liquorFetch<{ purchase: LiquorPurchase }>("/purchases", token, {
          method: "POST",
          body: JSON.stringify(payload)
        });
        setBanner(`Posted Purchase Bill ${res.purchase.purchaseNumber} (+${res.purchase.totalBottles} Btl)`);
      }
      resetForm();
      await onRefresh();
      onNavigate("liquor_purchase_bills");
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to post purchase bill.");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenDetail = async (p: LiquorPurchase) => {
    try {
      const res = await liquorFetch(`/purchases/${encodeURIComponent(p.id)}`, token);
      setDetailData(res);
    } catch (err: any) {
      setBanner(err?.message || "Failed to load purchase details.");
    }
  };

  const handleCancelPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    try {
      await liquorFetch(`/purchases/${encodeURIComponent(cancelTarget.id)}/cancel`, token, {
        method: "POST",
        body: JSON.stringify({ reason: cancelReason })
      });
      setBanner(`Cancelled Purchase Bill ${cancelTarget.purchaseNumber}`);
      setCancelTarget(null);
      setCancelReason("");
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to cancel purchase bill.");
    }
  };

  const handlePurchaseReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    const returnItems = returnTarget.items
      .filter(it => (returnQuantities[it.productId] || 0) > 0)
      .map(it => ({
        productId: it.productId,
        quantityBottles: returnQuantities[it.productId],
        ratePerBottle: it.landedCostPerBottle
      }));
    if (returnItems.length === 0) {
      setErrorMsg("Enter at least 1 return bottle quantity.");
      return;
    }
    try {
      const res = await liquorFetch("/returns", token, {
        method: "POST",
        body: JSON.stringify({
          returnType: "purchase_return",
          returnDate: todayIso(),
          originalReferenceId: returnTarget.id,
          settlementMode: "adjust_ledger",
          reason: returnReason,
          items: returnItems
        })
      });
      setBanner(`Posted Purchase Return ${res.returnRecord.returnNumber}`);
      setReturnTarget(null);
      setReturnReason("");
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to post purchase return.");
    }
  };

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = purchases.filter(p => {
      if (filterSupplier && p.supplierId !== filterSupplier) return false;
      if (filterStatus && p.paymentStatus !== filterStatus) return false;
      if (filterFrom && p.purchaseDate < filterFrom) return false;
      if (filterTo && p.purchaseDate > filterTo) return false;
      if (q) {
        const hay = `${p.purchaseNumber} ${p.supplierInvoiceNo} ${p.supplierName} ${p.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      if (sortBy === "date_asc") return a.purchaseDate.localeCompare(b.purchaseDate);
      if (sortBy === "amount_desc") return b.totalPurchaseAmount - a.totalPurchaseAmount;
      if (sortBy === "amount_asc") return a.totalPurchaseAmount - b.totalPurchaseAmount;
      return b.purchaseDate.localeCompare(a.purchaseDate) || b.createdAt.localeCompare(a.createdAt);
    });
  }, [purchases, search, filterSupplier, filterStatus, filterFrom, filterTo, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredBills.length / PAGE_SIZE));
  const pagedBills = filteredBills.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Render Purchase Expenses & TCS Ledger Tab
  if (mode === "liquor_expenses_tcs") {
    const posted = purchases.filter(p => p.status === "posted");
    const totTcs = posted.reduce((s, p) => s + p.tcsAmount, 0);
    const totFreight = posted.reduce((s, p) => s + p.freightAmount, 0);
    const totHamali = posted.reduce((s, p) => s + p.hamaliAmount, 0);
    const totOther = posted.reduce((s, p) => s + p.otherExpenses + p.additionalCharges, 0);

    return (
      <div id="liquor-expenses-tcs-view" className="space-y-5">
        <div className="border-b border-slate-200 pb-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Purchase Expenses & TCS Register</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Complete tracking of Freight, Hamali, Other Purchase Expenses, Additional Charges & TCS across all inward bills.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("liquor_purchase_entry")}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer"
          >
            + New Purchase Entry
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Total Freight</div><div className="text-lg font-bold font-mono mt-1">{formatMoney(totFreight)}</div></div>
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Total Hamali / Loading</div><div className="text-lg font-bold font-mono mt-1">{formatMoney(totHamali)}</div></div>
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Other & Addl. Charges</div><div className="text-lg font-bold font-mono mt-1">{formatMoney(totOther)}</div></div>
          <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Total TCS Collected</div><div className="text-lg font-bold font-mono text-amber-700 mt-1">{formatMoney(totTcs)}</div></div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                  <th className="py-3 px-4">Purchase # / Supplier Inv</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Supplier</th>
                  <th className="py-3 px-3 text-right">Freight</th>
                  <th className="py-3 px-3 text-right">Hamali</th>
                  <th className="py-3 px-3 text-right">Other/Addl</th>
                  <th className="py-3 px-3 text-right">TCS</th>
                  <th className="py-3 px-3 text-center">Basis</th>
                  <th className="py-3 px-4 text-right">Bill Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {posted.length === 0 ? (
                  <tr><td colSpan={9} className="py-10 text-center text-slate-400">No posted purchase bills yet.</td></tr>
                ) : (
                  posted.map(p => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono font-bold">{p.purchaseNumber} <span className="font-normal text-slate-500">({p.supplierInvoiceNo})</span></td>
                      <td className="py-2.5 px-3 font-mono">{p.purchaseDate}</td>
                      <td className="py-2.5 px-3 font-medium">{p.supplierName}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatMoney(p.freightAmount)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatMoney(p.hamaliAmount)}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{formatMoney(p.otherExpenses + p.additionalCharges)}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-amber-800">{formatMoney(p.tcsAmount)}</td>
                      <td className="py-2.5 px-3 text-center uppercase text-[10px] font-mono">{p.allocationBasis}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold">{formatMoney(p.totalPurchaseAmount)}</td>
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

  // Render Purchase Entry Screen
  if (mode === "liquor_purchase_entry") {
    return (
      <div id="liquor-purchase-entry-view" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-5 h-5 text-emerald-700" />
              <span>{editingId ? "Edit Liquor Purchase Bill" : "New Liquor Purchase Entry"}</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter case and loose bottle quantities; stock posts in bottles cleanly and landed cost updates automatically.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isSmartScanAvailable && (
              <button type="button" onClick={() => setIsSmartScanOpen(true)} className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Smart Scan
              </button>
            )}
            {editingId && (
              <button type="button" onClick={resetForm} className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer">
                Cancel Edit
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate("liquor_purchase_bills")}
              className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-xs font-semibold cursor-pointer"
            >
              View Purchase Bills
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmitPurchase} className="space-y-5">
          {/* Header fields */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Supplier *</label>
              <select
                id="lq-pur-supplier"
                required
                value={supplierId}
                onChange={e => setSupplierId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="">Select Supplier...</option>
                {suppliers.filter(s => s.isActive).map(s => (
                  <option key={s.id} value={s.id}>{s.name} ({s.supplierCode})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Supplier Invoice No *</label>
              <input
                id="lq-pur-inv-no"
                type="text"
                required
                value={supplierInvoiceNo}
                onChange={e => setSupplierInvoiceNo(e.target.value)}
                placeholder="e.g. EXC-2026-041"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Supplier Invoice Date</label>
              <input
                type="date"
                required
                value={supplierInvoiceDate}
                onChange={e => setSupplierInvoiceDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Purchase Entry Date</label>
              <input
                id="lq-pur-date"
                type="date"
                required
                value={purchaseDate}
                onChange={e => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          {/* Line items */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">Purchase Product Lines</span>
              <button
                id="lq-pur-add-line-btn"
                type="button"
                onClick={() => setLines([...lines, emptyLine(products)])}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Product Line</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase bg-slate-50/50">
                    <th className="py-2.5 px-3 min-w-[230px]">Product (Brand + Size)</th>
                    <th className="py-2.5 px-2 text-right w-20">Cases</th>
                    <th className="py-2.5 px-2 text-right w-20">Loose</th>
                    <th className="py-2.5 px-2 text-right w-20">Total Btl</th>
                    <th className="py-2.5 px-2 w-24">Rate Unit</th>
                    <th className="py-2.5 px-2 text-right w-28">Rate (₹)</th>
                    <th className="py-2.5 px-2 text-right w-24">Disc (₹)</th>
                    <th className="py-2.5 px-2 text-right w-20">Tax %</th>
                    <th className="py-2.5 px-2 text-right">Landed/Btl</th>
                    <th className="py-2.5 px-3 text-right">Line Net</th>
                    <th className="py-2.5 px-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.lines.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3">
                        <select
                          aria-label={`Product line ${idx + 1}`}
                          value={row.productId}
                          onChange={e => {
                            const prod = products.find(p => p.id === e.target.value);
                            const next = [...lines];
                            next[idx] = {
                              ...next[idx],
                              productId: e.target.value,
                              purchaseRate: prod
                                ? next[idx].rateUnit === "case"
                                  ? Number((prod.purchasePricePerBottle * prod.bottlesPerCase).toFixed(2))
                                  : prod.purchasePricePerBottle
                                : 0
                            };
                            setLines(next);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                        >
                          <option value="">Select Product...</option>
                          {products.filter(p => p.isActive || p.id === row.productId).map(p => (
                            <option key={p.id} value={p.id}>
                              {p.brandName} {p.productName} ({p.sizeLabel} • {p.bottlesPerCase}/Cs)
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min={0}
                          value={row.cases}
                          onChange={e => {
                            const next = [...lines];
                            next[idx] = { ...next[idx], cases: Math.max(0, Number(e.target.value) || 0) };
                            setLines(next);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          min={0}
                          value={row.looseBottles}
                          onChange={e => {
                            const next = [...lines];
                            next[idx] = { ...next[idx], looseBottles: Math.max(0, Number(e.target.value) || 0) };
                            setLines(next);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-bold text-slate-900">
                        {row.totalBottles}
                        <span className="block text-[10px] font-normal text-slate-400">({row.bpc}/Cs)</span>
                      </td>
                      <td className="py-2 px-2">
                        <select
                          value={row.rateUnit}
                          onChange={e => {
                            const unit = e.target.value === "bottle" ? "bottle" : "case";
                            const next = [...lines];
                            const oldRate = next[idx].purchaseRate;
                            const newRate =
                              unit === "bottle" && next[idx].rateUnit === "case"
                                ? Number((oldRate / row.bpc).toFixed(2))
                                : unit === "case" && next[idx].rateUnit === "bottle"
                                  ? Number((oldRate * row.bpc).toFixed(2))
                                  : oldRate;
                            next[idx] = { ...next[idx], rateUnit: unit, purchaseRate: newRate };
                            setLines(next);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="case">Per Case</option>
                          <option value="bottle">Per Btl</option>
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={row.purchaseRate}
                          onChange={e => {
                            const next = [...lines];
                            next[idx] = { ...next[idx], purchaseRate: Math.max(0, Number(e.target.value) || 0) };
                            setLines(next);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={row.discountAmount}
                          onChange={e => {
                            const next = [...lines];
                            next[idx] = { ...next[idx], discountAmount: Math.max(0, Number(e.target.value) || 0) };
                            setLines(next);
                          }}
                          className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-2 min-w-[190px]">
                        <details className="relative">
                          <summary className="cursor-pointer rounded-lg border border-slate-300 px-2 py-1.5 text-center font-semibold bg-white">
                            Taxes ({row.taxComponents.length})
                          </summary>
                          <div className="absolute z-20 right-0 top-full mt-1 w-72 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-xl space-y-2">
                            {settings.taxRules.filter(rule => rule.appliesTo.includes("purchase")).map(rule => {
                              const selected = row.taxComponents.find(component => component.ruleId === rule.id);
                              return (
                                <div key={rule.id} className="flex items-center gap-2 border-b border-slate-100 pb-2">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(selected)}
                                    aria-label={`Apply ${rule.name} to line ${idx + 1}`}
                                    onChange={e => {
                                      const next = [...lines];
                                      const taxComponents = e.target.checked
                                        ? [...next[idx].taxComponents, { ruleId: rule.id, ratePercent: rule.ratePercent, taxCreditable: false }]
                                        : next[idx].taxComponents.filter(component => component.ruleId !== rule.id);
                                      next[idx] = { ...next[idx], taxComponents };
                                      setLines(next);
                                    }}
                                  />
                                  <span className="flex-1 text-[11px] font-semibold">{rule.name}</span>
                                  {selected && (
                                    <input
                                      type="number"
                                      min={0}
                                      max={1000}
                                      step="0.01"
                                      aria-label={`${rule.name} rate for line ${idx + 1}`}
                                      value={selected.ratePercent}
                                      onChange={e => {
                                        const next = [...lines];
                                        next[idx] = { ...next[idx], taxComponents: next[idx].taxComponents.map(component => component.ruleId === rule.id ? { ...component, ratePercent: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) } : component) };
                                        setLines(next);
                                      }}
                                      className="w-20 rounded border border-slate-300 px-1.5 py-1 text-right font-mono"
                                    />
                                  )}
                                  {selected && <label className="flex items-center gap-1 text-[10px] text-slate-500 whitespace-nowrap">
                                    <input
                                      type="checkbox"
                                      checked={selected.taxCreditable}
                                      aria-label={`Mark ${rule.name} as recoverable tax for line ${idx + 1}`}
                                      onChange={e => {
                                        const next = [...lines];
                                        next[idx] = { ...next[idx], taxComponents: next[idx].taxComponents.map(component => component.ruleId === rule.id ? { ...component, taxCreditable: e.target.checked } : component) };
                                        setLines(next);
                                      }}
                                    />
                                    Recoverable
                                  </label>}
                                  {selected && <span className="text-[10px] text-slate-500">%</span>}
                                </div>
                              );
                            })}
                            {settings.taxRules.filter(rule => rule.appliesTo.includes("purchase")).length === 0 && (
                              <p className="text-[11px] text-slate-500">Add VAT, GST, TCS, Excise or Custom Tax in Liquor Settings first.</p>
                            )}
                            <p className="text-[10px] text-slate-500">Rates can be changed for this bill without changing the Tax Master.</p>
                          </div>
                        </details>
                      </td>
                      <td className="py-2 px-2 text-right font-mono font-semibold text-emerald-700">
                        {formatMoney(row.landedPerBtl)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold">
                        {formatMoney(row.lineNetAmount)}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Expenses, TCS & Payment Settlement */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="font-bold uppercase text-slate-700 text-[11px] tracking-wider">Expenses, TCS & Cost Allocation</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">TCS Amount (₹)</label>
                  <input id="lq-pur-tcs" type="number" step="0.01" min={0} value={tcsAmount} onChange={e => setTcsAmount(Math.max(0, Number(e.target.value) || 0))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Freight / Transport (₹)</label>
                  <input id="lq-pur-freight" type="number" step="0.01" min={0} value={freightAmount} onChange={e => setFreightAmount(Math.max(0, Number(e.target.value) || 0))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Hamali / Unloading (₹)</label>
                  <input id="lq-pur-hamali" type="number" step="0.01" min={0} value={hamaliAmount} onChange={e => setHamaliAmount(Math.max(0, Number(e.target.value) || 0))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Other Purchase Expenses (₹)</label>
                  <input type="number" step="0.01" min={0} value={otherExpenses} onChange={e => setOtherExpenses(Math.max(0, Number(e.target.value) || 0))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Additional Charges (₹)</label>
                  <input type="number" step="0.01" min={0} value={additionalCharges} onChange={e => setAdditionalCharges(Math.max(0, Number(e.target.value) || 0))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Expense Allocation Basis</label>
                  <select value={allocationBasis} onChange={e => setAllocationBasis(e.target.value as any)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold">
                    <option value="quantity">By Bottle Quantity</option>
                    <option value="value">By Line Value</option>
                    <option value="equal">Equal Split</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={tcsIncluded} onChange={e => setTcsIncluded(e.target.checked)} className="w-4 h-4 rounded" />
                  <span className="font-semibold text-slate-700">Include TCS in Product Landed Cost (Unchecked = Tax Credit / Separate Asset)</span>
                </label>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer font-semibold">
                  <Upload className="w-3.5 h-3.5 text-slate-600" />
                  <span>{attachmentName ? `Attached: ${attachmentName}` : "Attach Original Bill (PDF/Image)"}</span>
                  <input type="file" accept=".pdf,image/*" onChange={handleAttachmentChange} className="hidden" />
                </label>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">Notes</label>
                <input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Excise transport pass / batch / remarks..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
            </div>

            {/* Totals & Payment Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 flex flex-col justify-between">
              <div className="space-y-1.5 font-mono">
                <div className="font-sans font-bold uppercase text-slate-700 text-[11px] tracking-wider mb-2">Purchase Summary</div>
                <div className="flex justify-between text-slate-600"><span>Total Bottles:</span><strong>{preview.totalBottles} Btl</strong></div>
                <div className="flex justify-between text-slate-600"><span>Basic Amount:</span><span>{formatMoney(preview.basicAmount)}</span></div>
                <div className="flex justify-between text-slate-600"><span>Discount:</span><span>-{formatMoney(preview.discountTotal)}</span></div>
                <div className="flex justify-between text-slate-600"><span>Tax Amount:</span><span>{formatMoney(preview.taxTotal)}</span></div>
                {preview.taxBreakdown.map(component => <div key={component.name} className="flex justify-between pl-3 text-[10px] text-slate-500"><span>{component.name}</span><span>{formatMoney(component.amount)}</span></div>)}
                <div className="flex justify-between text-slate-600"><span>Freight + Hamali + Other:</span><span>{formatMoney(freightAmount + hamaliAmount + otherExpenses + additionalCharges)}</span></div>
                <div className="flex justify-between text-amber-800"><span>TCS Amount:</span><span>{formatMoney(preview.totalTcsAmount)}</span></div>
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-black text-slate-900">
                  <span>Final Total:</span><span>{formatMoney(preview.totalPurchaseAmount)}</span>
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Payment Mode</label>
                    <select value={paymentMode} onChange={e => setPaymentMode(e.target.value as any)} className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
                      <option value="credit">Credit (Unpaid)</option>
                      <option value="bank">Bank Transfer</option>
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Paid Now (₹)</label>
                    <input
                      id="lq-pur-paid"
                      type="number"
                      step="0.01"
                      min={0}
                      max={preview.totalPurchaseAmount}
                      value={paidAmount}
                      onChange={e => setPaidAmount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
                <div className="flex justify-between text-[11px] font-mono text-rose-700 font-bold">
                  <span>Outstanding Balance:</span>
                  <span>{formatMoney(Math.max(0, preview.totalPurchaseAmount - paidAmount))}</span>
                </div>

                <button
                  id="lq-pur-submit-btn"
                  type="submit"
                  disabled={saving || preview.totalBottles <= 0 || !supplierId}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-lg font-bold text-xs uppercase tracking-wider cursor-pointer transition"
                >
                  {saving ? "Posting Purchase..." : editingId ? "Update Purchase Bill" : "Save & Post Purchase Bill"}
                </button>
              </div>
            </div>
          </div>
        </form>
        <InvoiceUploadModal
          isOpen={isSmartScanOpen}
          onClose={() => setIsSmartScanOpen(false)}
          onInvoiceParsed={handleSmartScanParsed}
          onQuotaExceeded={() => setIsSmartScanAvailable(false)}
          businessType="liquor_shop"
          txType="purchase"
        />
      </div>
    );
  }

  // Render Purchase Bills Listing
  return (
    <div id="liquor-purchase-bills-view" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Purchase Bills Register</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Search, filter, inspect details & stock movements, print/download PDF, export CSV, edit, cancel, or record purchase returns.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadLiquorCsv(`/purchases/export?q=${encodeURIComponent(search)}&supplierId=${encodeURIComponent(filterSupplier)}&paymentStatus=${encodeURIComponent(filterStatus)}&from=${encodeURIComponent(filterFrom)}&to=${encodeURIComponent(filterTo)}`, token, `liquor_purchases_${todayIso()}.csv`)}
            className="px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          {permissions?.create !== false && (
            <button
              type="button"
              onClick={() => { resetForm(); onNavigate("liquor_purchase_entry"); }}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Purchase</span>
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> {banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
        <input type="text" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="Search bill #, inv #, supplier..." className="px-3 py-2 border border-slate-200 rounded-lg" />
        <select value={filterSupplier} onChange={e => { setFilterSupplier(e.target.value); setPage(1); }} className="px-3 py-2 border border-slate-200 rounded-lg bg-white">
          <option value="">All Suppliers</option>
          {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(1); }} className="px-3 py-2 border border-slate-200 rounded-lg bg-white">
          <option value="">All Payment Statuses</option>
          <option value="paid">Paid</option>
          <option value="partial">Partial</option>
          <option value="unpaid">Unpaid</option>
        </select>
        <input type="date" value={filterFrom} onChange={e => { setFilterFrom(e.target.value); setPage(1); }} className="px-3 py-2 border border-slate-200 rounded-lg font-mono" title="From Date" />
        <input type="date" value={filterTo} onChange={e => { setFilterTo(e.target.value); setPage(1); }} className="px-3 py-2 border border-slate-200 rounded-lg font-mono" title="To Date" />
        <select value={sortBy} onChange={e => setSortBy(e.target.value as any)} className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-semibold">
          <option value="date_desc">Newest First</option>
          <option value="date_asc">Oldest First</option>
          <option value="amount_desc">Highest Amount</option>
          <option value="amount_asc">Lowest Amount</option>
        </select>
      </div>

      {/* Purchase Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px] uppercase">
                <th className="py-3 px-4">Purchase / Inv No</th>
                <th className="py-3 px-3">Supplier</th>
                <th className="py-3 px-3">Inv / Pur Date</th>
                <th className="py-3 px-3 text-right">Qty (Btl)</th>
                <th className="py-3 px-3 text-right">Basic / TCS / Exp</th>
                <th className="py-3 px-3 text-right">Final Amount</th>
                <th className="py-3 px-3 text-right">Paid / Due</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedBills.length === 0 ? (
                <tr><td colSpan={9} className="py-10 text-center text-slate-400">No purchase bills found.</td></tr>
              ) : (
                pagedBills.map(p => (
                  <tr key={p.id} className={`hover:bg-slate-50 ${p.status === "cancelled" ? "opacity-60 bg-slate-50" : ""}`}>
                    <td className="py-3 px-4">
                      <button type="button" onClick={() => handleOpenDetail(p)} className="font-mono font-bold text-emerald-700 hover:underline cursor-pointer text-left">
                        {p.purchaseNumber}
                      </button>
                      <div className="text-[11px] font-mono text-slate-500">Inv: {p.supplierInvoiceNo}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">{p.supplierName}</div>
                      <div className="text-[10px] text-slate-400">By: {p.createdBy}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      <div>Pur: {p.purchaseDate}</div>
                      <div className="text-slate-500">Inv: {p.supplierInvoiceDate}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold">{p.totalBottles} Btl</td>
                    <td className="py-3 px-3 text-right font-mono text-[11px]">
                      <div>{formatMoney(p.basicAmount)}</div>
                      <div className="text-slate-500">TCS {formatMoney(p.tcsAmount)} • Exp {formatMoney(p.freightAmount + p.hamaliAmount + p.otherExpenses + p.additionalCharges)}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">{formatMoney(p.totalPurchaseAmount)}</td>
                    <td className="py-3 px-3 text-right font-mono text-[11px]">
                      <div className="text-emerald-700">{formatMoney(p.paidAmount)}</div>
                      <div className={p.outstandingAmount > 0 ? "text-rose-700 font-bold" : "text-slate-400"}>{formatMoney(p.outstandingAmount)}</div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      {p.status === "cancelled" ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-rose-50 text-rose-700 border border-rose-200">Cancelled</span>
                      ) : (
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${p.paymentStatus === "paid" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : p.paymentStatus === "partial" ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-rose-50 text-rose-700 border-rose-200"}`}>
                          {p.paymentStatus}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => handleOpenDetail(p)} title="View Details" className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"><Eye className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => onPrint({ kind: "purchase", purchase: p, supplier: suppliers.find(s => s.id === p.supplierId) })} title="Print / PDF" className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"><Printer className="w-3.5 h-3.5" /></button>
                        {p.status === "posted" && permissions?.update !== false && (
                          <button type="button" onClick={() => loadPurchaseForEdit(p)} title="Edit Purchase" className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button>
                        )}
                        {p.status === "posted" && permissions?.create !== false && (
                          <button
                            type="button"
                            onClick={() => {
                              setErrorMsg(null);
                              setReturnQuantities({});
                              setReturnReason("");
                              setReturnTarget(p);
                            }}
                            title="Purchase Return"
                            className="p-1.5 border border-slate-200 rounded-lg hover:bg-amber-50 text-amber-700 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {p.status === "posted" && permissions?.delete !== false && (
                          <button
                            type="button"
                            onClick={() => {
                              setErrorMsg(null);
                              setCancelReason("");
                              setCancelTarget(p);
                            }}
                            title="Cancel Purchase Bill"
                            className="p-1.5 border border-slate-200 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
          <span>Showing {pagedBills.length} of {filteredBills.length} bills</span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} className="px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-40 cursor-pointer">Prev</button>
            <span className="font-mono">Page {page} / {totalPages}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} className="px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-40 cursor-pointer">Next</button>
          </div>
        </div>
      </div>

      {/* Purchase Detail Modal */}
      {detailData && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Purchase Details — {detailData.purchase.purchaseNumber}</h3>
                <p className="text-[11px] font-mono text-slate-500">Supplier Inv: {detailData.purchase.supplierInvoiceNo} • {detailData.purchase.supplierName}</p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => onPrint({ kind: "purchase", purchase: detailData.purchase, supplier: suppliers.find(s => s.id === detailData.purchase.supplierId) })} className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer">
                  <Printer className="w-3.5 h-3.5" /> Print / PDF
                </button>
                <button type="button" onClick={() => setDetailData(null)} className="cursor-pointer"><X className="w-4 h-4 text-slate-500" /></button>
              </div>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200 font-mono">
                <div><span className="text-slate-500 font-sans block">Basic / Disc / Tax</span>{formatMoney(detailData.purchase.basicAmount)} / -{formatMoney(detailData.purchase.discountTotal)} / {formatMoney(detailData.purchase.taxTotal)}</div>
                <div><span className="text-slate-500 font-sans block">Freight / Hamali</span>{formatMoney(detailData.purchase.freightAmount)} / {formatMoney(detailData.purchase.hamaliAmount)}</div>
                <div><span className="text-slate-500 font-sans block">TCS / Other</span>{formatMoney(detailData.purchase.tcsAmount)} / {formatMoney(detailData.purchase.otherExpenses + detailData.purchase.additionalCharges)}</div>
                <div><span className="text-slate-500 font-sans block">Final / Paid / Due</span><strong>{formatMoney(detailData.purchase.totalPurchaseAmount)}</strong> / {formatMoney(detailData.purchase.paidAmount)} / <strong className="text-rose-700">{formatMoney(detailData.purchase.outstandingAmount)}</strong></div>
              </div>

              <table className="w-full border border-slate-200 text-[11px]">
                <thead>
                  <tr className="bg-slate-50 border-b"><th className="p-2 text-left">Brand / Product</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">Rate/Btl</th><th className="p-2 text-right">Alloc Exp</th><th className="p-2 text-right">Landed/Btl</th><th className="p-2 text-right">Line Net</th></tr>
                </thead>
                <tbody className="divide-y">
                  {detailData.purchase.items.map((it, i) => (
                    <tr key={i}>
                      <td className="p-2 font-semibold">{it.brandName} {it.productName} ({it.sizeLabel})</td>
                      <td className="p-2 text-right font-mono">{formatCaseBottles(it.totalBottles, it.bottlesPerCase)}</td>
                      <td className="p-2 text-right font-mono">{formatMoney(it.effectiveBottleRate)}</td>
                      <td className="p-2 text-right font-mono">{formatMoney(it.allocatedExpense)}</td>
                      <td className="p-2 text-right font-mono font-bold text-emerald-700">{formatMoney(it.landedCostPerBottle)}</td>
                      <td className="p-2 text-right font-mono font-bold">{formatMoney(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {detailData.purchase.attachmentDataUrl && (
                <div className="p-3 border border-slate-200 rounded-xl bg-slate-50 flex items-center justify-between">
                  <span className="font-semibold">Original Bill Attachment: {detailData.purchase.attachmentName || "Attached File"}</span>
                  <a href={detailData.purchase.attachmentDataUrl} download={detailData.purchase.attachmentName || "purchase_bill"} className="px-3 py-1 bg-white border border-slate-300 rounded-lg font-bold text-emerald-700">Download Attachment</a>
                </div>
              )}

              <div>
                <h4 className="font-bold uppercase text-[11px] text-slate-700 mb-1.5">Stock Ledger Impact ({detailData.stockMovements.length})</h4>
                <table className="w-full border border-slate-200 text-[11px]">
                  <thead><tr className="bg-slate-50 border-b"><th className="p-2 text-left">Date</th><th className="p-2 text-left">Product</th><th className="p-2 text-left">Type</th><th className="p-2 text-right">Delta (Btl)</th><th className="p-2 text-right">Balance</th></tr></thead>
                  <tbody className="divide-y">
                    {detailData.stockMovements.map(m => (
                      <tr key={m.id}><td className="p-2 font-mono">{m.movementDate}</td><td className="p-2">{m.brandName} {m.productName} ({m.sizeMl} ml)</td><td className="p-2 uppercase">{m.movementType}</td><td className="p-2 text-right font-mono font-bold">{m.quantityDeltaBottles > 0 ? `+${m.quantityDeltaBottles}` : m.quantityDeltaBottles}</td><td className="p-2 text-right font-mono">{m.balanceAfterBottles}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h4 className="font-bold uppercase text-[11px] text-slate-700 mb-1.5">Audit Trail ({detailData.auditLogs.length})</h4>
                <div className="space-y-1 text-[11px] font-mono bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  {detailData.auditLogs.map(a => (
                    <div key={a.id}>{a.createdAt.slice(0, 19).replace("T", " ")} • [{a.actorUsername}] • {a.summary}</div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Purchase Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Cancel Purchase Bill {cancelTarget.purchaseNumber}</h3>
            <p className="text-slate-600">This reverses inventory bottles added by this bill and adjusts supplier balance.</p>
            {errorMsg && <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg font-semibold">{errorMsg}</div>}
            <form onSubmit={handleCancelPurchase} className="space-y-3">
              <textarea required rows={3} value={cancelReason} onChange={e => setCancelReason(e.target.value)} placeholder="Mandatory cancellation reason (min 3 characters)..." className="w-full p-2.5 border border-slate-300 rounded-lg" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCancelTarget(null)} className="px-4 py-2 border border-slate-300 rounded-lg font-semibold cursor-pointer">Back</button>
                <button type="submit" className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-bold cursor-pointer">Confirm Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Purchase Return Modal */}
      {returnTarget && (
        <div className="fixed inset-0 z-40 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Purchase Return against {returnTarget.purchaseNumber}</h3>
            {errorMsg && <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg font-semibold">{errorMsg}</div>}
            <form onSubmit={handlePurchaseReturn} className="space-y-3">
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {returnTarget.items.map(it => (
                  <div key={it.productId} className="flex items-center justify-between gap-2 p-2 bg-slate-50 rounded-lg border border-slate-200">
                    <div>
                      <div className="font-semibold">{it.brandName} {it.productName} ({it.sizeLabel})</div>
                      <div className="text-[11px] font-mono text-slate-500">Purchased: {it.totalBottles} Btl @ {formatMoney(it.landedCostPerBottle)}</div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={it.totalBottles}
                      value={returnQuantities[it.productId] || 0}
                      onChange={e => setReturnQuantities({ ...returnQuantities, [it.productId]: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-24 px-2 py-1.5 border border-slate-300 rounded-lg text-right font-mono"
                    />
                  </div>
                ))}
              </div>
              <input type="text" required value={returnReason} onChange={e => setReturnReason(e.target.value)} placeholder="Return reason (e.g. Damaged cases / batch mismatch)..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReturnTarget(null)} className="px-4 py-2 border border-slate-300 rounded-lg font-semibold cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold cursor-pointer">Post Purchase Return</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
