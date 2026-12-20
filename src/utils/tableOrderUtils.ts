/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Item, RestaurantTable, SentKotItemSnapshot, TableKotLogEntry, TableRunningOrderItem } from "../types.js";

export function sanitizeRunningOrderItem(raw: any): TableRunningOrderItem | null {
  if (!raw || typeof raw !== "object") return null;

  const itemId = String(raw.itemId || "").trim();
  const itemName = raw.itemName ? String(raw.itemName).trim() : undefined;
  if (!itemId && !itemName) return null;

  const quantity = Math.max(0, Number(raw.quantity) || 0);
  if (quantity <= 0) return null;

  const customPriceRaw =
    raw.customPrice !== undefined && raw.customPrice !== null
      ? Number(raw.customPrice)
      : Number(raw.price);
  const customPrice = Number.isFinite(customPriceRaw) && customPriceRaw >= 0 ? customPriceRaw : 0;

  const discountRaw = Number(raw.discount);
  const discount = Number.isFinite(discountRaw) && discountRaw >= 0 ? discountRaw : 0;

  const discountType: 'percent' | 'amount' =
    raw.discountType === 'amount' ? 'amount' : 'percent';

  const gstRaw = Number(raw.gstRate);
  const gstRate = Number.isFinite(gstRaw) && gstRaw >= 0 ? gstRaw : 0;

  const portionLabel: 'Full' | 'Half' | undefined =
    raw.portionLabel === 'Half' ? 'Half' : raw.portionLabel === 'Full' ? 'Full' : undefined;

  return {
    itemId: itemId || `item_${itemName?.toLowerCase().replace(/[^a-z0-9]+/g, "_") || "line"}`,
    itemName,
    hsn: raw.hsn ? String(raw.hsn).trim() : undefined,
    unit: raw.unit ? String(raw.unit).trim() : undefined,
    quantity,
    customPrice,
    discount,
    discountType,
    gstRate,
    portionLabel
  };
}

export function sanitizeRunningExtraCharges(raw: any): Array<{ title: string; amount: number }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((ec: any) => ({
      title: String(ec?.title || "").trim(),
      amount: Number(ec?.amount) || 0
    }))
    .filter((ec) => ec.title !== "" || ec.amount !== 0);
}

export function buildRunningItemsSummary(
  items: TableRunningOrderItem[],
  catalogItems?: Item[]
): string {
  return items
    .map((line) => {
      const matched = catalogItems?.find(
        (it) =>
          it.id === line.itemId ||
          (line.itemName && it.name.toLowerCase() === line.itemName.toLowerCase())
      );
      const baseName = line.itemName || matched?.name || "Item";
      const displayName =
        line.portionLabel === "Half" && !baseName.toLowerCase().includes("(half)")
          ? `${baseName} (Half)`
          : baseName;
      return `${line.quantity}x ${displayName}`;
    })
    .join(", ");
}

export function computeFallbackRunningTotal(
  runningItems: TableRunningOrderItem[],
  extraCharges: Array<{ title: string; amount: number }>,
  billingMode?: 'gst' | 'non_gst'
): number {
  const linesTotal = runningItems.reduce((sum, line) => {
    const gross = (line.quantity || 0) * (line.customPrice || 0);
    const disc =
      line.discountType === 'amount'
        ? Math.min(gross, Math.max(0, line.discount || 0))
        : (gross * Math.min(100, Math.max(0, line.discount || 0))) / 100;
    const taxable = Math.max(0, gross - disc);
    const effectiveGst = billingMode === 'non_gst' ? 0 : Math.max(0, line.gstRate || 0);
    const tax = taxable * (effectiveGst / 100);
    return sum + taxable + tax;
  }, 0);

  const extraSum = extraCharges.reduce((sum, ec) => sum + (Number(ec.amount) || 0), 0);
  return Math.round((linesTotal + extraSum) * 100) / 100;
}

export function sanitizeRestaurantTable(tbl: any, idx = 0): RestaurantTable {
  const id = String(tbl?.id || `tbl_${idx + 1}`);
  const tableNumber = String(tbl?.tableNumber || `T-${idx + 1}`).trim() || `T-${idx + 1}`;
  const section = String(tbl?.section || "Main Dining").trim() || "Main Dining";
  const capacity = Math.max(1, Number(tbl?.capacity) || 4);
  const status = (["available", "occupied", "reserved", "cleaning"].includes(tbl?.status)
    ? tbl.status
    : "available") as RestaurantTable["status"];

  const isClearedState = status === "available" || status === "cleaning";
  if (isClearedState) {
    return {
      id,
      tableNumber,
      section,
      capacity,
      status,
      currentOrderId: undefined,
      currentOrderInvoiceNumber: undefined,
      currentOrderDraft: undefined,
      currentOrderTotal: 0,
      runningItemsSummary:
        status === "cleaning"
          ? String(tbl?.runningItemsSummary || "Bill Settled - Ready for Cleaning")
          : "",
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
    };
  }

  const rawRunningItems = Array.isArray(tbl?.runningItems)
    ? tbl.runningItems
    : Array.isArray(tbl?.currentOrderItems)
    ? tbl.currentOrderItems
    : [];
  const runningItems = rawRunningItems
    .map((item: any) => sanitizeRunningOrderItem(item))
    .filter((x: TableRunningOrderItem | null): x is TableRunningOrderItem => x !== null);

  const runningExtraCharges = sanitizeRunningExtraCharges(
    Array.isArray(tbl?.runningExtraCharges) ? tbl.runningExtraCharges : tbl?.currentOrderExtraCharges
  );
  const runningBillingMode: 'gst' | 'non_gst' | undefined =
    tbl?.runningBillingMode === 'non_gst'
      ? 'non_gst'
      : tbl?.runningBillingMode === 'gst'
      ? 'gst'
      : undefined;

  const rawTotal = Number(tbl?.currentOrderTotal);
  const currentOrderTotal =
    Number.isFinite(rawTotal) && rawTotal > 0
      ? Math.round(rawTotal * 100) / 100
      : runningItems.length > 0
      ? computeFallbackRunningTotal(runningItems, runningExtraCharges, runningBillingMode)
      : 0;

  const rawSummary = tbl?.runningItemsSummary ? String(tbl.runningItemsSummary).trim() : "";
  const runningItemsSummary =
    rawSummary || (runningItems.length > 0 ? buildRunningItemsSummary(runningItems) : undefined);

  const currentOrderId = tbl?.currentOrderId
    ? String(tbl.currentOrderId)
    : status === "occupied" && runningItems.length > 0
    ? `kot_${id}`
    : undefined;

  const sentKotItems: SentKotItemSnapshot[] = Array.isArray(tbl?.sentKotItems)
    ? tbl.sentKotItems
        .filter((s: any) => s && (s.itemId || s.itemName) && Number(s.quantity) > 0)
        .map((s: any) => ({
          key: String(s.key || buildKotItemKey(String(s.itemId || s.itemName), s.portionLabel)),
          itemId: String(s.itemId || ""),
          itemName: String(s.itemName || "Item"),
          portionLabel: s.portionLabel === "Half" ? "Half" : s.portionLabel === "Full" ? "Full" : undefined,
          quantity: Math.max(0, Number(s.quantity) || 0),
          kitchenStation: s.kitchenStation ? String(s.kitchenStation) : undefined
        }))
    : [];

  const kotHistory: TableKotLogEntry[] = Array.isArray(tbl?.kotHistory)
    ? tbl.kotHistory
        .filter((k: any) => k && k.kotNumber)
        .map((k: any) => ({
          kotNumber: String(k.kotNumber),
          printedAt: String(k.printedAt || ""),
          kitchenStation: k.kitchenStation ? String(k.kitchenStation) : undefined,
          printerName: k.printerName ? String(k.printerName) : undefined,
          waiterName: k.waiterName ? String(k.waiterName) : undefined,
          itemCount: Number(k.itemCount) || 0,
          summary: String(k.summary || "")
        }))
    : [];

  return {
    id,
    tableNumber,
    section,
    capacity,
    status,
    currentOrderId,
    currentOrderInvoiceNumber: tbl?.currentOrderInvoiceNumber ? String(tbl.currentOrderInvoiceNumber) : undefined,
    currentOrderDraft: tbl?.currentOrderDraft && typeof tbl.currentOrderDraft === "object" ? { ...tbl.currentOrderDraft } : undefined,
    currentOrderTotal,
    runningItemsSummary,
    runningItems,
    runningExtraCharges,
    runningNotes: tbl?.runningNotes ? String(tbl.runningNotes) : tbl?.currentOrderNotes ? String(tbl.currentOrderNotes) : "",
    runningBillingMode: runningBillingMode || (tbl?.currentOrderDraft?.billingMode === "non_gst" ? "non_gst" : tbl?.currentOrderDraft?.billingMode === "gst" ? "gst" : undefined),
    runningPartyId: tbl?.runningPartyId ? String(tbl.runningPartyId) : tbl?.currentOrderDraft?.selectedPartyId ? String(tbl.currentOrderDraft.selectedPartyId) : undefined,
    runningPartyName: tbl?.runningPartyName ? String(tbl.runningPartyName) : tbl?.currentOrderDraft?.partyName ? String(tbl.currentOrderDraft.partyName) : undefined,
    runningOrderUpdatedAt: tbl?.runningOrderUpdatedAt
      ? String(tbl.runningOrderUpdatedAt)
      : undefined,
    runningWaiterName: tbl?.runningWaiterName ? String(tbl.runningWaiterName) : undefined,
    runningWaiterUsername: tbl?.runningWaiterUsername ? String(tbl.runningWaiterUsername) : undefined,
    sentKotItems,
    kotHistory
  };
}

export function buildKotItemKey(itemIdOrName: string, portionLabel?: 'Full' | 'Half'): string {
  const base = String(itemIdOrName || "item").trim().toLowerCase();
  const portion = portionLabel === 'Half' ? 'half' : 'full';
  return `${base}::${portion}`;
}

export function restoreRunningLinesFromTable(
  tbl: RestaurantTable,
  catalogItems: Item[],
  effectiveGstResolver?: (itemGstRate: number | undefined) => number
): TableRunningOrderItem[] {
  if (Array.isArray(tbl.runningItems) && tbl.runningItems.length > 0) {
    const restored: TableRunningOrderItem[] = [];
    for (const raw of tbl.runningItems) {
      const sanitized = sanitizeRunningOrderItem(raw);
      if (!sanitized) continue;

      const matched = catalogItems.find(
        (it) =>
          it.id === sanitized.itemId ||
          (sanitized.itemName &&
            it.name.toLowerCase() ===
              sanitized.itemName.replace(/\s*\(half\)\s*$/i, "").trim().toLowerCase())
      );

      restored.push({
        ...sanitized,
        itemId: matched?.id || sanitized.itemId,
        itemName: sanitized.itemName || matched?.name || "Item",
        hsn: sanitized.hsn || matched?.hsn,
        unit: sanitized.unit || matched?.unit
      });
    }
    if (restored.length > 0) return restored;
  }

  // Fallback for legacy occupied tables that only stored runningItemsSummary
  if (tbl.status === "occupied" && tbl.runningItemsSummary) {
    const parts = tbl.runningItemsSummary
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const parsed: Array<{ qty: number; name: string; isHalf: boolean; matched?: Item }> = [];
    for (const part of parts) {
      const m = part.match(/^(\d+(?:\.\d+)?)\s*x\s+(.+)$/i);
      if (!m) continue;
      const qty = Math.max(0.01, Number(m[1]) || 1);
      const rawName = m[2].trim();
      const isHalf = /\(half\)\s*$/i.test(rawName);
      const cleanName = rawName.replace(/\s*\(half\)\s*$/i, "").trim();
      const matched = catalogItems.find(
        (it) => it.name.toLowerCase() === cleanName.toLowerCase() || it.name.toLowerCase() === rawName.toLowerCase()
      );
      parsed.push({ qty, name: cleanName, isHalf, matched });
    }

    if (parsed.length > 0) {
      const totalQty = parsed.reduce((acc, p) => acc + p.qty, 0) || 1;
      const fallbackUnitRate =
        tbl.currentOrderTotal && tbl.currentOrderTotal > 0
          ? Math.round((tbl.currentOrderTotal / totalQty) * 100) / 100
          : 0;

      return parsed.map((p, i) => {
        const matched = p.matched;
        const unitPrice = matched
          ? p.isHalf && matched.halfPrice
            ? matched.halfPrice
            : matched.salePrice
          : fallbackUnitRate;
        const gstRate = matched
          ? effectiveGstResolver
            ? effectiveGstResolver(matched.gstRate)
            : matched.gstRate || 0
          : 0;

        return {
          itemId: matched?.id || `legacy_tbl_${tbl.id}_${i}`,
          itemName: matched?.name || p.name,
          hsn: matched?.hsn || "9999",
          unit: matched?.unit || "PCS",
          quantity: p.qty,
          customPrice: unitPrice,
          discount: 0,
          discountType: "percent",
          gstRate,
          portionLabel: p.isHalf ? "Half" : undefined
        };
      });
    }
  }

  return [];
}
