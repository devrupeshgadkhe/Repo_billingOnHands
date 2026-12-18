/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { UtensilsCrossed, Plus, Users, Receipt, Edit, Trash2, Sparkles, CheckCircle2, AlertCircle, QrCode } from "lucide-react";
import { RestaurantTable } from "../types.js";
import { useDialog } from "../context/DialogContext.js";

interface TablesViewProps {
  tables: RestaurantTable[];
  onSaveTable: (table: RestaurantTable) => Promise<void>;
  onDeleteTable: (tableId: string) => Promise<void>;
  onSeedTables?: () => Promise<void>;
  onOpenTablePOS: (table: RestaurantTable) => void;
  permissions?: any;
  sessionRole?: string;
  business?: any;
}

function hasUnsettledTableOrder(table: RestaurantTable): boolean {
  const summary = String(table.runningItemsSummary || "").trim().toLowerCase();
  const summaryHasItems = Boolean(summary && !summary.startsWith("bill settled"));
  return (table.runningItems?.length || 0) > 0 ||
    summaryHasItems ||
    Boolean(table.currentOrderId) ||
    Boolean(table.currentOrderInvoiceNumber) ||
    Boolean(table.currentOrderDraft) ||
    Number(table.currentOrderTotal || 0) > 0;
}

export default function TablesView({
  tables,
  onSaveTable,
  onDeleteTable,
  onSeedTables,
  onOpenTablePOS,
  permissions,
  sessionRole,
  business
}: TablesViewProps) {
  const { showAlert, showConfirm } = useDialog();
  const canManageTables = permissions ? permissions.create !== false : sessionRole !== "waiter";
  const canDeleteTables = permissions ? permissions.delete !== false : sessionRole !== "waiter";
  const [activeQrTable, setActiveQrTable] = useState<RestaurantTable | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(null);
  const [selectedSection, setSelectedSection] = useState<string>("all");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const [tableNumber, setTableNumber] = useState("");
  const [section, setSection] = useState("Main Dining");
  const [capacity, setCapacity] = useState(4);
  const [status, setStatus] = useState<'available' | 'occupied' | 'reserved' | 'cleaning'>('available');

  const handleOpenAdd = () => {
    setEditingTable(null);
    setTableNumber(`T-${tables.length + 1}`);
    setSection("Main Dining");
    setCapacity(4);
    setStatus("available");
    setFormError(null);
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (t: RestaurantTable) => {
    setEditingTable(t);
    setTableNumber(t.tableNumber);
    setSection(t.section || "Main Dining");
    setCapacity(t.capacity || 4);
    setStatus(t.status);
    setFormError(null);
    setIsAddModalOpen(true);
  };

  const handleSeedDefaultTables = async () => {
    if (!onSeedTables) return;
    setIsSubmitting(true);
    try {
      await onSeedTables();
    } catch (err: any) {
      await showAlert({
        title: "Error Loading Sample Tables",
        message: err?.message || "Failed to load sample tables.",
        variant: "danger"
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMarkCleaned = async (t: RestaurantTable) => {
    const hasUnsettledItems = hasUnsettledTableOrder(t);
    if (hasUnsettledItems) {
      const confirmed = await showConfirm({
        title: "Clear Running Table Order?",
        message: `Table ${t.tableNumber} still has items that have not been checked out. Marking it as Available will permanently clear those items from this running order. Continue only if the bill has been settled or the order should be discarded.`,
        confirmText: "Clear Items & Mark Available",
        cancelText: "Keep Order",
        variant: "danger"
      });
      if (!confirmed) return;
    }
    setActionBusyId(t.id);
    try {
      await onSaveTable({
        ...t,
        status: "available",
        currentOrderId: undefined,
        currentOrderInvoiceNumber: undefined,
        currentOrderDraft: undefined,
        currentOrderTotal: 0,
        runningItemsSummary: "",
        runningItems: [],
        runningExtraCharges: [],
        runningNotes: "",
        runningBillingMode: undefined,
        runningPartyId: undefined,
        runningPartyName: undefined,
        runningOrderUpdatedAt: undefined,
        runningWaiterName: undefined,
        runningWaiterUsername: undefined,
        sentKotItems: [],
        kotHistory: []
      });
    } catch (err: any) {
      await showAlert({
        title: "Error Updating Table",
        message: err?.message || "Could not mark table as cleaned.",
        variant: "danger"
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const sections = Array.from(new Set(tables.map(t => t.section || "Main Dining"))).filter(Boolean);
  const filteredTables = selectedSection === "all"
    ? tables
    : tables.filter(t => (t.section || "Main Dining") === selectedSection);

  const availableCount = tables.filter(t => t.status === "available").length;
  const occupiedCount = tables.filter(t => t.status === "occupied").length;
  const reservedCount = tables.filter(t => t.status === "reserved").length;
  const cleaningCount = tables.filter(t => t.status === "cleaning").length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableNumber.trim()) {
      setFormError("Please enter a valid table name or number.");
      return;
    }

    setFormError(null);
    const clearsRunningOrder = Boolean(
      editingTable &&
      (status === "available" || status === "cleaning") &&
      hasUnsettledTableOrder(editingTable)
    );
    if (clearsRunningOrder && editingTable) {
      const confirmed = await showConfirm({
        title: "Unsettled Items Will Be Deleted",
        message: `Table ${editingTable.tableNumber} has a running order that has not been checked out. Changing its status to ${status === "available" ? "Available" : "Needs Cleaning"} will delete all saved items, extra charges, and order notes. Do you want to continue?`,
        confirmText: "Delete Items & Change Status",
        cancelText: "Cancel",
        variant: "danger"
      });
      if (!confirmed) return;
    }
    setIsSubmitting(true);

    const isClearedStatus = status === "available" || status === "cleaning";
    const newTable: RestaurantTable = {
      id: editingTable?.id || `tbl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tableNumber: tableNumber.trim(),
      section: section.trim() || "Main Dining",
      capacity: Math.max(1, Number(capacity) || 4),
      status,
      currentOrderId: isClearedStatus ? undefined : editingTable?.currentOrderId,
      currentOrderInvoiceNumber: isClearedStatus ? undefined : editingTable?.currentOrderInvoiceNumber,
      currentOrderDraft: isClearedStatus ? undefined : editingTable?.currentOrderDraft,
      currentOrderTotal: isClearedStatus ? 0 : (editingTable?.currentOrderTotal || 0),
      runningItemsSummary: isClearedStatus ? "" : (editingTable?.runningItemsSummary || ""),
      runningItems: isClearedStatus ? [] : (editingTable?.runningItems || []),
      runningExtraCharges: isClearedStatus ? [] : (editingTable?.runningExtraCharges || []),
      runningNotes: isClearedStatus ? "" : (editingTable?.runningNotes || ""),
      runningBillingMode: isClearedStatus ? undefined : editingTable?.runningBillingMode,
      runningPartyId: isClearedStatus ? undefined : editingTable?.runningPartyId,
      runningPartyName: isClearedStatus ? undefined : editingTable?.runningPartyName,
      runningOrderUpdatedAt: isClearedStatus ? undefined : editingTable?.runningOrderUpdatedAt,
      runningWaiterName: isClearedStatus ? undefined : editingTable?.runningWaiterName,
      runningWaiterUsername: isClearedStatus ? undefined : editingTable?.runningWaiterUsername,
      sentKotItems: isClearedStatus ? [] : (editingTable?.sentKotItems || []),
      kotHistory: isClearedStatus ? [] : (editingTable?.kotHistory || [])
    };

    try {
      await onSaveTable(newTable);
      setIsAddModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || "Failed to save table. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-xs border border-slate-200">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <UtensilsCrossed className="w-6 h-6 text-emerald-600" />
            <span>Restaurant Table Management</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Configure dining tables, track Table Cleaning after bill settlement, and manage KOT orders.
          </p>
          <div className="flex flex-wrap items-center gap-2.5 mt-3 text-xs font-bold">
            <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg">
              🟢 {availableCount} Available
            </span>
            <span className="px-2.5 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg">
              🔴 {occupiedCount} Occupied
            </span>
            <span className="px-2.5 py-1 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg">
              🟡 {reservedCount} Reserved
            </span>
            <span className="px-2.5 py-1 bg-sky-50 text-sky-700 border border-sky-200 rounded-lg">
              🧹 {cleaningCount} Cleaning
            </span>
          </div>
        </div>

        {canManageTables && (
          <div className="flex items-center gap-2">
            {tables.length === 0 && onSeedTables && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSeedDefaultTables}
                className="bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white font-semibold py-2.5 px-4 rounded-xl text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Load Sample Tables</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenAdd}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 px-5 rounded-xl text-xs flex items-center gap-2 shadow-md transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Table</span>
            </button>
          </div>
        )}
      </div>

      {/* Section Filter Tabs */}
      {sections.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
          <button
            type="button"
            onClick={() => setSelectedSection("all")}
            className={`px-3.5 py-1.5 rounded-xl font-bold transition ${
              selectedSection === "all"
                ? "bg-slate-900 text-white shadow-xs"
                : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
            }`}
          >
            All Sections ({tables.length})
          </button>
          {sections.map(s => (
            <button
              key={s}
              type="button"
              onClick={() => setSelectedSection(s)}
              className={`px-3.5 py-1.5 rounded-xl font-bold transition whitespace-nowrap ${
                selectedSection === s
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              {s} ({tables.filter(t => (t.section || "Main Dining") === s).length})
            </button>
          ))}
        </div>
      )}

      {/* Tables Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {filteredTables.length === 0 ? (
          <div className="col-span-full py-16 text-center bg-white rounded-2xl border border-dashed border-slate-300">
            <UtensilsCrossed className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-700">No tables configured yet</p>
            <p className="text-xs text-slate-400 mt-1 mb-4">Add your first table or load 6 pre-configured restaurant tables.</p>
            <div className="flex items-center justify-center gap-3">
              {onSeedTables && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleSeedDefaultTables}
                  className="bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-semibold py-2 px-4 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Load 6 Sample Tables (T-1 to T-6)</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenAdd}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-4 rounded-lg text-xs cursor-pointer shadow-xs"
              >
                Create Custom Table
              </button>
            </div>
          </div>
        ) : (
          filteredTables.map((t) => {
            const isOccupied = t.status === 'occupied';
            const isReserved = t.status === 'reserved';
            const isCleaning = t.status === 'cleaning';
            return (
              <div
                key={t.id}
                className={`rounded-2xl border p-5 flex flex-col justify-between transition shadow-sm bg-white ${
                  isOccupied
                    ? "border-rose-300 ring-2 ring-rose-500/20"
                    : isReserved
                    ? "border-amber-300 ring-2 ring-amber-500/20"
                    : isCleaning
                    ? "border-sky-300 ring-2 ring-sky-500/20"
                    : "border-slate-200 hover:border-emerald-400"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <span className="font-bold text-base text-slate-900">{t.tableNumber}</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        isOccupied
                          ? "bg-rose-100 text-rose-800"
                          : isReserved
                          ? "bg-amber-100 text-amber-800"
                          : isCleaning
                          ? "bg-sky-100 text-sky-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {isCleaning ? "Needs Cleaning" : t.status}
                    </span>
                  </div>

                  <div className="py-3 space-y-1.5 text-xs text-slate-600">
                    <div className="flex items-center gap-1.5 text-slate-500">
                      <span>Section:</span>
                      <span className="font-semibold text-slate-800">{t.section || "Main Dining"}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-500">
                      <Users className="w-3.5 h-3.5" />
                      <span>Capacity:</span>
                      <span className="font-semibold text-slate-800">{t.capacity || 4} Persons</span>
                    </div>
                    {isOccupied && (
                      <div className="pt-2 border-t border-dashed border-slate-200 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-slate-400 uppercase font-semibold">Running Order / Bill:</span>
                          {t.kotHistory && t.kotHistory.length > 0 && (
                            <span className="text-[10px] font-mono font-bold bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded">
                              {t.kotHistory.length} KOT
                            </span>
                          )}
                        </div>
                        <span className="font-bold font-mono text-emerald-700 text-sm block">₹{(t.currentOrderTotal || 0).toFixed(2)}</span>
                        {t.runningItemsSummary && (
                          <p className="text-[11px] text-slate-600 truncate mt-0.5">{t.runningItemsSummary}</p>
                        )}
                        {t.runningWaiterName && (
                          <p className="text-[10px] text-slate-500 font-semibold">Waiter: {t.runningWaiterName}</p>
                        )}
                      </div>
                    )}
                    {isCleaning && (
                      <div className="pt-2 border-t border-dashed border-sky-200 text-[11px] text-sky-800 font-medium">
                        Bill settled. Clear & sanitize table before next guests arrive.
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  {isCleaning ? (
                    <button
                      type="button"
                      disabled={actionBusyId === t.id}
                      onClick={() => handleMarkCleaned(t)}
                      className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{actionBusyId === t.id ? "Updating..." : "Mark Cleaned"}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenTablePOS(t)}
                      className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer ${
                        isOccupied
                          ? "bg-rose-600 hover:bg-rose-700 text-white"
                          : "bg-emerald-600 hover:bg-emerald-700 text-white"
                      }`}
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>{isOccupied ? "View Order / Bill" : "Take Order"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveQrTable(t)}
                    className="p-2 border border-indigo-200 hover:bg-indigo-50 text-indigo-600 rounded-xl transition cursor-pointer"
                    title="Table QR Code"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                  </button>
                  {canManageTables && (
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(t)}
                      className="p-2 border border-slate-200 hover:bg-slate-100 text-slate-600 rounded-xl transition cursor-pointer"
                      title="Edit Table"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {canDeleteTables && (
                    <button
                      type="button"
                      onClick={async () => {
                        const hasUnsettledItems = hasUnsettledTableOrder(t);
                        if (hasUnsettledItems) {
                          const confirmed = await showConfirm({
                            title: "Delete Table With Running Order?",
                            message: `Table ${t.tableNumber} has items that have not been checked out. Deleting this table will also remove its saved running order. Continue?`,
                            confirmText: "Delete Table & Items",
                            cancelText: "Keep Table",
                            variant: "danger"
                          });
                          if (!confirmed) return;
                        }
                        setActionBusyId(t.id);
                        try {
                          await onDeleteTable(t.id);
                        } catch (err: any) {
                          await showAlert({
                            title: "Error Deleting Table",
                            message: err?.message || "Failed to delete table.",
                            variant: "danger"
                          });
                        } finally {
                          setActionBusyId(null);
                        }
                      }}
                      disabled={actionBusyId === t.id}
                      className="p-2 border border-rose-200 hover:bg-rose-50 disabled:opacity-60 text-rose-600 rounded-xl transition cursor-pointer"
                      title="Delete Table"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>


      {/* Table QR Code Modal */}
      {activeQrTable && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 text-center space-y-4 animate-in fade-in zoom-in duration-200">
            <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-2xl mx-auto flex items-center justify-center">
              <QrCode className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Table {activeQrTable.tableNumber} QR Code</h3>
              <p className="text-xs text-slate-500 mt-0.5">Section: {activeQrTable.section || "Main Dining"}</p>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col items-center justify-center">
              {(() => {
                const hotelSlug = (business?.name || "hotel").toLowerCase().replace(/[^a-z0-9]/g, "_");
                const clientParam = business?.clientId || hotelSlug;
                const qrTargetUrl = `${window.location.origin}/?table=${encodeURIComponent(activeQrTable.id)}&client=${encodeURIComponent(clientParam)}`;
                return (
                  <>
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(qrTargetUrl)}`}
                      alt="Table QR Code"
                      className="w-44 h-44 object-contain bg-white p-2 rounded-lg border border-slate-200 shadow-xs"
                    />
                    <p className="text-[10px] font-mono text-slate-500 mt-2 break-all select-all">
                      {qrTargetUrl}
                    </p>
                  </>
                );
              })()}
            </div>
            <div className="flex items-center gap-2 pt-2">
              {(() => {
                const hotelSlug = (business?.name || "hotel").toLowerCase().replace(/[^a-z0-9]/g, "_");
                const clientParam = business?.clientId || hotelSlug;
                const qrTargetUrl = `${window.location.origin}/?table=${encodeURIComponent(activeQrTable.id)}&client=${encodeURIComponent(clientParam)}`;
                return (
                  <a
                    href={`https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(qrTargetUrl)}`}
                    target="_blank"
                    rel="noreferrer"
                    download={`Table-${activeQrTable.tableNumber}-QR.png`}
                    className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md text-center transition"
                  >
                    Download Print QR
                  </a>
                );
              })()}
              <button
                type="button"
                onClick={() => setActiveQrTable(null)}
                className="px-4 py-2.5 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Table Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4 animate-in fade-in zoom-in duration-200">
            <h3 className="text-lg font-bold text-slate-900">
              {editingTable ? "Edit Table" : "Create Table"}
            </h3>

            {formError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Table Name / Number</label>
                <input
                  type="text"
                  required
                  value={tableNumber}
                  onChange={(e) => setTableNumber(e.target.value)}
                  placeholder="e.g. Table 1 or AC-3"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Section / Hall</label>
                <input
                  type="text"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder="e.g. Main Dining, AC Hall, Family Room"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Capacity (Persons)</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={capacity}
                  onChange={(e) => setCapacity(parseInt(e.target.value) || 4)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold outline-none focus:border-emerald-500 bg-white"
                >
                  <option value="available">Available</option>
                  <option value="occupied">Occupied</option>
                  <option value="reserved">Reserved</option>
                  <option value="cleaning">Needs Cleaning</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold shadow-md cursor-pointer"
                >
                  {isSubmitting ? "Saving..." : "Save Table"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
