/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from "react";
import { Utensils, Printer, X, ChefHat, CheckCircle2, Layers } from "lucide-react";
import { BusinessProfile, KitchenStationConfig, SentKotItemSnapshot, TableKotLogEntry } from "../types.js";
import { buildKotItemKey } from "../utils/tableOrderUtils.js";

export interface KOTLineItem {
  itemId?: string;
  name: string;
  quantity: number;
  unit?: string;
  notes?: string;
  kitchenStation?: string;
  portionLabel?: 'Full' | 'Half';
}

interface KOTPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  business: BusinessProfile;
  tableNumber: string;
  orderType: 'dine_in' | 'takeaway' | 'delivery';
  items: KOTLineItem[];
  kotNumber?: string;
  notes?: string;
  waiterName?: string;
  sentKotItems?: SentKotItemSnapshot[];
  onKotDispatched?: (
    fullSnapshot: SentKotItemSnapshot[],
    logEntries: TableKotLogEntry[]
  ) => Promise<void> | void;
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildThermalKotHtml(params: {
  businessName: string;
  stationName: string;
  tableNumber: string;
  orderTypeLabel: string;
  kotNumber: string;
  dateStr: string;
  timeStr: string;
  waiterName?: string;
  isDelta: boolean;
  items: KOTLineItem[];
  notes?: string;
  paperWidth?: '58mm' | '80mm';
}): string {
  const widthCss = params.paperWidth === "58mm" ? "58mm" : "80mm";
  const rowsHtml = params.items
    .map(
      (it) => `
      <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed #888;font-size:12px;">
        <div style="width:38px;font-weight:900;font-size:14px;">${it.quantity}</div>
        <div style="flex:1;">
          <div style="font-weight:700;text-transform:uppercase;">${escapeHtml(it.name)}</div>
          ${it.notes ? `<div style="font-size:10px;font-style:italic;">Note: ${escapeHtml(it.notes)}</div>` : ""}
        </div>
      </div>`
    )
    .join("");

  return `<!DOCTYPE html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>KOT #${escapeHtml(params.kotNumber)} - ${escapeHtml(params.stationName)}</title>
      <style>
        @page { margin: 2mm; }
        body { font-family: 'Courier New', monospace; width: ${widthCss}; margin: 0 auto; color: #000; padding: 4px; }
      </style>
    </head>
    <body>
      <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:6px;">
        <div style="font-weight:900;font-size:13px;text-transform:uppercase;">${escapeHtml(params.businessName)}</div>
        <div style="background:#000;color:#fff;font-weight:900;font-size:11px;padding:2px 6px;display:inline-block;margin-top:4px;">
          ${escapeHtml(params.stationName)} KOT ${params.isDelta ? "(NEW ITEMS)" : "(FULL)"}
        </div>
      </div>
      <div style="padding:6px 0;border-bottom:1px solid #000;font-size:11px;">
        <div style="display:flex;justify-content:space-between;font-weight:900;font-size:14px;">
          <span>TABLE:</span><span>${escapeHtml(params.tableNumber || "Takeaway")}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-weight:700;">
          <span>TYPE:</span><span>${escapeHtml(params.orderTypeLabel)}</span>
        </div>
        ${params.waiterName ? `<div style="display:flex;justify-content:space-between;"><span>WAITER:</span><span>${escapeHtml(params.waiterName)}</span></div>` : ""}
        <div style="display:flex;justify-content:space-between;font-size:10px;">
          <span>#${escapeHtml(params.kotNumber)}</span><span>${escapeHtml(params.dateStr)} ${escapeHtml(params.timeStr)}</span>
        </div>
      </div>
      <div style="padding:4px 0;border-bottom:2px solid #000;">
        <div style="display:flex;justify-content:space-between;font-weight:900;font-size:11px;border-bottom:1px solid #000;padding-bottom:2px;">
          <span style="width:38px;">QTY</span><span style="flex:1;">ITEM</span>
        </div>
        ${rowsHtml}
      </div>
      ${params.notes ? `<div style="padding:4px 0;font-size:11px;border-bottom:1px solid #000;"><strong>Note:</strong> ${escapeHtml(params.notes)}</div>` : ""}
      <div style="text-align:center;font-size:10px;font-weight:700;padding-top:6px;">*** KITCHEN COPY ***</div>
    </body>
  </html>`;
}

export default function KOTPrintModal({
  isOpen,
  onClose,
  business,
  tableNumber,
  orderType,
  items,
  kotNumber,
  notes,
  waiterName,
  sentKotItems = [],
  onKotDispatched
}: KOTPrintModalProps) {
  const deltaComputation = useMemo(() => {
    const sentMap = new Map<string, number>();
    (sentKotItems || []).forEach((s) => {
      const k = s.key || buildKotItemKey(s.itemId || s.itemName, s.portionLabel);
      sentMap.set(k, (sentMap.get(k) || 0) + (Number(s.quantity) || 0));
    });

    const deltaList: KOTLineItem[] = [];
    items.forEach((it) => {
      const key = buildKotItemKey(it.itemId || it.name, it.portionLabel);
      const alreadySent = sentMap.get(key) || 0;
      const diff = Number(it.quantity || 0) - alreadySent;
      if (diff > 0) {
        deltaList.push({ ...it, quantity: parseFloat(diff.toFixed(3)) });
      }
    });

    return {
      hasPreviousKot: (sentKotItems || []).length > 0,
      deltaItems: deltaList
    };
  }, [items, sentKotItems]);

  const [kotMode, setKotMode] = useState<'delta' | 'full'>(() =>
    deltaComputation.hasPreviousKot && deltaComputation.deltaItems.length > 0 ? 'delta' : 'full'
  );
  const [dispatchNotice, setDispatchNotice] = useState<string>("");

  const activeItems = useMemo(() => {
    if (kotMode === 'delta' && deltaComputation.deltaItems.length > 0) {
      return deltaComputation.deltaItems;
    }
    return items;
  }, [kotMode, deltaComputation.deltaItems, items]);

  const stationGroups = useMemo(() => {
    const map = new Map<string, KOTLineItem[]>();
    activeItems.forEach((it) => {
      const station = (it.kitchenStation || "").trim() || "Main Kitchen";
      if (!map.has(station)) map.set(station, []);
      map.get(station)!.push(it);
    });
    const configs = business?.kitchenStationsConfig || [];
    return Array.from(map.entries()).map(([stationName, stationItems]) => {
      const matchedCfg: KitchenStationConfig | undefined = configs.find(
        (c) => c.name.toLowerCase() === stationName.toLowerCase()
      );
      return {
        stationName,
        stationItems,
        printerName: matchedCfg?.printerName || "",
        paperWidth: matchedCfg?.paperWidth || "80mm"
      };
    });
  }, [activeItems, business?.kitchenStationsConfig]);

  if (!isOpen) return null;

  const baseKotNumber = kotNumber || `KOT-${Date.now().toString().slice(-4)}`;
  const currentTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const currentDate = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

  const orderTypeLabel = orderType === 'dine_in'
    ? 'DINE-IN'
    : orderType === 'takeaway'
    ? 'PARCEL / TAKEAWAY'
    : 'HOME DELIVERY';

  const recordDispatch = async (stationsDispatched: typeof stationGroups) => {
    if (!onKotDispatched) return;
    const fullSnapshot: SentKotItemSnapshot[] = items.map((it) => {
      const itemId = it.itemId || it.name;
      return {
        key: buildKotItemKey(itemId, it.portionLabel),
        itemId,
        itemName: it.name,
        portionLabel: it.portionLabel,
        quantity: Number(it.quantity) || 0,
        kitchenStation: (it.kitchenStation || "").trim() || "Main Kitchen"
      };
    });
    const nowIso = new Date().toISOString();
    const logEntries: TableKotLogEntry[] = stationsDispatched.map((grp, idx) => ({
      kotNumber: stationsDispatched.length > 1 ? `${baseKotNumber}-${idx + 1}` : baseKotNumber,
      printedAt: nowIso,
      kitchenStation: grp.stationName,
      printerName: grp.printerName || undefined,
      waiterName: waiterName || undefined,
      itemCount: grp.stationItems.reduce((sum, si) => sum + (Number(si.quantity) || 0), 0),
      summary: grp.stationItems.map((si) => `${si.quantity}x ${si.name}`).join(", ")
    }));
    await onKotDispatched(fullSnapshot, logEntries);
  };

  const handlePrintAllKitchens = async () => {
    const electronApi = (window as any).electronAPI;
    if (electronApi?.printKotHtml) {
      let printedCount = 0;
      for (let i = 0; i < stationGroups.length; i++) {
        const grp = stationGroups[i];
        const kotCode = stationGroups.length > 1 ? `${baseKotNumber}-${i + 1}` : baseKotNumber;
        const html = buildThermalKotHtml({
          businessName: business.name || "RESTAURANT & CAFE",
          stationName: grp.stationName,
          tableNumber,
          orderTypeLabel,
          kotNumber: kotCode,
          dateStr: currentDate,
          timeStr: currentTime,
          waiterName,
          isDelta: kotMode === 'delta' && deltaComputation.hasPreviousKot,
          items: grp.stationItems,
          notes,
          paperWidth: grp.paperWidth
        });
        const res = await electronApi.printKotHtml(html, grp.printerName || undefined);
        if (res?.success) printedCount++;
      }
      await recordDispatch(stationGroups);
      setDispatchNotice(`Dispatched ${printedCount}/${stationGroups.length} Kitchen KOT slip(s) to thermal printer(s)!`);
      return;
    }

    window.print();
    await recordDispatch(stationGroups);
    setDispatchNotice(`Dispatched ${stationGroups.length} Kitchen KOT slip(s)!`);
  };

  const handlePrintSingleStation = async (grp: (typeof stationGroups)[number], idx: number) => {
    const kotCode = stationGroups.length > 1 ? `${baseKotNumber}-${idx + 1}` : baseKotNumber;
    const electronApi = (window as any).electronAPI;
    if (electronApi?.printKotHtml) {
      const html = buildThermalKotHtml({
        businessName: business.name || "RESTAURANT & CAFE",
        stationName: grp.stationName,
        tableNumber,
        orderTypeLabel,
        kotNumber: kotCode,
        dateStr: currentDate,
        timeStr: currentTime,
        waiterName,
        isDelta: kotMode === 'delta' && deltaComputation.hasPreviousKot,
        items: grp.stationItems,
        notes,
        paperWidth: grp.paperWidth
      });
      await electronApi.printKotHtml(html, grp.printerName || undefined);
    } else {
      window.print();
    }
    await recordDispatch([grp]);
    setDispatchNotice(`Printed KOT for ${grp.stationName}${grp.printerName ? ` (${grp.printerName})` : ""}`);
  };

  return (
    <div id="kot-print-modal-root" className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200 animate-scale-in">

        {/* Modal Toolbar */}
        <div className="bg-amber-950 text-white p-4 flex flex-wrap items-center justify-between gap-3 shrink-0 no-print">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center">
              <Utensils className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm leading-tight">Multi-Kitchen Order Tickets (KOT)</h3>
              <p className="text-[11px] text-amber-200/80 font-mono">
                #{baseKotNumber} • Table {tableNumber} • {stationGroups.length} Kitchen Station{stationGroups.length === 1 ? "" : "s"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {deltaComputation.hasPreviousKot && (
              <div className="inline-flex rounded-lg bg-black/30 p-0.5 text-[11px] font-bold">
                <button
                  id="kot-mode-delta-btn"
                  type="button"
                  onClick={() => setKotMode('delta')}
                  disabled={deltaComputation.deltaItems.length === 0}
                  className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                    kotMode === 'delta'
                      ? "bg-amber-500 text-black"
                      : "text-amber-100 hover:bg-white/10 disabled:opacity-40"
                  }`}
                >
                  New Items ({deltaComputation.deltaItems.length})
                </button>
                <button
                  id="kot-mode-full-btn"
                  type="button"
                  onClick={() => setKotMode('full')}
                  className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                    kotMode === 'full' ? "bg-white text-slate-900" : "text-amber-100 hover:bg-white/10"
                  }`}
                >
                  Full Order ({items.length})
                </button>
              </div>
            )}

            <button
              id="kot-print-all-btn"
              type="button"
              onClick={handlePrintAllKitchens}
              className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print {stationGroups.length > 1 ? `All (${stationGroups.length} Kitchens)` : "KOT"}</span>
            </button>
            <button
              id="kot-close-btn"
              type="button"
              title="Close KOT Preview"
              onClick={onClose}
              className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {dispatchNotice && (
          <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between no-print">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{dispatchNotice}</span>
            </span>
          </div>
        )}

        {/* Printable Multi-Kitchen Thermal Slips Grid */}
        <div className="p-5 overflow-y-auto bg-slate-100 grid grid-cols-1 md:grid-cols-2 gap-5 justify-items-center">
          {stationGroups.map((grp, grpIdx) => {
            const stationKotNo = stationGroups.length > 1 ? `${baseKotNumber}-${grpIdx + 1}` : baseKotNumber;
            return (
              <div key={grp.stationName} className="w-full max-w-[330px] flex flex-col gap-2">
                {/* Per-station dispatch header (hidden on print) */}
                <div className="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs no-print">
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <ChefHat className="w-3.5 h-3.5 text-amber-600" />
                      <span className="truncate">{grp.stationName}</span>
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono truncate">
                      Printer: {grp.printerName || "Default Thermal / Browser"}
                    </div>
                  </div>
                  <button
                    id={`kot-print-station-${grpIdx}-btn`}
                    type="button"
                    onClick={() => handlePrintSingleStation(grp, grpIdx)}
                    className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Printer className="w-3 h-3" />
                    <span>Send</span>
                  </button>
                </div>

                {/* Printable Slip */}
                <div
                  data-kot-station={grp.stationName}
                  className="bg-white border-2 border-dashed border-slate-300 p-4 rounded-lg w-full text-black font-mono shadow-sm printable-content"
                >
                  <div className="text-center pb-2 border-b-2 border-black">
                    <h2 className="font-black text-sm uppercase tracking-wide">{business.name || "RESTAURANT & CAFE"}</h2>
                    <div className="inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 bg-black text-white text-[11px] font-black uppercase tracking-wider rounded">
                      <Layers className="w-3 h-3" />
                      <span>
                        {grp.stationName} KOT {kotMode === 'delta' && deltaComputation.hasPreviousKot ? "(NEW ITEMS)" : ""}
                      </span>
                    </div>
                  </div>

                  <div className="py-2.5 border-b border-black text-xs space-y-1">
                    <div className="flex justify-between items-center text-sm font-black">
                      <span>TABLE:</span>
                      <span className="text-lg bg-slate-100 px-2 py-0.5 rounded border border-slate-400">{tableNumber || "Takeaway"}</span>
                    </div>
                    <div className="flex justify-between font-bold text-[11px]">
                      <span>TYPE:</span>
                      <span className="uppercase">{orderTypeLabel}</span>
                    </div>
                    {waiterName && (
                      <div className="flex justify-between text-[11px] font-bold">
                        <span>WAITER:</span>
                        <span>{waiterName}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-[10px] text-slate-700">
                      <span>TOKEN: #{stationKotNo}</span>
                      <span>{currentDate} {currentTime}</span>
                    </div>
                  </div>

                  <div className="py-2.5 border-b-2 border-black">
                    <div className="flex justify-between font-black text-xs pb-1 border-b border-black">
                      <span className="w-12 text-center">QTY</span>
                      <span className="flex-1 pl-2">ITEM DESCRIPTION</span>
                    </div>
                    <div className="divide-y divide-dashed divide-slate-300">
                      {grp.stationItems.map((it, idx) => (
                        <div key={idx} className="flex justify-between py-1.5 text-xs">
                          <span className="w-12 text-center font-black text-sm">{it.quantity}</span>
                          <div className="flex-1 pl-2">
                            <span className="font-bold uppercase text-[12px]">{it.name}</span>
                            {it.notes && (
                              <p className="text-[10px] italic text-slate-600 mt-0.5">Note: {it.notes}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {notes && (
                    <div className="py-2 border-b border-black text-[11px]">
                      <span className="font-bold block">Chef Instructions:</span>
                      <p className="italic text-slate-800">{notes}</p>
                    </div>
                  )}

                  <div className="pt-2 text-center text-[10px] font-bold text-slate-600 uppercase">
                    *** {grp.stationName.toUpperCase()} DISPATCH ***
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
