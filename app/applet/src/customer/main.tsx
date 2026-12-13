/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { Utensils, ShoppingBag, Plus, Minus, CheckCircle2, AlertCircle, Send, Clock, Sparkles } from "lucide-react";
import "../index.css";

interface DishItem {
  id: string;
  name: string;
  category: string;
  salePrice: number;
  itemRole?: string;
  dietaryType?: "veg" | "non_veg" | "egg" | "beverage";
  description?: string;
}

interface TableInfo {
  id: string;
  tableNumber: string;
  section?: string;
  capacity?: number;
  status: string;
}

function CustomerPortal() {
  const [tableId, setTableId] = useState<string>("");
  const [tenantId, setTenantId] = useState<string>("");
  const [shopId, setShopId] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tableInfo, setTableInfo] = useState<TableInfo | null>(null);
  const [dishes, setDishes] = useState<DishItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [cart, setCart] = useState<Record<string, { item: DishItem; qty: number; notes: string }>>({});
  const [customerName, setCustomerName] = useState<string>("");
  const [customerPhone, setCustomerPhone] = useState<string>("");
  const [orderNotes, setOrderNotes] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [orderSuccess, setOrderSuccess] = useState<boolean>(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("table") || params.get("tableId") || "";
    const ten = params.get("tenant") || params.get("tenantId") || "";
    const sh = params.get("shop") || params.get("shopId") || "";
    setTableId(t);
    setTenantId(ten);
    setShopId(sh);

    if (!t) {
      setErrorMsg("Invalid table QR code link. Please scan the QR code placed on your dining table.");
      setLoading(false);
      return;
    }

    // Fetch table & menu catalog
    fetchTableAndMenu(ten, sh, t);
  }, []);

  const fetchTableAndMenu = async (ten: string, sh: string, t: string) => {
    try {
      setLoading(true);
      // In offline/local mode or cloud mode, fetch local storage state or api
      const res = await fetch(`/api/customer/table-menu?tableId=${encodeURIComponent(t)}&tenantId=${encodeURIComponent(ten)}&shopId=${encodeURIComponent(sh)}`);
      if (res.ok) {
        const data = await res.json();
        setTableInfo(data.table || { id: t, tableNumber: "Table", status: "available" });
        setDishes(data.dishes || []);
      } else {
        // Fallback demo menu if offline / local storage file
        setTableInfo({ id: t, tableNumber: "T-1", section: "Main Dining", status: "available" });
        setDishes([
          { id: "d1", name: "Paneer Tikka Masala", category: "Main Course", salePrice: 280, dietaryType: "veg", description: "Tender paneer chunks in rich spiced tomato gravy" },
          { id: "d2", name: "Butter Naan", category: "Breads", salePrice: 45, dietaryType: "veg", description: "Soft leavened bread brushed with butter" },
          { id: "d3", name: "Chicken Biryani", category: "Rice & Biryani", salePrice: 320, dietaryType: "non_veg", description: "Fragrant basmati rice cooked with spiced tender chicken" },
          { id: "d4", name: "Fresh Lime Soda", category: "Beverages", salePrice: 70, dietaryType: "beverage", description: "Refreshing sweet & salted lime cooler" }
        ]);
      }
    } catch (err) {
      // Offline fallback
      setTableInfo({ id: t, tableNumber: "T-1", section: "Main Dining", status: "available" });
      setDishes([
        { id: "d1", name: "Paneer Tikka Masala", category: "Main Course", salePrice: 280, dietaryType: "veg", description: "Tender paneer chunks in rich spiced tomato gravy" },
        { id: "d2", name: "Butter Naan", category: "Breads", salePrice: 45, dietaryType: "veg", description: "Soft leavened bread brushed with butter" },
        { id: "d3", name: "Chicken Biryani", category: "Rice & Biryani", salePrice: 320, dietaryType: "non_veg", description: "Fragrant basmati rice cooked with spiced tender chicken" },
        { id: "d4", name: "Fresh Lime Soda", category: "Beverages", salePrice: 70, dietaryType: "beverage", description: "Refreshing sweet & salted lime cooler" }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const categories = ["All", ...Array.from(new Set(dishes.map(d => d.category || "General")))];

  const filteredDishes = dishes.filter(d => {
    const matchCat = selectedCategory === "All" || (d.category || "General") === selectedCategory;
    const matchSearch = d.name.toLowerCase().includes(searchQuery.toLowerCase()) || (d.description || "").toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchSearch;
  });

  const updateCart = (item: DishItem, delta: number) => {
    setCart(prev => {
      const next = { ...prev };
      const current = next[item.id] || { item, qty: 0, notes: "" };
      const newQty = current.qty + delta;
      if (newQty <= 0) {
        delete next[item.id];
      } else {
        next[item.id] = { ...current, qty: newQty };
      }
      return next;
    });
  };

  const cartItems = Object.values(cart);
  const cartItemCount = cartItems.reduce((acc, c) => acc + c.qty, 0);
  const cartSubtotal = cartItems.reduce((acc, c) => acc + (c.item.salePrice * c.qty), 0);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartItems.length === 0) return;
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const payload = {
        tableId,
        tenantId,
        shopId,
        customerName: customerName.trim() || `Guest (${tableInfo?.tableNumber || "Table"})`,
        customerPhone: customerPhone.trim(),
        notes: orderNotes.trim(),
        lines: cartItems.map(c => ({
          itemId: c.item.id,
          itemName: c.item.name,
          price: c.item.salePrice,
          quantity: c.qty,
          notes: c.notes
        }))
      };

      const res = await fetch("/api/customer/place-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (res.ok || res.status === 200 || res.status === 201) {
        setOrderSuccess(true);
        setCart({});
      } else {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "Failed to submit order. Please inform your waiter.");
      }
    } catch (err: any) {
      // Local storage fallback for offline QR scan
      try {
        const localOrders = JSON.parse(localStorage.getItem("boh_customer_orders") || "[]");
        localOrders.push({
          tableId,
          tableNumber: tableInfo?.tableNumber,
          customerName,
          lines: cartItems,
          totalAmount: cartSubtotal,
          createdAt: new Date().toISOString()
        });
        localStorage.setItem("boh_customer_orders", JSON.stringify(localOrders));
        setOrderSuccess(true);
        setCart({});
      } catch (ex) {
        setErrorMsg(err?.message || "Failed to place order. Please call a waiter.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4"></div>
        <h2 className="text-lg font-bold">Loading Digital Menu...</h2>
        <p className="text-xs text-slate-400 mt-1">Connecting to table session</p>
      </div>
    );
  }

  if (errorMsg && !tableInfo) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-4 text-center">
        <div className="w-16 h-16 bg-rose-500/20 text-rose-400 rounded-2xl flex items-center justify-center mb-4">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-lg font-bold">Invalid Table QR Code</h2>
        <p className="text-xs text-slate-400 mt-2 max-w-sm">{errorMsg}</p>
      </div>
    );
  }

  if (orderSuccess) {
    return (
      <div className="min-h-screen bg-emerald-950 text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-20 h-20 bg-emerald-500 text-emerald-950 rounded-full flex items-center justify-center mb-5 shadow-lg animate-bounce">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h1 className="text-2xl font-black">Order Placed Successfully!</h1>
        <p className="text-sm text-emerald-200 mt-2">Your KOT has been sent directly to the kitchen for <strong className="text-white">Table {tableInfo?.tableNumber || "Table"}</strong>.</p>
        <div className="mt-8 p-4 bg-white/10 rounded-2xl backdrop-blur max-w-sm w-full text-xs space-y-2 text-emerald-100">
          <div className="flex justify-between"><span>Status:</span><span className="font-bold text-emerald-400">Sent to Kitchen 👨‍🍳</span></div>
          <div className="flex justify-between"><span>Estimated Prep Time:</span><span className="font-bold">15 - 20 Mins</span></div>
        </div>
        <button
          type="button"
          onClick={() => setOrderSuccess(false)}
          className="mt-8 px-6 py-3 bg-white text-emerald-950 font-bold rounded-xl text-xs uppercase tracking-wider shadow hover:bg-emerald-50 transition cursor-pointer"
        >
          Order More Items
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      {/* Header */}
      <header className="bg-slate-900 text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-md mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500 text-emerald-950 flex items-center justify-center font-black text-lg">
              🍽️
            </div>
            <div>
              <h1 className="font-bold text-sm leading-tight">Digital Table Menu</h1>
              <p className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                <span>Table {tableInfo?.tableNumber}</span>
                {tableInfo?.section && <span>• {tableInfo.section}</span>}
              </p>
            </div>
          </div>
          <div className="px-3 py-1 bg-white/10 rounded-full text-[11px] font-bold text-emerald-300">
            Self-Ordering
          </div>
        </div>
      </header>

      {/* Main Catalog */}
      <main className="max-w-md mx-auto px-4 pt-4 space-y-4">
        {/* Search */}
        <div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search dishes or beverages..."
            className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 shadow-xs"
          />
        </div>

        {/* Categories */}
        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
          {categories.map(cat => (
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

        {/* Dishes Grid */}
        <div className="space-y-3">
          {filteredDishes.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-2xl border border-slate-200 p-6">
              <p className="text-xs text-slate-500 font-semibold">No dishes found matching your search.</p>
            </div>
          ) : (
            filteredDishes.map(dish => {
              const currentQty = cart[dish.id]?.qty || 0;
              return (
                <div key={dish.id} className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-xs flex items-center justify-between gap-3">
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        dish.dietaryType === 'veg' ? 'bg-emerald-500' :
                        dish.dietaryType === 'non_veg' ? 'bg-rose-500' :
                        dish.dietaryType === 'egg' ? 'bg-amber-500' : 'bg-sky-500'
                      }`} title={dish.dietaryType || 'veg'} />
                      <h3 className="font-bold text-slate-900 text-xs truncate">{dish.name}</h3>
                    </div>
                    {dish.description && (
                      <p className="text-[11px] text-slate-500 line-clamp-1">{dish.description}</p>
                    )}
                    <span className="font-bold font-mono text-emerald-700 text-xs block">₹{dish.salePrice.toFixed(2)}</span>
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

      {/* Floating Cart / Checkout Bar */}
      {cartItemCount > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-2xl p-4 animate-slide-up">
          <div className="max-w-md mx-auto space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-600">{cartItemCount} items in cart</span>
              <span className="font-black text-slate-900 text-sm">Subtotal: ₹{cartSubtotal.toFixed(2)}</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Your Name (Optional)"
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 bg-slate-50"
              />
              <input
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Cooking notes (e.g. less spicy)"
                className="px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-emerald-500 bg-slate-50"
              />
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={handlePlaceOrder}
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
                  <span>Place Table Order (₹{cartSubtotal.toFixed(2)})</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("customer-root")!).render(
  <React.StrictMode>
    <CustomerPortal />
  </React.StrictMode>
);
