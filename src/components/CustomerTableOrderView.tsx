/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useState } from "react";
import { Plus, Minus, CheckCircle2, AlertCircle, Send, ShoppingBag, Clock, ChefHat, Sparkles } from "lucide-react";

interface MenuItem {
  id: string;
  name: string;
  category: string;
  salePrice: number;
  dietaryType?: "veg" | "non_veg" | "egg" | "beverage";
  description?: string;
  unit?: string;
}

interface TableDetails {
  id: string;
  tableNumber: string;
  section?: string;
  status: string;
  currentOrderTotal: number;
  runningItems?: Array<{ itemName: string; quantity: number; customPrice: number }>;
  kotHistory?: Array<{ kotNumber: string; printedAt: string; summary: string }>;
}

interface CustomerTableOrderViewProps {
  tableId?: string;
}

export default function CustomerTableOrderView({ tableId: initialTableId }: CustomerTableOrderViewProps) {
  const [tableId, setTableId] = useState<string>("");
  const [clientId, setClientId] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState<string>("Restaurant & Cafe");
  const [tableDetails, setTableDetails] = useState<TableDetails | null>(null);
  const [dishes, setDishes] = useState<MenuItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [dietaryFilter, setDietaryFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [cart, setCart] = useState<Record<string, { item: MenuItem; qty: number; notes: string }>>({});
  const [guestName, setGuestName] = useState<string>("");
  const [cookingNotes, setCookingNotes] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [orderConfirmation, setOrderConfirmation] = useState<{
    kotNumber: string;
    itemsCount: number;
    tableNumber: string;
    totalAmount: number;
  } | null>(null);
  const [showRunningOrder, setShowRunningOrder] = useState<boolean>(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const resolvedTableId = initialTableId || params.get("table") || params.get("tableId") || "";
    const resolvedClientId = params.get("client") || params.get("clientId") || params.get("tenant") || "";
    setTableId(resolvedTableId);
    setClientId(resolvedClientId);

    if (!resolvedTableId) {
      setErrorMsg("Missing or invalid table QR link. Please scan the QR code located on your table.");
      setLoading(false);
      return;
    }

    loadMenu(resolvedTableId, resolvedClientId);
  }, [initialTableId]);

  const loadMenu = async (tid: string, cid: string) => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const queryParam = cid ? `&clientId=${encodeURIComponent(cid)}` : "";
      const res = await fetch(`/api/public/table-menu?tableId=${encodeURIComponent(tid)}${queryParam}`);
      if (res.ok) {
        const data = await res.json();
        setRestaurantName(data.restaurant?.name || "Restaurant & Cafe");
        setTableDetails(data.table);
        setDishes(data.dishes || []);
      } else {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Table ${tid} not found in this restaurant.`);
      }
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to load restaurant menu. Please ask your server for assistance.");
    } finally {
      setLoading(false);
    }
  };

  const categories = ["All", ...Array.from(new Set(dishes.map((d) => d.category || "General")))];

  const filteredDishes = dishes.filter((dish) => {
    const matchCategory = selectedCategory === "All" || (dish.category || "General") === selectedCategory;
    const matchDietary = dietaryFilter === "all" || dish.dietaryType === dietaryFilter;
    const matchSearch =
      dish.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (dish.description || "").toLowerCase().includes(searchQuery.toLowerCase());
    return matchCategory && matchDietary && matchSearch;
  });

  const updateCart = (item: MenuItem, delta: number) => {
    setCart((prev) => {
      const copy = { ...prev };
      const current = copy[item.id] || { item, qty: 0, notes: "" };
      const newQty = current.qty + delta;
      if (newQty <= 0) {
        delete copy[item.id];
      } else {
        copy[item.id] = { ...current, qty: newQty };
      }
      return copy;
    });
  };

  const cartList = Object.values(cart);
  const totalCartQty = cartList.reduce((acc, c) => acc + c.qty, 0);
  const cartSubtotal = cartList.reduce((acc, c) => acc + c.item.salePrice * c.qty, 0);

  const handleSendOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartList.length === 0 || !tableId) return;

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const payload = {
        tableId,
        clientId: clientId || undefined,
        customerName: guestName.trim() || undefined,
        notes: cookingNotes.trim() || undefined,
        lines: cartList.map((c) => ({
          itemId: c.item.id,
          itemName: c.item.name,
          price: c.item.salePrice,
          quantity: c.qty,
          notes: c.notes || undefined
        }))
      };

      const res = await fetch("/api/public/table-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to submit order.");
      }

      const result = await res.json();
      setOrderConfirmation({
        kotNumber: result.kotNumber,
        itemsCount: totalCartQty,
        tableNumber: result.tableNumber || tableDetails?.tableNumber || tableId,
        totalAmount: result.currentOrderTotal || cartSubtotal
      });
      setCart({});
      setCookingNotes("");
      // Refresh table details in background
      loadMenu(tableId, clientId);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to place order. Please inform your server.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 text-center select-none">
        <div className="w-14 h-14 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4"></div>
        <h2 className="text-base font-bold tracking-wide">Loading Table Menu...</h2>
        <p className="text-xs text-slate-400 mt-1">Connecting to kitchen ordering system</p>
      </div>
    );
  }

  if (errorMsg && !tableDetails) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 text-center select-none">
        <div className="w-16 h-16 bg-rose-500/20 text-rose-400 rounded-3xl flex items-center justify-center mb-4 border border-rose-500/30">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-lg font-bold text-slate-100">Table QR Not Found</h2>
        <p className="text-xs text-slate-400 mt-2 max-w-xs">{errorMsg}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (orderConfirmation) {
    return (
      <div className="min-h-screen bg-emerald-950 text-white flex flex-col items-center justify-center p-6 text-center select-none animate-in fade-in zoom-in duration-200">
        <div className="w-20 h-20 bg-emerald-500 text-emerald-950 rounded-full flex items-center justify-center mb-5 shadow-2xl">
          <CheckCircle2 className="w-12 h-12" />
        </div>
        <h1 className="text-2xl font-black tracking-tight">Order Sent to Kitchen!</h1>
        <p className="text-xs text-emerald-200 mt-2 max-w-xs">
          Your order for <strong className="text-white">Table {orderConfirmation.tableNumber}</strong> has been received by the chefs.
        </p>

        <div className="mt-6 p-4 bg-emerald-900/60 border border-emerald-500/40 rounded-2xl max-w-xs w-full text-left text-xs space-y-2.5 shadow-lg">
          <div className="flex justify-between items-center pb-2 border-b border-emerald-800">
            <span className="text-emerald-300 font-medium">Ticket Reference:</span>
            <span className="font-mono font-bold text-white bg-emerald-800 px-2 py-0.5 rounded text-[11px]">
              {orderConfirmation.kotNumber}
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-emerald-300 font-medium">Items Ordered:</span>
            <span className="font-bold text-white">{orderConfirmation.itemsCount} dishes</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-emerald-300 font-medium">Estimated Prep Time:</span>
            <span className="font-bold text-emerald-400 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> 15 - 20 mins
            </span>
          </div>
          <div className="flex justify-between items-center pt-2 border-t border-emerald-800">
            <span className="text-emerald-300 font-medium">Table Running Total:</span>
            <span className="font-mono font-bold text-emerald-300 text-sm">
              ₹{orderConfirmation.totalAmount.toFixed(2)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOrderConfirmation(null)}
          className="mt-8 px-6 py-3 bg-white text-emerald-950 font-bold rounded-xl text-xs uppercase tracking-wider shadow-lg hover:bg-emerald-50 transition cursor-pointer"
        >
          Order Additional Items
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-32">
      {/* Header */}
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow-md border-b border-slate-800">
        <div className="max-w-md mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-black shadow-md">
              <ChefHat className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-sm leading-tight truncate max-w-[200px]">{restaurantName}</h1>
              <p className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                <span>Table {tableDetails?.tableNumber}</span>
                {tableDetails?.section && <span className="text-slate-400">• {tableDetails.section}</span>}
              </p>
            </div>
          </div>
          {tableDetails && tableDetails.currentOrderTotal > 0 && (
            <button
              type="button"
              onClick={() => setShowRunningOrder(!showRunningOrder)}
              className="px-2.5 py-1 bg-emerald-950 border border-emerald-700/60 rounded-xl text-[10px] font-bold text-emerald-300 flex items-center gap-1 hover:bg-emerald-900 transition cursor-pointer"
            >
              <span>Bill: ₹{tableDetails.currentOrderTotal.toFixed(0)}</span>
            </button>
          )}
        </div>
      </header>

      {/* Running Order Drawer Modal */}
      {showRunningOrder && tableDetails && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between border-b pb-3 border-slate-200">
              <div>
                <h3 className="font-bold text-sm text-slate-900">Current Table Orders</h3>
                <p className="text-[11px] text-slate-500">Table {tableDetails.tableNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowRunningOrder(false)}
                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 text-xs font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="max-h-60 overflow-y-auto space-y-2 divide-y divide-slate-100 text-xs">
              {(tableDetails.runningItems || []).length === 0 ? (
                <p className="text-slate-400 text-center py-4">No active running orders yet.</p>
              ) : (
                tableDetails.runningItems?.map((it, idx) => (
                  <div key={idx} className="pt-2 flex justify-between items-center">
                    <div>
                      <span className="font-semibold text-slate-800">{it.itemName}</span>
                      <span className="text-[11px] text-slate-500 block">x{it.quantity}</span>
                    </div>
                    <span className="font-mono font-bold text-slate-900">
                      ₹{((it.customPrice || 0) * it.quantity).toFixed(2)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-slate-200 pt-3 flex justify-between items-center text-sm">
              <span className="font-bold text-slate-700">Running Total:</span>
              <span className="font-mono font-bold text-emerald-700">₹{tableDetails.currentOrderTotal.toFixed(2)}</span>
            </div>

            <button
              type="button"
              onClick={() => setShowRunningOrder(false)}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs cursor-pointer"
            >
              Back to Menu
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-md mx-auto px-4 pt-4 space-y-3.5">
        {/* Search */}
        <div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search dishes, drinks, rotis..."
            className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 shadow-xs"
          />
        </div>

        {/* Dietary Filter Pills */}
        <div className="flex gap-1.5 overflow-x-auto pb-1 text-[11px] no-scrollbar">
          {[
            { id: "all", label: "All Items" },
            { id: "veg", label: "🟢 Pure Veg" },
            { id: "non_veg", label: "🔴 Non-Veg" },
            { id: "beverage", label: "🥤 Drinks" }
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setDietaryFilter(pill.id)}
              className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer shrink-0 ${
                dietaryFilter === pill.id
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {/* Categories Bar */}
        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                selectedCategory === cat
                  ? "bg-slate-900 text-white shadow"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Dishes List */}
        <div className="space-y-2.5">
          {filteredDishes.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-2xl border border-slate-200 p-6">
              <p className="text-xs text-slate-500 font-semibold">No dishes found in this category.</p>
            </div>
          ) : (
            filteredDishes.map((dish) => {
              const currentQty = cart[dish.id]?.qty || 0;
              return (
                <div
                  key={dish.id}
                  className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs flex items-center justify-between gap-3"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          dish.dietaryType === "veg"
                            ? "bg-emerald-500"
                            : dish.dietaryType === "non_veg"
                            ? "bg-rose-500"
                            : dish.dietaryType === "egg"
                            ? "bg-amber-500"
                            : "bg-sky-500"
                        }`}
                      />
                      <h3 className="font-bold text-slate-900 text-xs truncate">{dish.name}</h3>
                    </div>
                    {dish.description && (
                      <p className="text-[11px] text-slate-500 line-clamp-1">{dish.description}</p>
                    )}
                    <span className="font-bold font-mono text-emerald-700 text-xs block">
                      ₹{dish.salePrice.toFixed(2)}
                    </span>
                  </div>

                  <div className="shrink-0 flex items-center">
                    {currentQty === 0 ? (
                      <button
                        type="button"
                        onClick={() => updateCart(dish, 1)}
                        className="px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-xl text-xs transition cursor-pointer flex items-center gap-1 border border-emerald-200"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    ) : (
                      <div className="flex items-center bg-emerald-600 text-white rounded-xl overflow-hidden shadow-xs">
                        <button
                          type="button"
                          onClick={() => updateCart(dish, -1)}
                          className="px-2.5 py-1.5 hover:bg-emerald-700 transition cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 font-bold text-xs">{currentQty}</span>
                        <button
                          type="button"
                          onClick={() => updateCart(dish, 1)}
                          className="px-2.5 py-1.5 hover:bg-emerald-700 transition cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </main>

      {/* Floating Bottom Cart Bar */}
      {totalCartQty > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-2xl p-4">
          <div className="max-w-md mx-auto space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600">
                {totalCartQty} {totalCartQty === 1 ? "item" : "items"} selected
              </span>
              <span className="font-black text-slate-900 text-sm">Subtotal: ₹{cartSubtotal.toFixed(2)}</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Guest Name (Optional)"
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 bg-slate-50"
              />
              <input
                type="text"
                value={cookingNotes}
                onChange={(e) => setCookingNotes(e.target.value)}
                placeholder="Notes (e.g. less spicy)"
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 bg-slate-50"
              />
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSendOrder}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold rounded-xl text-xs uppercase tracking-wider shadow-md flex items-center justify-center gap-2 transition cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>Sending KOT to Kitchen...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Send Order to Kitchen (₹{cartSubtotal.toFixed(2)})</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
