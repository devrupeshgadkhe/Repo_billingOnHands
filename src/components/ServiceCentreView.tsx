/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { createPortal } from "react-dom";
import {
  Wrench,
  Plus,
  Search,
  Printer,
  FileText,
  CheckCircle2,
  AlertCircle,
  Trash2,
  RefreshCw,
  X
} from "lucide-react";
import {
  ServiceJobCard,
  ServiceJobLine,
  Item,
  Party,
  Godown,
  BusinessProfile,
  Invoice
} from "../types";
import { useDialog } from "../context/DialogContext";

interface ServiceCentreViewProps {
  serviceJobs: ServiceJobCard[];
  items: Item[];
  parties: Party[];
  godowns: Godown[];
  business: BusinessProfile;
  onSaveJob: (job: ServiceJobCard) => Promise<void>;
  onDeleteJob?: (id: string) => Promise<void>;
  onSaveInvoice: (invoice: Invoice) => Promise<void>;
  onRefreshDb: () => Promise<void>;
}

const STATUSES: ServiceJobCard["status"][] = [
  "received",
  "inspection",
  "awaiting_approval",
  "approved",
  "in_progress",
  "on_hold",
  "ready",
  "delivered",
  "cancelled"
];

const NEXT_STATUSES: Record<string, ServiceJobCard["status"][]> = {
  received: ["inspection", "in_progress", "cancelled"],
  inspection: ["awaiting_approval", "approved", "in_progress", "cancelled"],
  awaiting_approval: ["approved", "on_hold", "cancelled"],
  approved: ["in_progress", "on_hold", "ready"],
  in_progress: ["on_hold", "ready", "delivered"],
  on_hold: ["in_progress", "cancelled"],
  ready: ["delivered", "in_progress"],
  delivered: [],
  cancelled: []
};

const blankLine = (): ServiceJobLine => ({
  lineType: "service",
  itemId: "",
  description: "",
  quantity: 1,
  unit: "pcs",
  unitPrice: 0,
  lineTotal: 0
});

const createInitialFormState = () => ({
  jobNumber: "SC-" + Date.now().toString().slice(-6),
  customerPartyId: "",
  customerName: "",
  customerPhone: "",
  serviceCategory: "Repair & Maintenance",
  assetType: "Electronic Appliance",
  assetBrand: "",
  assetModel: "",
  assetIdentifier: "",
  complaint: "",
  diagnosis: "",
  workPerformed: "",
  technicianName: "",
  expectedAt: "",
  estimateAmount: 0,
  advanceAmount: 0,
  warrantyDays: 30,
  warrantyTerms: "1 month service warranty on repair work.",
  internalNotes: "",
  lines: [blankLine()]
});

export default function ServiceCentreView({
  serviceJobs,
  items,
  parties,
  godowns,
  business,
  onSaveJob,
  onDeleteJob,
  onSaveInvoice,
  onRefreshDb
}: ServiceCentreViewProps) {
  const { showConfirm } = useDialog();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [workJob, setWorkJob] = useState<ServiceJobCard | null>(null);
  const [billJob, setBillJob] = useState<ServiceJobCard | null>(null);
  const [printJob, setPrintJob] = useState<ServiceJobCard | null>(null);
  const [selectedGodownId, setSelectedGodownId] = useState(godowns[0]?.id || "godown_main");
  const [advancePayment, setAdvancePayment] = useState("");
  const [paymentMode, setPaymentMode] = useState<"cash" | "bank" | "unpaid">("cash");

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [form, setForm] = useState(createInitialFormState);

  const [workForm, setWorkForm] = useState({
    diagnosis: "",
    workPerformed: "",
    technicianName: "",
    expectedAt: "",
    estimateAmount: 0,
    warrantyDays: 30,
    warrantyTerms: "",
    internalNotes: "",
    lines: [blankLine()] as ServiceJobLine[]
  });

  const openNewJobModal = () => {
    setModalError(null);
    setErrorMsg(null);
    setForm(createInitialFormState());
    setIsModalOpen(true);
  };

  const handlePartySelect = (partyId: string) => {
    const p = parties.find(x => x.id === partyId);
    if (p) {
      setForm(prev => ({
        ...prev,
        customerPartyId: p.id,
        customerName: p.name,
        customerPhone: p.phone || ""
      }));
    } else {
      setForm(prev => ({ ...prev, customerPartyId: "" }));
    }
  };

  const handleAddLine = () => {
    setForm(prev => ({ ...prev, lines: [...prev.lines, blankLine()] }));
  };

  const handleUpdateLine = (index: number, patch: Partial<ServiceJobLine>) => {
    setForm(prev => {
      const updatedLines = prev.lines.map((line, i) => {
        if (i !== index) return line;
        const nextLine = { ...line, ...patch };
        nextLine.lineTotal = Number(nextLine.quantity || 0) * Number(nextLine.unitPrice || 0);
        return nextLine;
      });
      return { ...prev, lines: updatedLines };
    });
  };

  const handleChooseItem = (index: number, itemId: string) => {
    const item = items.find(x => x.id === itemId);
    handleUpdateLine(index, {
      itemId: itemId || null,
      description: item?.name || "",
      unit: item?.unit || "pcs",
      unitPrice: item ? (item.salePrice || 0) : 0
    });
  };

  const handleWorkAddLine = () => {
    setWorkForm(prev => ({ ...prev, lines: [...prev.lines, blankLine()] }));
  };

  const handleWorkUpdateLine = (index: number, patch: Partial<ServiceJobLine>) => {
    setWorkForm(prev => {
      const updatedLines = prev.lines.map((line, i) => {
        if (i !== index) return line;
        const nextLine = { ...line, ...patch };
        nextLine.lineTotal = Number(nextLine.quantity || 0) * Number(nextLine.unitPrice || 0);
        return nextLine;
      });
      return { ...prev, lines: updatedLines };
    });
  };

  const handleWorkChooseItem = (index: number, itemId: string) => {
    const item = items.find(x => x.id === itemId);
    handleWorkUpdateLine(index, {
      itemId: itemId || null,
      description: item?.name || "",
      unit: item?.unit || "pcs",
      unitPrice: item ? (item.salePrice || 0) : 0
    });
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!form.jobNumber.trim() || !form.customerName.trim() || !form.complaint.trim()) {
      setModalError("Job Number, Customer Name, and Complaint are required.");
      return;
    }

    const cleanedLines = form.lines
      .filter(l => l.description.trim() || l.itemId || Number(l.unitPrice || 0) > 0)
      .map(l => ({
        ...l,
        description: l.description.trim() || "Service / Repair",
        quantity: Number(l.quantity) || 1,
        unitPrice: Number(l.unitPrice) || 0,
        lineTotal: (Number(l.quantity) || 1) * (Number(l.unitPrice) || 0)
      }));

    const linesTotal = cleanedLines.reduce((s, l) => s + l.lineTotal, 0);
    const estimateAmount = Number(form.estimateAmount || 0);

    setIsSubmitting(true);
    try {
      const newJob: ServiceJobCard = {
        id: "job_" + Date.now(),
        jobNumber: form.jobNumber.trim(),
        customerPartyId: form.customerPartyId || null,
        customerName: form.customerName.trim(),
        customerPhone: form.customerPhone.trim(),
        serviceCategory: form.serviceCategory.trim() || "Repair & Maintenance",
        assetType: form.assetType.trim() || "Equipment",
        assetBrand: form.assetBrand.trim(),
        assetModel: form.assetModel.trim(),
        assetIdentifier: form.assetIdentifier.trim(),
        complaint: form.complaint.trim(),
        diagnosis: form.diagnosis.trim(),
        workPerformed: form.workPerformed.trim(),
        technicianName: form.technicianName.trim(),
        status: "received",
        estimateAmount,
        finalAmount: linesTotal > 0 ? linesTotal : estimateAmount,
        advanceAmount: Number(form.advanceAmount || 0),
        warrantyDays: Number(form.warrantyDays || 0),
        warrantyTerms: form.warrantyTerms.trim(),
        expectedAt: form.expectedAt || null,
        internalNotes: form.internalNotes.trim(),
        lines: cleanedLines,
        createdAt: new Date().toISOString()
      };

      await onSaveJob(newJob);
      setSuccessMsg(`Job card #${newJob.jobNumber} created successfully.`);
      setIsModalOpen(false);
      setForm(createInitialFormState());
    } catch (err: any) {
      const msg = err?.message || "Failed to save job card.";
      setModalError(msg);
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStatusChange = async (job: ServiceJobCard, nextStatus: ServiceJobCard["status"]) => {
    setErrorMsg(null);
    try {
      const updated = { ...job, status: nextStatus };
      await onSaveJob(updated);
      setSuccessMsg(`Job card #${job.jobNumber} marked as ${nextStatus.replace(/_/g, " ")}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to update job status.");
    }
  };

  const handleSaveWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workJob) return;
    setModalError(null);
    setIsSubmitting(true);
    try {
      const cleanedLines = workForm.lines
        .filter(l => l.description.trim() || l.itemId || Number(l.unitPrice || 0) > 0)
        .map(l => ({
          ...l,
          description: l.description.trim() || "Service / Repair",
          quantity: Number(l.quantity) || 1,
          unitPrice: Number(l.unitPrice) || 0,
          lineTotal: (Number(l.quantity) || 1) * (Number(l.unitPrice) || 0)
        }));
      const linesTotal = cleanedLines.reduce((s, l) => s + l.lineTotal, 0);
      const estimateAmount = Number(workForm.estimateAmount || 0);

      const updated: ServiceJobCard = {
        ...workJob,
        diagnosis: workForm.diagnosis,
        workPerformed: workForm.workPerformed,
        technicianName: workForm.technicianName,
        expectedAt: workForm.expectedAt || null,
        estimateAmount,
        finalAmount: linesTotal > 0 ? linesTotal : estimateAmount,
        warrantyDays: Number(workForm.warrantyDays || 0),
        warrantyTerms: workForm.warrantyTerms,
        internalNotes: workForm.internalNotes,
        lines: cleanedLines
      };
      await onSaveJob(updated);
      setWorkJob(null);
      setSuccessMsg(`Inspection and repair details updated for #${updated.jobNumber}.`);
    } catch (err: any) {
      const msg = err?.message || "Failed to update job card.";
      setModalError(msg);
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteJobCard = async (job: ServiceJobCard) => {
    if (!onDeleteJob) return;
    const confirmed = await showConfirm({
      title: `Delete Job Card #${job.jobNumber}?`,
      message: `Are you sure you want to permanently remove job card #${job.jobNumber} for ${job.customerName}?`,
      confirmText: "Delete Job Card",
      variant: "danger"
    });
    if (!confirmed) return;

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await onDeleteJob(job.id);
      setSuccessMsg(`Job card #${job.jobNumber} deleted.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to delete job card.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePostInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billJob) return;
    setIsSubmitting(true);
    setModalError(null);
    setErrorMsg(null);

    try {
      const effectiveLines: ServiceJobLine[] =
        billJob.lines && billJob.lines.length > 0
          ? billJob.lines
          : [
              {
                lineType: "service",
                itemId: null,
                description: `${billJob.serviceCategory || "Repair Service"} — Job #${billJob.jobNumber}`,
                quantity: 1,
                unit: "JOB",
                unitPrice: billJob.finalAmount || billJob.estimateAmount || 0,
                lineTotal: billJob.finalAmount || billJob.estimateAmount || 0
              }
            ];

      const subtotal = effectiveLines.reduce((s, l) => s + Number(l.lineTotal || 0), 0);
      const invoiceNumber = "INV-SC-" + billJob.jobNumber + "-" + Date.now().toString().slice(-4);

      const invoiceItems = effectiveLines.map(line => {
        const item = items.find(x => x.id === line.itemId);
        const gstRate = item ? item.gstRate : business.defaultGstSlab || 18;
        const amountBeforeTax = line.lineTotal / (1 + gstRate / 100);
        const taxAmount = line.lineTotal - amountBeforeTax;
        return {
          itemId: line.itemId || "srv_custom_" + Date.now(),
          itemName: line.description || "Service / Part",
          hsn: item?.hsn || "9987",
          quantity: line.quantity,
          unit: line.unit || "pcs",
          price: line.unitPrice,
          gstRate,
          amountBeforeTax,
          taxAmount,
          cgst: taxAmount / 2,
          sgst: taxAmount / 2,
          igst: 0,
          totalAmount: line.lineTotal
        };
      });

      const taxTotal = invoiceItems.reduce((s, i) => s + i.taxAmount, 0);
      const paid =
        paymentMode === "unpaid"
          ? Math.min(subtotal, Number(advancePayment || 0))
          : Math.min(subtotal, Number(advancePayment || subtotal));
      const remaining = Math.max(0, subtotal - paid);

      const newInvoice: Invoice = {
        id: "inv_" + Date.now(),
        invoiceNumber,
        date: new Date().toLocaleDateString("en-CA"),
        partyId: billJob.customerPartyId || "walkin_customer",
        partyName: billJob.customerName,
        partyGstin: "",
        type: "sale",
        items: invoiceItems,
        subtotal: subtotal - taxTotal,
        taxAmount: taxTotal,
        cgstTotal: taxTotal / 2,
        sgstTotal: taxTotal / 2,
        igstTotal: 0,
        totalAmount: subtotal,
        paymentType: remaining === 0 ? paymentMode : paid > 0 ? "bank" : "unpaid",
        paidAmount: paid,
        remainingAmount: remaining,
        notes: `Generated from Service Job Card #${billJob.jobNumber}`,
        billingMode: "gst"
      };

      await onSaveInvoice(newInvoice);

      const updatedJob: ServiceJobCard = {
        ...billJob,
        lines: effectiveLines,
        invoiceId: newInvoice.id,
        invoiceNumberSnapshot: newInvoice.invoiceNumber,
        finalAmount: subtotal,
        status: "delivered"
      };
      await onSaveJob(updatedJob);

      setBillJob(null);
      setSuccessMsg(`Invoice ${newInvoice.invoiceNumber} posted successfully from job card #${billJob.jobNumber}!`);
    } catch (err: any) {
      const msg = err?.message || "Failed to post invoice from job card.";
      setModalError(msg);
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredJobs = (serviceJobs || []).filter(j => {
    const matchStatus = statusFilter === "all" || j.status === statusFilter;
    const matchSearch = [
      j.jobNumber,
      j.customerName,
      j.customerPhone,
      j.assetType,
      j.assetBrand,
      j.assetModel,
      j.assetIdentifier,
      j.complaint
    ]
      .join(" ")
      .toLowerCase()
      .includes(searchQuery.toLowerCase());
    return matchStatus && matchSearch;
  });

  const modalLinesTotal = form.lines.reduce((sum, l) => sum + Number(l.lineTotal || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight flex items-center gap-2.5">
            <Wrench className="w-6 h-6 text-indigo-600" />
            <span>Service Centre & Repair Job Cards</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Manage repair intake, asset diagnostics, spare parts & labour billing, and warranty tracking.
          </p>
        </div>
        <button
          id="sc-new-job-btn"
          type="button"
          onClick={openNewJobModal}
          className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Job Card</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white p-4 rounded-2xl shadow-xs border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search job number, customer, asset..."
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none bg-white font-medium text-slate-700"
          >
            <option value="all">All Statuses</option>
            {STATUSES.map(s => (
              <option key={s} value={s}>{s.replace(/_/g, " ").toUpperCase()}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void onRefreshDb()}
            className="p-2 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-xl transition cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Job Cards Table */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                <th className="py-3 px-4">Job Details</th>
                <th className="py-3 px-4">Customer & Asset</th>
                <th className="py-3 px-4">Complaint / Diagnosis</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Estimate / Final</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredJobs.map(job => (
                <tr key={job.id} className="hover:bg-slate-50/70 transition">
                  <td className="py-3 px-4 align-top">
                    <span className="font-bold text-slate-900 block font-mono">#{job.jobNumber}</span>
                    <span className="text-[10px] text-slate-500 block">Tech: {job.technicianName || "Unassigned"}</span>
                    {job.invoiceNumberSnapshot && (
                      <span className="text-[10px] font-semibold text-emerald-600 block">Inv: {job.invoiceNumberSnapshot}</span>
                    )}
                  </td>
                  <td className="py-3 px-4 align-top">
                    <span className="font-bold text-slate-800 block">{job.customerName}</span>
                    <span className="text-[11px] text-slate-500 block">{job.customerPhone || "No Phone"}</span>
                    <span className="text-[10px] text-indigo-600 font-medium block mt-0.5">
                      {job.assetType} {job.assetBrand ? `• ${job.assetBrand}` : ""} {job.assetModel ? `${job.assetModel}` : ""} {job.assetIdentifier ? `[${job.assetIdentifier}]` : ""}
                    </span>
                  </td>
                  <td className="py-3 px-4 align-top max-w-xs">
                    <p className="text-slate-700 font-medium truncate">{job.complaint}</p>
                    {job.diagnosis && <p className="text-[11px] text-slate-500 truncate mt-0.5">Diag: {job.diagnosis}</p>}
                  </td>
                  <td className="py-3 px-4 align-top">
                    <select
                      value={job.status}
                      disabled={isSubmitting || job.status === "delivered" || job.status === "cancelled"}
                      onChange={e => void handleStatusChange(job, e.target.value as ServiceJobCard["status"])}
                      className="px-2 py-1 bg-slate-100 border border-slate-200 rounded-lg text-[11px] font-bold text-slate-700 outline-none cursor-pointer"
                    >
                      {[job.status, ...(NEXT_STATUSES[job.status] || [])].map(s => (
                        <option key={s} value={s}>{s.replace(/_/g, " ").toUpperCase()}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-4 align-top text-right">
                    <span className="font-bold text-slate-900 block font-mono">₹{Number(job.finalAmount || 0).toFixed(2)}</span>
                    <span className="text-[10px] text-slate-400 block">Est: ₹{Number(job.estimateAmount || 0).toFixed(2)} | Adv: ₹{Number(job.advanceAmount || 0).toFixed(2)}</span>
                  </td>
                  <td className="py-3 px-4 align-top text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPrintJob(job)}
                        className="p-1.5 hover:bg-slate-100 text-slate-600 rounded-lg transition cursor-pointer"
                        title="Print Job Card"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                      {!job.invoiceId && job.status !== "cancelled" && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalError(null);
                            setWorkJob(job);
                            setWorkForm({
                              diagnosis: job.diagnosis || "",
                              workPerformed: job.workPerformed || "",
                              technicianName: job.technicianName || "",
                              expectedAt: job.expectedAt ? job.expectedAt.slice(0, 10) : "",
                              estimateAmount: job.estimateAmount || 0,
                              warrantyDays: job.warrantyDays || 30,
                              warrantyTerms: job.warrantyTerms || "",
                              internalNotes: job.internalNotes || "",
                              lines: job.lines && job.lines.length > 0 ? job.lines : [blankLine()]
                            });
                          }}
                          className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold rounded-lg text-[11px] transition cursor-pointer"
                        >
                          Work
                        </button>
                      )}
                      {!job.invoiceId && job.status !== "cancelled" && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalError(null);
                            setBillJob(job);
                            setSelectedGodownId(godowns[0]?.id || "godown_main");
                            setAdvancePayment(String(job.finalAmount || job.advanceAmount || 0));
                          }}
                          className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg text-[11px] transition flex items-center gap-1 cursor-pointer"
                        >
                          <FileText className="w-3 h-3" />
                          <span>Bill</span>
                        </button>
                      )}
                      {!job.invoiceId && onDeleteJob && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteJobCard(job)}
                          className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition cursor-pointer"
                          title="Delete Job Card"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredJobs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No service job cards found. Create your first job card to begin.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Job Card Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-950/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="p-5 bg-indigo-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <Wrench className="w-5 h-5 text-indigo-300" />
                <h2 className="text-base font-black">Create Service Job Card</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 hover:bg-indigo-800 rounded-lg text-indigo-200 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateJob} className="p-6 space-y-5 overflow-y-auto flex-1">
              {modalError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Job Number *</label>
                  <input
                    type="text"
                    required
                    value={form.jobNumber}
                    onChange={e => setForm({ ...form, jobNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono font-bold uppercase outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Service Category</label>
                  <input
                    type="text"
                    value={form.serviceCategory}
                    onChange={e => setForm({ ...form, serviceCategory: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Customer Party</label>
                  <select
                    value={form.customerPartyId}
                    onChange={e => handlePartySelect(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none bg-white"
                  >
                    <option value="">Walk-in / Unregistered</option>
                    {parties.filter(p => p.type === "customer").map(p => (
                      <option key={p.id} value={p.id}>{p.name} ({p.phone || "No phone"})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={form.customerName}
                    onChange={e => setForm({ ...form, customerName: e.target.value })}
                    placeholder="Customer full name"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Customer Phone</label>
                  <input
                    type="text"
                    value={form.customerPhone}
                    onChange={e => setForm({ ...form, customerPhone: e.target.value })}
                    placeholder="Telephone number"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Asset Type *</label>
                  <input
                    type="text"
                    required
                    value={form.assetType}
                    onChange={e => setForm({ ...form, assetType: e.target.value })}
                    placeholder="e.g. Laptop, Mobile, AC"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Brand</label>
                  <input
                    type="text"
                    value={form.assetBrand}
                    onChange={e => setForm({ ...form, assetBrand: e.target.value })}
                    placeholder="e.g. Dell, Apple, Voltas"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Model</label>
                  <input
                    type="text"
                    value={form.assetModel}
                    onChange={e => setForm({ ...form, assetModel: e.target.value })}
                    placeholder="e.g. Inspiron 15"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Serial / IMEI</label>
                  <input
                    type="text"
                    value={form.assetIdentifier}
                    onChange={e => setForm({ ...form, assetIdentifier: e.target.value })}
                    placeholder="Serial or IMEI"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Customer Complaint *</label>
                <textarea
                  required
                  rows={2}
                  value={form.complaint}
                  onChange={e => setForm({ ...form, complaint: e.target.value })}
                  placeholder="Describe problem reported by customer..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500 resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Assigned Technician</label>
                  <input
                    type="text"
                    value={form.technicianName}
                    onChange={e => setForm({ ...form, technicianName: e.target.value })}
                    placeholder="Technician name"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Expected Delivery</label>
                  <input
                    type="date"
                    value={form.expectedAt}
                    onChange={e => setForm({ ...form, expectedAt: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Estimate (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.estimateAmount}
                    onChange={e => setForm({ ...form, estimateAmount: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Advance Paid (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.advanceAmount}
                    onChange={e => setForm({ ...form, advanceAmount: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500 font-mono font-bold"
                  />
                </div>
              </div>

              {/* Service & Parts Lines */}
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider">Services, Labour & Spare Parts (Optional)</h3>
                    <p className="text-[11px] text-slate-400">Add estimated parts or labour now, or update later during inspection.</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Line</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {form.lines.map((line, idx) => (
                    <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-2">
                        <select
                          value={line.lineType}
                          onChange={e => handleUpdateLine(idx, { lineType: e.target.value as ServiceJobLine["lineType"] })}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs outline-none bg-white font-medium"
                        >
                          <option value="service">Service</option>
                          <option value="part">Spare Part</option>
                          <option value="labour">Labour</option>
                          <option value="other">Other</option>
                        </select>
                      </div>

                      <div className="sm:col-span-3">
                        <select
                          value={line.itemId || ""}
                          onChange={e => handleChooseItem(idx, e.target.value)}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs outline-none bg-white"
                        >
                          <option value="">Select Item / Service...</option>
                          {items.map(it => (
                            <option key={it.id} value={it.id}>{it.name} (₹{it.salePrice})</option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={line.description}
                          onChange={e => handleUpdateLine(idx, { description: e.target.value })}
                          placeholder="Description (optional)"
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs outline-none bg-white"
                        />
                      </div>

                      <div className="sm:col-span-1">
                        <input
                          type="number"
                          min="0.001"
                          step="0.001"
                          value={line.quantity}
                          onChange={e => handleUpdateLine(idx, { quantity: Number(e.target.value) })}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs outline-none bg-white font-mono text-center"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.unitPrice}
                          onChange={e => handleUpdateLine(idx, { unitPrice: Number(e.target.value) })}
                          placeholder="Rate"
                          className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs outline-none bg-white font-mono font-bold text-right"
                        />
                      </div>

                      <div className="sm:col-span-1 flex items-center justify-end">
                        <button
                          type="button"
                          disabled={form.lines.length === 1}
                          onClick={() => setForm(prev => ({ ...prev, lines: prev.lines.filter((_, i) => i !== idx) }))}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <div className="text-xs text-slate-600">
                  <span>Final Total: </span>
                  <strong className="font-mono text-slate-900">
                    ₹{(modalLinesTotal > 0 ? modalLinesTotal : Number(form.estimateAmount || 0)).toFixed(2)}
                  </strong>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    id="sc-submit-job-btn"
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-md transition disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmitting ? "Saving..." : "Create Job Card"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Work Modal */}
      {workJob && (
        <div className="fixed inset-0 bg-slate-950/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="p-5 bg-indigo-900 text-white flex items-center justify-between shrink-0">
              <h2 className="text-sm font-black">Inspection & Repair Details — #{workJob.jobNumber}</h2>
              <button
                type="button"
                onClick={() => setWorkJob(null)}
                className="p-1 hover:bg-indigo-800 rounded-lg text-indigo-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveWork} className="p-6 space-y-4 overflow-y-auto flex-1">
              {modalError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Diagnosis / Inspection Notes</label>
                <textarea
                  rows={2}
                  value={workForm.diagnosis}
                  onChange={e => setWorkForm({ ...workForm, diagnosis: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Work Performed</label>
                <textarea
                  rows={2}
                  value={workForm.workPerformed}
                  onChange={e => setWorkForm({ ...workForm, workPerformed: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Technician</label>
                  <input
                    type="text"
                    value={workForm.technicianName}
                    onChange={e => setWorkForm({ ...workForm, technicianName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Expected Date</label>
                  <input
                    type="date"
                    value={workForm.expectedAt}
                    onChange={e => setWorkForm({ ...workForm, expectedAt: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Estimate Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={workForm.estimateAmount}
                    onChange={e => setWorkForm({ ...workForm, estimateAmount: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Warranty Days</label>
                  <input
                    type="number"
                    value={workForm.warrantyDays}
                    onChange={e => setWorkForm({ ...workForm, warrantyDays: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500 font-mono font-bold"
                  />
                </div>
              </div>

              {/* Work Modal Spare Parts & Labour Lines */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 uppercase">Spare Parts & Labour</span>
                  <button
                    type="button"
                    onClick={handleWorkAddLine}
                    className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Line</span>
                  </button>
                </div>
                {workForm.lines.map((line, idx) => (
                  <div key={idx} className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-2">
                      <select
                        value={line.lineType}
                        onChange={e => handleWorkUpdateLine(idx, { lineType: e.target.value as ServiceJobLine["lineType"] })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                      >
                        <option value="service">Service</option>
                        <option value="part">Part</option>
                        <option value="labour">Labour</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <select
                        value={line.itemId || ""}
                        onChange={e => handleWorkChooseItem(idx, e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                      >
                        <option value="">Select Item...</option>
                        {items.map(it => (
                          <option key={it.id} value={it.id}>{it.name} (₹{it.salePrice})</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        value={line.description}
                        onChange={e => handleWorkUpdateLine(idx, { description: e.target.value })}
                        placeholder="Description"
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <input
                        type="number"
                        min="0.001"
                        step="0.001"
                        value={line.quantity}
                        onChange={e => handleWorkUpdateLine(idx, { quantity: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-mono text-center"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.unitPrice}
                        onChange={e => handleWorkUpdateLine(idx, { unitPrice: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-mono font-bold text-right"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        disabled={workForm.lines.length === 1}
                        onClick={() => setWorkForm(prev => ({ ...prev, lines: prev.lines.filter((_, i) => i !== idx) }))}
                        className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setWorkJob(null)} className="px-4 py-2 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-md cursor-pointer">
                  {isSubmitting ? "Saving..." : "Save Work Details"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Post Invoice Modal */}
      {billJob && (
        <div className="fixed inset-0 bg-slate-950/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="p-5 bg-emerald-900 text-white flex items-center justify-between">
              <h2 className="text-sm font-black">Post GST Invoice — #{billJob.jobNumber}</h2>
              <button
                type="button"
                onClick={() => setBillJob(null)}
                className="p-1 hover:bg-emerald-800 rounded-lg text-emerald-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePostInvoice} className="p-6 space-y-4">
              {modalError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Stock Location / Godown *</label>
                <select
                  required
                  value={selectedGodownId}
                  onChange={e => setSelectedGodownId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none bg-white font-medium"
                >
                  <option value="godown_main">Main Store</option>
                  {godowns.filter(g => g.id !== "godown_main").map(g => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Payment Received (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={advancePayment}
                  onChange={e => setAdvancePayment(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Payment Mode</label>
                <select
                  value={paymentMode}
                  onChange={e => setPaymentMode(e.target.value as "cash" | "bank" | "unpaid")}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none bg-white font-medium"
                >
                  <option value="cash">Cash</option>
                  <option value="bank">UPI / Bank / Card</option>
                  <option value="unpaid">Unpaid / Khata</option>
                </select>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600">
                <p>Total Bill Amount: <strong className="text-slate-900 font-mono">₹{Number(billJob.finalAmount || billJob.estimateAmount || 0).toFixed(2)}</strong></p>
                <p className="mt-1">Posting this invoice will automatically update inventory stock for spare parts and update the customer ledger.</p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button type="button" onClick={() => setBillJob(null)} className="px-4 py-2 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md cursor-pointer">
                  {isSubmitting ? "Posting..." : "Post GST Invoice"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Job Card Modal */}
      {printJob &&
        createPortal(
          <div className="fixed inset-0 bg-slate-950/70 z-50 flex items-center justify-center p-4 overflow-y-auto print:bg-white print:p-0 print:static">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden print:shadow-none print:border-none print:max-w-none">
              <div className="p-4 bg-slate-900 text-white flex items-center justify-between print:hidden">
                <h2 className="text-sm font-bold">Job Card Preview — #{printJob.jobNumber}</h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintJob(null)}
                    className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-300 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-5 text-slate-900 text-xs">
                <div className="flex items-start justify-between border-b-2 border-slate-800 pb-4">
                  <div>
                    <h3 className="text-lg font-black">{business.name}</h3>
                    <p className="text-slate-600">{business.address}{business.state ? `, ${business.state}` : ""}</p>
                    {business.phone && <p className="text-slate-600">Ph: {business.phone}</p>}
                  </div>
                  <div className="text-right">
                    <p className="font-black text-sm font-mono">JOB CARD #{printJob.jobNumber}</p>
                    <p className="text-slate-600">Date: {new Date(printJob.createdAt).toLocaleDateString()}</p>
                    <p className="font-bold uppercase text-indigo-700">{printJob.status.replace(/_/g, " ")}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div>
                    <p className="font-bold text-slate-500 uppercase text-[10px]">Customer</p>
                    <p className="font-bold text-slate-900">{printJob.customerName}</p>
                    <p className="text-slate-600">{printJob.customerPhone || "No phone"}</p>
                  </div>
                  <div>
                    <p className="font-bold text-slate-500 uppercase text-[10px]">Asset & Technician</p>
                    <p className="font-bold text-slate-900">
                      {printJob.assetType} {printJob.assetBrand} {printJob.assetModel}
                    </p>
                    <p className="text-slate-600">
                      ID: {printJob.assetIdentifier || "N/A"} | Tech: {printJob.technicianName || "Unassigned"}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p><strong>Complaint:</strong> {printJob.complaint}</p>
                  {printJob.diagnosis && <p><strong>Diagnosis:</strong> {printJob.diagnosis}</p>}
                  {printJob.workPerformed && <p><strong>Work Performed:</strong> {printJob.workPerformed}</p>}
                  <p><strong>Warranty:</strong> {printJob.warrantyDays} days {printJob.warrantyTerms ? `— ${printJob.warrantyTerms}` : ""}</p>
                </div>

                {printJob.lines && printJob.lines.length > 0 && (
                  <table className="w-full border-collapse border border-slate-300">
                    <thead>
                      <tr className="bg-slate-100">
                        <th className="border border-slate-300 px-2.5 py-1.5 text-left">Description / Item</th>
                        <th className="border border-slate-300 px-2.5 py-1.5 text-center">Qty</th>
                        <th className="border border-slate-300 px-2.5 py-1.5 text-right">Rate</th>
                        <th className="border border-slate-300 px-2.5 py-1.5 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {printJob.lines.map((l, i) => (
                        <tr key={i}>
                          <td className="border border-slate-300 px-2.5 py-1.5">{l.description}</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-center">{l.quantity} {l.unit}</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono">₹{Number(l.unitPrice || 0).toFixed(2)}</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono">₹{Number(l.lineTotal || 0).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                <div className="flex justify-end">
                  <div className="w-56 space-y-1 text-right">
                    <p>Estimate: <span className="font-mono font-semibold">₹{Number(printJob.estimateAmount || 0).toFixed(2)}</span></p>
                    <p>Advance Paid: <span className="font-mono font-semibold">₹{Number(printJob.advanceAmount || 0).toFixed(2)}</span></p>
                    <p className="text-sm font-black border-t border-slate-300 pt-1">
                      Final Amount: <span className="font-mono">₹{Number(printJob.finalAmount || 0).toFixed(2)}</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
