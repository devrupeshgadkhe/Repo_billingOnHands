/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import {
  Item,
  ItemRole,
  KitchenStockIssue,
  TAX_RATES,
  UNITS,
  RESTAURANT_UNITS,
  RESTAURANT_CATEGORIES,
  KITCHEN_STATIONS,
  BusinessProfile,
  BarcodeEntry
} from "../types.js";
import { useDialog } from "../context/DialogContext.js";
import {
  Search,
  Plus,
  AlertTriangle,
  Sparkles,
  Edit2,
  Trash2,
  Tag,
  Boxes,
  ArrowRight,
  Database,
  Camera,
  Clock,
  AlertCircle,
  CalendarOff,
  Printer,
  Barcode,
  X,
  Utensils,
  ChefHat,
  CheckCircle2,
  Ban,
  ChevronDown,
  ChevronUp,
  Share2,
  Copy,
  Smartphone,
  PackageMinus,
  ShoppingCart
} from "lucide-react";
import ItemsScanModal from "./ItemsScanModal.js";
import DataMigrationModal from "./DataMigrationModal.js";
import BarcodePrintModal from "./BarcodePrintModal.js";
import { BarcodeSvg, generateCustomBarcode, checkDuplicateBarcode } from "../utils/barcodeUtils.js";
import { inferDietaryType } from "../utils/dietaryUtils.js";

export function DietaryMark({ type }: { type?: Item['dietaryType'] }) {
  const effective = type || 'veg';
  if (effective === 'non_veg') {
    return (
      <span
        title="Non-Veg"
        className="w-4 h-4 rounded-[3px] border-[1.5px] border-rose-600 bg-white inline-flex items-center justify-center shrink-0"
      >
        <span className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-b-[7px] border-b-rose-600" />
      </span>
    );
  }
  if (effective === 'egg') {
    return (
      <span
        title="Contains Egg"
        className="w-4 h-4 rounded-[3px] border-[1.5px] border-amber-600 bg-white inline-flex items-center justify-center shrink-0"
      >
        <span className="w-2 h-2 rounded-full bg-amber-600" />
      </span>
    );
  }
  if (effective === 'beverage') {
    return (
      <span
        title="Beverage / Drink"
        className="w-4 h-4 rounded-[3px] border-[1.5px] border-sky-600 bg-white inline-flex items-center justify-center shrink-0"
      >
        <span className="w-2 h-2 rounded-full bg-sky-600" />
      </span>
    );
  }
  return (
    <span
      title="Pure Veg"
      className="w-4 h-4 rounded-[3px] border-[1.5px] border-emerald-600 bg-white inline-flex items-center justify-center shrink-0"
    >
      <span className="w-2 h-2 rounded-full bg-emerald-600" />
    </span>
  );
}

export function getExpiryStatus(expiryDate?: string): {
  status: 'none' | 'valid' | 'expiring_soon' | 'expired';
  daysRemaining: number | null;
  label: string;
} {
  if (!expiryDate || !expiryDate.trim()) return { status: 'none', daysRemaining: null, label: '' };
  try {
    const raw = expiryDate.trim();
    const dateStr = raw.length === 7 ? `${raw}-01` : raw;
    const expDate = new Date(dateStr);
    if (isNaN(expDate.getTime())) return { status: 'none', daysRemaining: null, label: '' };
    
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    expDate.setHours(0, 0, 0, 0);
    const diffTime = expDate.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays < 0) {
      return { status: 'expired', daysRemaining: diffDays, label: `Expired (${Math.abs(diffDays)}d ago)` };
    } else if (diffDays <= 45) {
      return { status: 'expiring_soon', daysRemaining: diffDays, label: `Expires in ${diffDays}d` };
    } else {
      return { status: 'valid', daysRemaining: diffDays, label: `Valid for ${diffDays}d` };
    }
  } catch {
    return { status: 'none', daysRemaining: null, label: '' };
  }
}

interface ItemsViewProps {
  items: Item[];
  onSaveItem: (item: Item) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onRefreshDb?: () => Promise<void>;
  permissions?: any;
  business?: BusinessProfile;
  kitchenConsumptions?: KitchenStockIssue[];
  sessionName?: string;
}

export default function ItemsView({
  items,
  onSaveItem,
  onDeleteItem,
  onRefreshDb,
  permissions,
  business,
  kitchenConsumptions = [],
  sessionName
}: ItemsViewProps) {
  
  const perms = permissions || { view: true, create: true, update: true, delete: true };
  const { showConfirm, showAlert } = useDialog();
  const isRestaurantMode = business?.businessType === "restaurant";

  // State managers
  const [restaurantSection, setRestaurantSection] = useState<'menu_dishes' | 'purchase_stock' | 'stock_issue'>('menu_dishes');
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTab, setFilterTab] = useState<'all' | 'low_stock' | 'expiring_soon' | 'expired' | 'veg' | 'non_veg' | 'egg' | 'beverage' | 'available' | 'sold_out'>('all');
  const [isAutoBifurcating, setIsAutoBifurcating] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [isMigrationModalOpen, setIsMigrationModalOpen] = useState(false);
  const [showPackagedStockSection, setShowPackagedStockSection] = useState(false);

  // Share Menu & Multi-Waiter LAN Modal States
  const [isShareMenuOpen, setIsShareMenuOpen] = useState(false);
  const [serverInfo, setServerInfo] = useState<{ port: number; lanUrls: string[]; localUrl: string; allowLanWaiterAccess: boolean; isDesktopEnv: boolean } | null>(null);
  const [copiedMenuText, setCopiedMenuText] = useState(false);

  // Kitchen Stock Issue (Consumption Deduction) Form States
  const [issueItemId, setIssueItemId] = useState("");
  const [issueQty, setIssueQty] = useState<number>(1);
  const [issueStation, setIssueStation] = useState("Indian Kitchen");
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [issueNotes, setIssueNotes] = useState("");
  const [isSubmittingIssue, setIsSubmittingIssue] = useState(false);

  // Barcode Management States in Modal
  const [barcodeEntries, setBarcodeEntries] = useState<BarcodeEntry[]>([]);
  const [newBarcodeInput, setNewBarcodeInput] = useState("");
  const [newBarcodeType, setNewBarcodeType] = useState<'custom' | 'manufacturer' | 'pack' | 'variant'>('custom');
  const [barcodeWarning, setBarcodeWarning] = useState<string | null>(null);

  // Barcode Label Print Modal
  const [isBarcodePrintModalOpen, setIsBarcodePrintModalOpen] = useState(false);
  const [selectedItemForPrint, setSelectedItemForPrint] = useState<Item | null>(null);

  // Form State
  const [formData, setFormData] = useState<Omit<Item, "id">>({
    name: "",
    hsn: "",
    purchasePrice: 0,
    salePrice: 0,
    mrp: 0,
    wholesalePrice: 0,
    minWholesaleQty: 5,
    boxPackingRatio: 0,
    boxUnit: "BOX",
    category: "",
    brand: "",
    stockQuantity: 0,
    minStockAlert: 5,
    gstRate: 18,
    unit: "PCS",
    batchNumber: "",
    expiryDate: "",
    mfgDate: "",
    barcodes: [],
    dietaryType: "veg",
    halfPrice: 0,
    kitchenStation: "",
    shortCode: "",
    isAvailable: true,
    trackStock: false,
    itemRole: undefined
  });

  const restaurantMenuItems = useMemo(() => {
    return items.filter(it => it.itemRole !== "purchase_item");
  }, [items]);

  const restaurantPurchaseItems = useMemo(() => {
    return items.filter(it => it.itemRole === "purchase_item" || it.itemRole === "direct_sell" || it.trackStock === true);
  }, [items]);

  const kitchenStationOptions = useMemo(() => {
    const configured = (business?.kitchenStationsConfig || [])
      .filter(k => k.enabled !== false)
      .map(k => k.name);
    return Array.from(new Set([...configured, ...KITCHEN_STATIONS]));
  }, [business?.kitchenStationsConfig]);

  // Calculate quick metrics (for both Retail & Restaurant modes)
  const {
    lowStockCount,
    expiringSoonCount,
    expiredCount,
    vegCount,
    nonVegCount,
    eggCount,
    bevCount,
    availableCount,
    soldOutCount,
    purchaseLowStockCount
  } = useMemo(() => {
    let low = 0;
    let expSoon = 0;
    let exp = 0;
    let veg = 0;
    let nonVeg = 0;
    let egg = 0;
    let bev = 0;
    let avail = 0;
    let soldOut = 0;
    let pLow = 0;

    items.forEach(it => {
      if (it.trackStock !== false && (it.stockQuantity || 0) <= (it.minStockAlert || 0)) {
        low++;
      }
      if ((it.itemRole === "purchase_item" || it.itemRole === "direct_sell" || it.trackStock === true) && (it.stockQuantity || 0) <= (it.minStockAlert || 0)) {
        pLow++;
      }
      const expStatus = getExpiryStatus(it.expiryDate);
      if (expStatus.status === 'expired') {
        exp++;
      } else if (expStatus.status === 'expiring_soon') {
        expSoon++;
      }

      if (it.itemRole !== "purchase_item") {
        const effDiet = it.dietaryType || inferDietaryType(it.name);
        if (effDiet === 'non_veg') {
          nonVeg++;
        } else if (effDiet === 'egg') {
          egg++;
        } else if (effDiet === 'beverage') {
          bev++;
        } else {
          veg++;
        }

        if (it.isAvailable === false) {
          soldOut++;
        } else {
          avail++;
        }
      }
    });

    return {
      lowStockCount: low,
      expiringSoonCount: expSoon,
      expiredCount: exp,
      vegCount: veg,
      nonVegCount: nonVeg,
      eggCount: egg,
      bevCount: bev,
      availableCount: avail,
      soldOutCount: soldOut,
      purchaseLowStockCount: pLow
    };
  }, [items]);

  // Unique categories for Restaurant Course dropdown filter
  const availableMenuCategories = useMemo(() => {
    const set = new Set<string>();
    const source = isRestaurantMode && restaurantSection === "purchase_stock"
      ? restaurantPurchaseItems
      : restaurantMenuItems;
    source.forEach(it => {
      if (it.category && it.category.trim()) set.add(it.category.trim());
    });
    return Array.from(set).sort();
  }, [restaurantMenuItems, restaurantPurchaseItems, isRestaurantMode, restaurantSection]);

  // Filter items based on active section, tab, category filter, and search query
  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const baseList = isRestaurantMode
      ? (restaurantSection === "purchase_stock" ? restaurantPurchaseItems : restaurantMenuItems)
      : items;

    return baseList.filter(item => {
      // 1. Tab condition
      if (filterTab === 'low_stock' && (item.trackStock === false || (item.stockQuantity || 0) > (item.minStockAlert || 0))) {
        return false;
      }
      if (filterTab === 'expiring_soon' && getExpiryStatus(item.expiryDate).status !== 'expiring_soon') {
        return false;
      }
      if (filterTab === 'expired' && getExpiryStatus(item.expiryDate).status !== 'expired') {
        return false;
      }
      const effDiet = item.dietaryType || inferDietaryType(item.name);
      if (filterTab === 'veg' && effDiet !== 'veg') {
        return false;
      }
      if (filterTab === 'non_veg' && effDiet !== 'non_veg') {
        return false;
      }
      if (filterTab === 'egg' && effDiet !== 'egg') {
        return false;
      }
      if (filterTab === 'beverage' && effDiet !== 'beverage') {
        return false;
      }
      if (filterTab === 'available' && item.isAvailable === false) {
        return false;
      }
      if (filterTab === 'sold_out' && item.isAvailable !== false) {
        return false;
      }

      // 2. Category filter (Restaurant mode)
      if (isRestaurantMode && categoryFilter !== "all") {
        if ((item.category || "").trim().toLowerCase() !== categoryFilter.trim().toLowerCase()) {
          return false;
        }
      }

      // 3. Search query condition
      if (!q) return true;
      const matchName = item.name.toLowerCase().includes(q);
      const matchShortCode = (item.shortCode || "").toLowerCase().includes(q);
      const matchCategory = (item.category || "").toLowerCase().includes(q);
      const matchStation = (item.kitchenStation || "").toLowerCase().includes(q);
      const matchHsn = (item.hsn || "").toLowerCase().includes(q);
      const matchBrand = (item.brand || "").toLowerCase().includes(q);
      const matchBatch = (item.batchNumber || "").toLowerCase().includes(q);
      const matchBarcode = Array.isArray(item.barcodes) && item.barcodes.some(b => (b || "").toLowerCase().includes(q));

      return matchName || matchShortCode || matchCategory || matchStation || matchHsn || matchBrand || matchBatch || matchBarcode;
    });
  }, [items, restaurantMenuItems, restaurantPurchaseItems, restaurantSection, searchQuery, filterTab, categoryFilter, isRestaurantMode]);

  const openAddModal = (forcePurchaseItem = false) => {
    setEditingItem(null);
    if (isRestaurantMode && (forcePurchaseItem || restaurantSection === "purchase_stock")) {
      setFormData({
        name: "",
        hsn: "",
        purchasePrice: 0,
        salePrice: 0,
        mrp: 0,
        wholesalePrice: 0,
        minWholesaleQty: 5,
        boxPackingRatio: 0,
        boxUnit: "BOX",
        category: "Raw Ingredients",
        brand: "",
        stockQuantity: 0,
        minStockAlert: 5,
        gstRate: 5,
        unit: "KGS",
        batchNumber: "",
        expiryDate: "",
        mfgDate: "",
        barcodes: [],
        dietaryType: "veg",
        halfPrice: 0,
        kitchenStation: "",
        shortCode: "",
        isAvailable: true,
        trackStock: true,
        itemRole: "purchase_item"
      });
      setShowPackagedStockSection(true);
    } else if (isRestaurantMode) {
      setFormData({
        name: "",
        hsn: "2106",
        purchasePrice: 0,
        salePrice: 0,
        mrp: 0,
        wholesalePrice: 0,
        minWholesaleQty: 5,
        boxPackingRatio: 0,
        boxUnit: "BOX",
        category: "Main Course",
        brand: "",
        stockQuantity: 0,
        minStockAlert: 0,
        gstRate: business?.defaultGstSlab ?? 5,
        unit: "PLATE",
        batchNumber: "",
        expiryDate: "",
        mfgDate: "",
        barcodes: [],
        dietaryType: "veg",
        halfPrice: 0,
        kitchenStation: "Indian Kitchen",
        shortCode: "",
        isAvailable: true,
        trackStock: false,
        itemRole: "menu_dish"
      });
      setShowPackagedStockSection(false);
    } else {
      setFormData({
        name: "",
        hsn: "",
        purchasePrice: 0,
        salePrice: 0,
        mrp: 0,
        wholesalePrice: 0,
        minWholesaleQty: 5,
        boxPackingRatio: 0,
        boxUnit: "BOX",
        category: "",
        brand: "",
        stockQuantity: 0,
        minStockAlert: 5,
        gstRate: 18,
        unit: "PCS",
        batchNumber: "",
        expiryDate: "",
        mfgDate: "",
        barcodes: []
      });
    }
    setBarcodeEntries([]);
    setNewBarcodeInput("");
    setBarcodeWarning(null);
    setIsModalOpen(true);
  };

  const openEditModal = (item: Item) => {
    setEditingItem(item);

    // Initialize barcodes entries
    const existingEntries: BarcodeEntry[] = [];
    if (Array.isArray(item.barcodeEntries) && item.barcodeEntries.length > 0) {
      existingEntries.push(...item.barcodeEntries);
    } else if (Array.isArray(item.barcodes)) {
      item.barcodes.forEach((b, idx) => {
        existingEntries.push({
          code: b,
          type: idx === 0 ? "custom" : "manufacturer",
          isPrimary: idx === 0
        });
      });
    }

    setBarcodeEntries(existingEntries);
    setNewBarcodeInput("");
    setBarcodeWarning(null);

    setFormData({
      name: item.name,
      hsn: item.hsn,
      purchasePrice: item.purchasePrice,
      salePrice: item.salePrice,
      mrp: item.mrp || 0,
      wholesalePrice: item.wholesalePrice || 0,
      minWholesaleQty: item.minWholesaleQty || 5,
      boxPackingRatio: item.boxPackingRatio || 0,
      boxUnit: item.boxUnit || "BOX",
      category: item.category || "",
      brand: item.brand || "",
      stockQuantity: item.stockQuantity,
      minStockAlert: item.minStockAlert,
      gstRate: item.gstRate,
      unit: item.unit,
      batchNumber: item.batchNumber || "",
      expiryDate: item.expiryDate || "",
      mfgDate: item.mfgDate || "",
      barcodes: item.barcodes || [],
      dietaryType: item.dietaryType || (isRestaurantMode ? "veg" : undefined),
      halfPrice: item.halfPrice || 0,
      kitchenStation: item.kitchenStation || "",
      shortCode: item.shortCode || "",
      isAvailable: item.isAvailable !== false,
      trackStock: Boolean(item.trackStock),
      itemRole: item.itemRole || (isRestaurantMode ? (item.trackStock ? "direct_sell" : "menu_dish") : undefined)
    });
    setShowPackagedStockSection(Boolean(item.trackStock) || existingEntries.length > 0 || item.itemRole === "purchase_item");
    setIsModalOpen(true);
  };

  const handleOpenShareMenu = async () => {
    setIsShareMenuOpen(true);
    try {
      const res = await fetch("/api/server-info");
      if (res.ok) {
        setServerInfo(await res.json());
      }
    } catch {}
  };

  const buildShareableMenuText = () => {
    const grouped = new Map<string, Item[]>();
    restaurantMenuItems
      .filter(i => i.isAvailable !== false)
      .forEach(item => {
        const cat = item.category || "Specials";
        if (!grouped.has(cat)) grouped.set(cat, []);
        grouped.get(cat)!.push(item);
      });

    const lines: string[] = [
      `*${business?.name || "Restaurant"} - Digital Menu Card*`,
      "────────────────────────"
    ];
    for (const [cat, catItems] of grouped.entries()) {
      lines.push(`\n*${cat.toUpperCase()}*`);
      catItems.forEach(it => {
        const code = it.shortCode ? `[${it.shortCode}] ` : "";
        const pricePart = it.halfPrice && it.halfPrice > 0
          ? `Full ₹${it.salePrice} | Half ₹${it.halfPrice}`
          : `₹${it.salePrice}`;
        lines.push(`• ${code}${it.name} — ${pricePart}`);
      });
    }
    if (serverInfo?.lanUrls?.length) {
      lines.push(`\nWaiter Ordering Link (Wi-Fi): ${serverInfo.lanUrls[0]}`);
    } else if (typeof window !== "undefined") {
      lines.push(`\nWaiter Ordering Link: ${window.location.origin}`);
    }
    return lines.join("\n");
  };

  const handleIssueKitchenStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueItemId || issueQty <= 0) return;
    setIsSubmittingIssue(true);
    try {
      const res = await fetch("/api/kitchen-consumptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: issueItemId,
          quantity: issueQty,
          kitchenStation: issueStation,
          date: issueDate,
          issuedBy: sessionName || "Kitchen Manager",
          notes: issueNotes
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to deduct purchase stock.");
      setIssueQty(1);
      setIssueNotes("");
      if (onRefreshDb) await onRefreshDb();
    } catch (err: any) {
      await showAlert({
        title: "Stock Issue Error",
        message: err?.message || "Could not record kitchen stock issue.",
        variant: "danger"
      });
    } finally {
      setIsSubmittingIssue(false);
    }
  };

  const handleReverseKitchenIssue = async (id: string) => {
    const confirmed = await showConfirm({
      title: "Reverse Kitchen Stock Issue?",
      message: "This will add the deducted raw material quantity back to purchase stock.",
      confirmText: "Reverse & Restore",
      variant: "danger"
    });
    if (!confirmed) return;
    try {
      const res = await fetch(`/api/kitchen-consumptions/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to reverse stock issue");
      if (onRefreshDb) await onRefreshDb();
    } catch (err: any) {
      await showAlert({
        title: "Reversal Error",
        message: err?.message || "Could not reverse stock issue.",
        variant: "danger"
      });
    }
  };

  const handleToggleMenuAvailability = async (item: Item) => {
    const nextAvailable = item.isAvailable === false ? true : false;
    await onSaveItem({
      ...item,
      isAvailable: nextAvailable
    });
  };

  const handleAutoBifurcateMenu = async () => {
    if (isAutoBifurcating || restaurantMenuItems.length === 0) return;
    setIsAutoBifurcating(true);
    try {
      let updatedCount = 0;
      let v = 0;
      let nv = 0;
      let eg = 0;
      let bv = 0;

      const updatedPayload: Item[] = [];
      for (const item of restaurantMenuItems) {
        const inferred = inferDietaryType(item.name);
        if (inferred === 'veg') v++;
        else if (inferred === 'non_veg') nv++;
        else if (inferred === 'egg') eg++;
        else if (inferred === 'beverage') bv++;

        if (item.dietaryType !== inferred) {
          updatedPayload.push({ ...item, dietaryType: inferred });
          updatedCount++;
        }
      }

      if (updatedPayload.length > 0) {
        const res = await fetch("/api/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updatedPayload)
        });
        if (!res.ok) {
          for (const up of updatedPayload) {
            await onSaveItem(up);
          }
        } else if (onRefreshDb) {
          await onRefreshDb();
        }
      }

      await showAlert({
        title: "Menu Auto-Bifurcated",
        message: `Classified ${restaurantMenuItems.length} dishes (${updatedCount} updated): Veg ${v}, Non-Veg ${nv}, Egg ${eg}, Drinks ${bv}.`,
        variant: "success"
      });
    } catch (err: any) {
      await showAlert({
        title: "Bifurcation Failed",
        message: err?.message || "Could not auto-classify menu dishes.",
        variant: "danger"
      });
    } finally {
      setIsAutoBifurcating(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => {
      const parsedVal = [
        "name",
        "hsn",
        "unit",
        "boxUnit",
        "category",
        "brand",
        "batchNumber",
        "expiryDate",
        "mfgDate",
        "kitchenStation",
        "shortCode",
        "dietaryType"
      ].includes(name)
        ? value
        : parseFloat(value) || 0;

      const next: Omit<Item, "id"> = {
        ...prev,
        [name]: parsedVal
      };

      if (name === "name" && isRestaurantMode && !editingItem && prev.itemRole !== "purchase_item") {
        next.dietaryType = inferDietaryType(value);
      }

      return next;
    });
  };

  // Add barcode to list
  const handleAddBarcode = (codeToAdd?: string) => {
    const code = (codeToAdd || newBarcodeInput).trim();
    if (!code) return;

    // Check duplicate in current item
    if (barcodeEntries.some(b => b.code.toUpperCase() === code.toUpperCase())) {
      setBarcodeWarning(`Barcode "${code}" is already linked to this item.`);
      return;
    }

    // Check duplicate in other database items
    const dupCheck = checkDuplicateBarcode(code, items, editingItem?.id);
    if (dupCheck.isDuplicate && dupCheck.matchedItem) {
      setBarcodeWarning(`Warning: Barcode "${code}" is already assigned to "${dupCheck.matchedItem.name}".`);
    } else {
      setBarcodeWarning(null);
    }

    const isFirst = barcodeEntries.length === 0;
    const newEntry: BarcodeEntry = {
      code,
      type: newBarcodeType,
      isPrimary: isFirst
    };

    setBarcodeEntries(prev => [...prev, newEntry]);
    setNewBarcodeInput("");
  };

  // Auto-generate custom barcode
  const handleGenerateCustomBarcode = () => {
    const prefix = business?.name 
      ? business.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase() 
      : "BOH";
    const generated = generateCustomBarcode(prefix, items);
    handleAddBarcode(generated);
  };

  const handleRemoveBarcode = (index: number) => {
    setBarcodeEntries(prev => {
      const updated = prev.filter((_, idx) => idx !== index);
      // Ensure at least one primary if items remain
      if (updated.length > 0 && !updated.some(b => b.isPrimary)) {
        updated[0].isPrimary = true;
      }
      return updated;
    });
    setBarcodeWarning(null);
  };

  const handleSetPrimaryBarcode = (index: number) => {
    setBarcodeEntries(prev => prev.map((entry, idx) => ({
      ...entry,
      isPrimary: idx === index
    })));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) return;

    // Normalize barcodes list
    const primaryCodes = barcodeEntries.filter(b => b.isPrimary).map(b => b.code);
    const otherCodes = barcodeEntries.filter(b => !b.isPrimary).map(b => b.code);
    const finalBarcodes = Array.from(new Set([...primaryCodes, ...otherCodes]));

    const payload: Item = {
      ...formData,
      barcodes: finalBarcodes,
      barcodeEntries: barcodeEntries,
      id: editingItem ? editingItem.id : ""
    };

    await onSaveItem(payload);
    setIsModalOpen(false);
  };

  const handleDelete = async (id: string, name: string) => {
    const confirmed = await showConfirm({
      title: "Delete Item",
      message: `Are you sure you want to delete "${name}" from inventory?`,
      confirmText: "Delete Item",
      variant: "danger"
    });
    if (confirmed) {
      await onDeleteItem(id);
    }
  };

  const handleBatchImportScannedItems = async (scannedList: Omit<Item, "id">[]) => {
    try {
      const itemsToSave: Item[] = scannedList.map(it => ({
        ...it,
        id: "item_" + Date.now() + "_" + Math.random().toString(36).substr(2, 6)
      }));
      const res = await fetch("/api/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(itemsToSave)
      });
      if (!res.ok) throw new Error("Failed to save scanned items");
      if (onRefreshDb) await onRefreshDb();
    } catch (err: any) {
      console.error(err);
      await showAlert({
        title: "Import Error",
        message: err.message || "Failed to batch import scanned items",
        variant: "danger"
      });
    }
  };

  const handleOpenPrintModal = (item: Item) => {
    setSelectedItemForPrint(item);
    setIsBarcodePrintModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Top action deck */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-800 tracking-tight flex items-center gap-2">
            {isRestaurantMode ? (
              <Utensils className="w-6 h-6 text-emerald-600" />
            ) : (
              <Boxes className="w-6 h-6 text-emerald-600" />
            )}
            {isRestaurantMode ? "Restaurant Menu & Dish Catalog" : "Products & Inventory Catalog"}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isRestaurantMode
              ? "Manage hotel dishes, veg/non-veg dietary tags, half & full portions, kitchen stations, and daily availability"
              : "Manage multi-tier pricing, custom barcodes, stock levels, and batch expiry dates"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {isRestaurantMode && restaurantSection === 'menu_dishes' && perms.update && (
            <button
              id="auto-bifurcate-menu-btn"
              type="button"
              disabled={isAutoBifurcating || restaurantMenuItems.length === 0}
              onClick={handleAutoBifurcateMenu}
              className="bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 select-none px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-xs transition cursor-pointer disabled:opacity-50"
              title="Automatically classify menu dishes into Veg, Non-Veg, Egg, and Drinks by dish name"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              <span>{isAutoBifurcating ? "Classifying..." : "Auto-Bifurcate Menu"}</span>
            </button>
          )}

          {isRestaurantMode && (
            <button
              id="share-waiter-menu-btn"
              type="button"
              onClick={handleOpenShareMenu}
              className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 select-none px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-xs transition cursor-pointer"
              title="Send menu & Waiter App link to multiple waiter phones/tablets"
            >
              <Share2 className="w-3.5 h-3.5 text-amber-700" />
              <span>Send Menu / Waiters</span>
            </button>
          )}

          {perms.create && (
            <>
              {/* AI Handwritten / Photo Scanner */}
              <button
                id="ai-items-scanner-btn"
                type="button"
                onClick={() => setIsScanModalOpen(true)}
                className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 select-none px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-xs transition cursor-pointer"
                title={isRestaurantMode ? "Scan printed restaurant menu card using AI" : "Scan handwritten invoices or printed product lists using AI"}
              >
                <Camera className="w-3.5 h-3.5 text-emerald-600" />
                <span>{isRestaurantMode ? "AI Menu Scan" : "AI Invoice / List Scan"}</span>
              </button>

              {/* Data Migration Import Button */}
              <button
                id="data-migration-btn"
                type="button"
                onClick={() => setIsMigrationModalOpen(true)}
                className="bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-300 select-none px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-xs transition cursor-pointer"
                title="Import catalog from Excel or CSV file"
              >
                <Database className="w-3.5 h-3.5 text-indigo-600" />
                <span>Import CSV / Excel</span>
              </button>

              {/* Manual Add Product / Menu Item */}
              <button
                id="add-item-btn"
                type="button"
                onClick={() => openAddModal(isRestaurantMode && restaurantSection === "purchase_stock")}
                className="bg-emerald-600 hover:bg-emerald-700 text-white select-none px-4 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-md hover:shadow-lg transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {isRestaurantMode
                    ? restaurantSection === "purchase_stock"
                      ? "Add Purchase Item"
                      : "Add Menu Dish"
                    : "Add New Product"}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Restaurant Architectural Sub-Sections: Menu Dishes (No Stock) vs Purchase & Kitchen Stock vs Stock Issue */}
      {isRestaurantMode && (
        <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-2xs">
          <button
            id="rest-tab-menu-dishes"
            type="button"
            onClick={() => { setRestaurantSection('menu_dishes'); setFilterTab('all'); setCategoryFilter('all'); }}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
              restaurantSection === 'menu_dishes'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Utensils className="w-4 h-4" />
            <span>Menu Dishes ({restaurantMenuItems.length})</span>
          </button>

          {perms.create !== false && (
            <button
              id="rest-tab-purchase-stock"
              type="button"
              onClick={() => { setRestaurantSection('purchase_stock'); setFilterTab('all'); setCategoryFilter('all'); }}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                restaurantSection === 'purchase_stock'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Purchase & Kitchen Stock ({restaurantPurchaseItems.length})</span>
              {purchaseLowStockCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-500 text-white font-mono">
                  {purchaseLowStockCount} Low
                </span>
              )}
            </button>
          )}

          {perms.create !== false && (
            <button
              id="rest-tab-stock-issue"
              type="button"
              onClick={() => {
                setRestaurantSection('stock_issue');
                if (!issueItemId && restaurantPurchaseItems.length > 0) {
                  setIssueItemId(restaurantPurchaseItems[0].id);
                }
              }}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                restaurantSection === 'stock_issue'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <PackageMinus className="w-4 h-4" />
              <span>Kitchen Stock Issue / Deduction ({kitchenConsumptions.length})</span>
            </button>
          )}
        </div>
      )}

      {/* Restaurant Kitchen Stock Issue / Deduction Section */}
      {isRestaurantMode && restaurantSection === 'stock_issue' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Issue Form */}
            <form
              onSubmit={handleIssueKitchenStock}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4"
            >
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <PackageMinus className="w-5 h-5 text-amber-600" />
                <div>
                  <h3 className="text-sm font-black text-slate-800">Issue Raw Stock to Kitchen</h3>
                  <p className="text-[11px] text-slate-500">Deduct purchase ingredients used by kitchen stations</p>
                </div>
              </div>

              {restaurantPurchaseItems.length === 0 ? (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                  No purchase stock items found yet. Add items under <strong>Purchase & Kitchen Stock</strong> or scan a Purchase Bill.
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Select Purchase Item *</label>
                    <select
                      id="issue-stock-item-select"
                      required
                      value={issueItemId}
                      onChange={(e) => setIssueItemId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-bold bg-white outline-none focus:border-amber-500"
                    >
                      <option value="">-- Choose Raw Material / Stock --</option>
                      {restaurantPurchaseItems.map(it => (
                        <option key={it.id} value={it.id}>
                          {it.name} (Avail: {it.stockQuantity} {it.unit})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Quantity Used *</label>
                      <input
                        id="issue-stock-qty-input"
                        type="number"
                        min="0.01"
                        step="any"
                        required
                        value={issueQty}
                        onChange={(e) => setIssueQty(parseFloat(e.target.value) || 0)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono font-bold outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Date</label>
                      <input
                        id="issue-stock-date-input"
                        type="date"
                        value={issueDate}
                        onChange={(e) => setIssueDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-mono outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Kitchen Station</label>
                    <select
                      id="issue-stock-station-select"
                      value={issueStation}
                      onChange={(e) => setIssueStation(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-white outline-none focus:border-amber-500"
                    >
                      {kitchenStationOptions.map(st => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Remarks / Shift Notes</label>
                    <input
                      id="issue-stock-notes-input"
                      type="text"
                      value={issueNotes}
                      onChange={(e) => setIssueNotes(e.target.value)}
                      placeholder="e.g. Morning prep / Dinner batch"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:border-amber-500"
                    />
                  </div>

                  <button
                    id="issue-stock-submit-btn"
                    type="submit"
                    disabled={isSubmittingIssue || !issueItemId || issueQty <= 0}
                    className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold uppercase tracking-wide shadow-sm transition cursor-pointer"
                  >
                    {isSubmittingIssue ? "Deducting Stock..." : "Deduct & Record Kitchen Issue"}
                  </button>
                </>
              )}
            </form>

            {/* Consumption Log Table */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-slate-800">Kitchen Consumption & Deduction Log</h3>
                  <p className="text-[11px] text-slate-500">Audit trail of purchase inventory issued to kitchens</p>
                </div>
                <span className="text-xs font-mono font-bold text-slate-600 bg-white border border-slate-200 px-2.5 py-1 rounded-lg">
                  {kitchenConsumptions.length} Entries
                </span>
              </div>

              {kitchenConsumptions.length === 0 ? (
                <div className="p-10 text-center text-slate-400 text-xs">
                  No kitchen stock deductions recorded yet. Use the form on the left when issuing raw materials to kitchen stations.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50/70 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-500">
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-3">Purchase Item</th>
                        <th className="py-2.5 px-3 text-right">Deducted</th>
                        <th className="py-2.5 px-3">Kitchen</th>
                        <th className="py-2.5 px-3">Issued By / Notes</th>
                        <th className="py-2.5 px-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {kitchenConsumptions.map(entry => (
                        <tr key={entry.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">{entry.date}</td>
                          <td className="py-2.5 px-3 font-bold text-slate-800">{entry.itemName}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600">
                            -{entry.quantity} {entry.unit}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 font-medium">{entry.kitchenStation || "Main Kitchen"}</td>
                          <td className="py-2.5 px-3 text-[11px] text-slate-500">
                            <span className="font-semibold text-slate-700">{entry.issuedBy || "Staff"}</span>
                            {entry.notes ? ` · ${entry.notes}` : ""}
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            <button
                              id={`reverse-issue-${entry.id}-btn`}
                              type="button"
                              onClick={() => handleReverseKitchenIssue(entry.id)}
                              className="px-2.5 py-1 text-[10px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer transition"
                            >
                              Reverse
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
      <>
      {/* 4 Interactive Dietary Filter Metric Cards */}
      {isRestaurantMode && restaurantSection === 'menu_dishes' ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
          {/* Pure Veg */}
          <button
            id="rest-kpi-veg-btn"
            type="button"
            onClick={() => setFilterTab(filterTab === 'veg' ? 'all' : 'veg')}
            className={`p-4 rounded-xl border text-left transition cursor-pointer ${
              filterTab === 'veg'
                ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs'
                : 'bg-white border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/30 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800">Veg Dishes</span>
              <DietaryMark type="veg" />
            </div>
            <div className="mt-2 text-2xl font-black text-emerald-900 font-mono">
              {vegCount}
            </div>
            <span className="text-[10px] text-emerald-700/80 font-medium">Vegetarian Specials</span>
          </button>

          {/* Non-Veg */}
          <button
            id="rest-kpi-nonveg-btn"
            type="button"
            onClick={() => setFilterTab(filterTab === 'non_veg' ? 'all' : 'non_veg')}
            className={`p-4 rounded-xl border text-left transition cursor-pointer ${
              filterTab === 'non_veg'
                ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-500/20 shadow-xs'
                : 'bg-white border-slate-200 hover:border-rose-300 hover:bg-rose-50/30 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-rose-800">Non-Veg Dishes</span>
              <DietaryMark type="non_veg" />
            </div>
            <div className="mt-2 text-2xl font-black text-rose-900 font-mono">
              {nonVegCount}
            </div>
            <span className="text-[10px] text-rose-700/80 font-medium">Meat, Poultry & Seafood</span>
          </button>

          {/* Egg Specials */}
          <button
            id="rest-kpi-egg-btn"
            type="button"
            onClick={() => setFilterTab(filterTab === 'egg' ? 'all' : 'egg')}
            className={`p-4 rounded-xl border text-left transition cursor-pointer ${
              filterTab === 'egg'
                ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-500/20 shadow-xs'
                : 'bg-white border-slate-200 hover:border-amber-300 hover:bg-amber-50/30 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-800">Egg Dishes</span>
              <DietaryMark type="egg" />
            </div>
            <div className="mt-2 text-2xl font-black text-amber-900 font-mono">
              {eggCount}
            </div>
            <span className="text-[10px] text-amber-700/80 font-medium">Omelettes, Bhurji & Eggs</span>
          </button>

          {/* Beverages / Drinks */}
          <button
            id="rest-kpi-beverage-btn"
            type="button"
            onClick={() => setFilterTab(filterTab === 'beverage' ? 'all' : 'beverage')}
            className={`p-4 rounded-xl border text-left transition cursor-pointer ${
              filterTab === 'beverage'
                ? 'bg-sky-50 border-sky-400 ring-2 ring-sky-500/20 shadow-xs'
                : 'bg-white border-slate-200 hover:border-sky-300 hover:bg-sky-50/30 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-sky-800">Drinks & Beverages</span>
              <DietaryMark type="beverage" />
            </div>
            <div className="mt-2 text-2xl font-black text-sky-900 font-mono">
              {bevCount}
            </div>
            <span className="text-[10px] text-sky-700/80 font-medium">
              {availableCount} Available · {soldOutCount} Sold Out
            </span>
          </button>
        </div>
      ) : isRestaurantMode && restaurantSection === 'purchase_stock' ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => setFilterTab('all')}
            className={`p-4 rounded-xl border text-left transition cursor-pointer ${
              filterTab === 'all'
                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                : 'bg-white border-slate-200 hover:border-slate-300 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-xs font-semibold ${filterTab === 'all' ? 'text-slate-200' : 'text-slate-600'}`}>Purchase & Direct Items</span>
              <ShoppingCart className={`w-4 h-4 ${filterTab === 'all' ? 'text-emerald-400' : 'text-slate-400'}`} />
            </div>
            <div className={`mt-2 text-2xl font-black font-mono ${filterTab === 'all' ? 'text-white' : 'text-slate-900'}`}>
              {restaurantPurchaseItems.length}
            </div>
            <span className={`text-[10px] font-medium ${filterTab === 'all' ? 'text-slate-300' : 'text-slate-400'}`}>
              Raw materials & packaged drinks
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFilterTab('low_stock')}
            className={`p-4 rounded-xl border text-left transition cursor-pointer ${
              filterTab === 'low_stock'
                ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-500/20 shadow-xs'
                : 'bg-white border-slate-200 hover:border-amber-300 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-800">Low Purchase Stock</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-2 text-2xl font-black text-amber-900 font-mono">
              {purchaseLowStockCount}
            </div>
            <span className="text-[10px] text-amber-700/80 font-medium">Needs Supplier Reorder</span>
          </button>

          <div className="p-4 rounded-xl border bg-white border-slate-200 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">Hidden Raw Stock</span>
              <ChefHat className="w-4 h-4 text-slate-400" />
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900 font-mono">
              {restaurantPurchaseItems.filter(i => i.itemRole === 'purchase_item').length}
            </div>
            <span className="text-[10px] text-slate-400 font-medium">Excluded from Table Menu</span>
          </div>

          <button
            type="button"
            onClick={() => {
              setRestaurantSection('stock_issue');
              if (!issueItemId && restaurantPurchaseItems.length > 0) setIssueItemId(restaurantPurchaseItems[0].id);
            }}
            className="p-4 rounded-xl border bg-amber-50/70 hover:bg-amber-100 border-amber-200 text-left transition cursor-pointer shadow-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-900">Issue to Kitchen</span>
              <PackageMinus className="w-4 h-4 text-amber-700" />
            </div>
            <div className="mt-2 text-2xl font-black text-amber-900 font-mono">
              {kitchenConsumptions.length}
            </div>
            <span className="text-[10px] text-amber-800 font-medium">Click to deduct kitchen usage</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
          {/* Total Items */}
          <button
            type="button"
            onClick={() => setFilterTab('all')}
            className={`p-4 rounded-xl border text-left transition cursor-pointer ${
              filterTab === 'all'
                ? 'bg-emerald-50/80 border-emerald-400 ring-2 ring-emerald-500/20 shadow-xs'
                : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/50 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">Total Products</span>
              <Boxes className={`w-4 h-4 ${filterTab === 'all' ? 'text-emerald-600' : 'text-slate-400'}`} />
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900 font-mono">
              {items.length}
            </div>
            <span className="text-[10px] text-slate-400 font-medium">All Catalog Inventory</span>
          </button>

          {/* Low Stock */}
          <button
            type="button"
            onClick={() => setFilterTab('low_stock')}
            className={`p-4 rounded-xl border text-left transition cursor-pointer ${
              filterTab === 'low_stock'
                ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-500/20 shadow-xs'
                : 'bg-white border-slate-200 hover:border-amber-300 hover:bg-amber-50/30 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-800">Low Stock Alert</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-2 text-2xl font-black text-amber-900 font-mono">
              {lowStockCount}
            </div>
            <span className="text-[10px] text-amber-700/80 font-medium">Needs Reordering</span>
          </button>

          {/* Expiring Soon */}
          <button
            type="button"
            onClick={() => setFilterTab('expiring_soon')}
            className={`p-4 rounded-xl border text-left transition cursor-pointer ${
              filterTab === 'expiring_soon'
                ? 'bg-orange-50 border-orange-400 ring-2 ring-orange-500/20 shadow-xs'
                : 'bg-white border-slate-200 hover:border-orange-300 hover:bg-orange-50/30 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-orange-800">Expiring Soon</span>
              <Clock className="w-4 h-4 text-orange-500" />
            </div>
            <div className="mt-2 text-2xl font-black text-orange-900 font-mono">
              {expiringSoonCount}
            </div>
            <span className="text-[10px] text-orange-700/80 font-medium">Within 45 Days</span>
          </button>

          {/* Expired Stock */}
          <button
            type="button"
            onClick={() => setFilterTab('expired')}
            className={`p-4 rounded-xl border text-left transition cursor-pointer ${
              filterTab === 'expired'
                ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-500/20 shadow-xs'
                : 'bg-white border-slate-200 hover:border-rose-300 hover:bg-rose-50/30 shadow-xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-rose-800">Expired Stock</span>
              <CalendarOff className="w-4 h-4 text-rose-500" />
            </div>
            <div className="mt-2 text-2xl font-black text-rose-900 font-mono">
              {expiredCount}
            </div>
            <span className="text-[10px] text-rose-700/80 font-medium">Quarantine / Return</span>
          </button>
        </div>
      )}

      {/* Filter and search deck */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
        {/* Search input */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
            <input
              id="item-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isRestaurantMode
                  ? restaurantSection === 'purchase_stock'
                    ? "Search raw ingredients, supplier stock, unit..."
                    : "Search dish by name, short code (e.g. PBM), course or kitchen..."
                  : "Search items by name, HSN, batch or barcode..."
              }
              className="w-full pl-9 pr-4 py-2 border border-slate-200 focus:border-emerald-500 rounded-xl text-xs outline-none font-medium transition"
            />
          </div>

          {isRestaurantMode && (
            <select
              id="menu-category-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-xl text-xs font-semibold text-slate-700 bg-white outline-none"
            >
              <option value="all">All Categories</option>
              {availableMenuCategories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          )}
        </div>

        {/* Tab Indicator */}
        {isRestaurantMode && restaurantSection === 'menu_dishes' ? (
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              id="rest-tab-all-dishes"
              type="button"
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'all' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              All ({restaurantMenuItems.length})
            </button>
            <button
              id="rest-tab-veg"
              type="button"
              onClick={() => setFilterTab('veg')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'veg' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Veg ({vegCount})
            </button>
            <button
              id="rest-tab-nonveg"
              type="button"
              onClick={() => setFilterTab('non_veg')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'non_veg' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Non-Veg ({nonVegCount})
            </button>
            <button
              id="rest-tab-egg"
              type="button"
              onClick={() => setFilterTab('egg')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'egg' ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Egg ({eggCount})
            </button>
            <button
              id="rest-tab-beverage"
              type="button"
              onClick={() => setFilterTab('beverage')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'beverage' ? 'bg-sky-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Drinks ({bevCount})
            </button>
            <button
              id="rest-tab-available"
              type="button"
              onClick={() => setFilterTab('available')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'available' ? 'bg-slate-800 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Available ({availableCount})
            </button>
            <button
              id="rest-tab-soldout"
              type="button"
              onClick={() => setFilterTab('sold_out')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'sold_out' ? 'bg-amber-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sold Out ({soldOutCount})
            </button>
          </div>
        ) : isRestaurantMode && restaurantSection === 'purchase_stock' ? (
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'all' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              All ({restaurantPurchaseItems.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('low_stock')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'low_stock' ? 'bg-amber-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Low Stock ({purchaseLowStockCount})
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setFilterTab('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'all' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('low_stock')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'low_stock' ? 'bg-amber-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Low Stock ({lowStockCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('expiring_soon')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'expiring_soon' ? 'bg-orange-500 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Expiring Soon ({expiringSoonCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('expired')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                filterTab === 'expired' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Expired ({expiredCount})
            </button>
          </div>
        )}
      </div>
      </>
      )}

      {/* Main Catalog / Menu table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-12 text-center text-slate-400 flex flex-col items-center justify-center">
            {isRestaurantMode ? (
              <Utensils className="w-16 h-16 text-slate-200 mb-2" />
            ) : (
              <Boxes className="w-16 h-16 text-slate-200 mb-2" />
            )}
            <p className="text-sm font-bold text-slate-700">
              {isRestaurantMode
                ? (restaurantSection === 'purchase_stock' ? "No Purchase Stock Items Found" : "No Menu Dishes Found")
                : "No Items Found"}
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-xs">
              {isRestaurantMode
                ? (restaurantSection === 'purchase_stock'
                    ? "Add raw ingredients or purchase items to track stock separately from your menu."
                    : "Try adjusting your course filter or add a new dish to the hotel menu.")
                : "Try adjusting your filters or search by a different name, HSN or barcode."}
            </p>
          </div>
        ) : isRestaurantMode && restaurantSection === 'purchase_stock' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-bold uppercase text-slate-500">
                  <th className="py-3 px-4">Purchase / Stock Item</th>
                  <th className="py-3 px-3">Visibility Role</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3 text-right">Purchase Cost</th>
                  <th className="py-3 px-3 text-right">Menu Price</th>
                  <th className="py-3 px-4 text-center">Current Stock</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map(item => {
                  const isShortage = (item.stockQuantity || 0) <= (item.minStockAlert || 0);
                  const isPurchaseOnly = item.itemRole === 'purchase_item';
                  return (
                    <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50 transition">
                      <td className="py-3.5 px-4">
                        <p id={`item-row-${item.id}-name`} className="font-bold text-slate-900 text-sm leading-tight">
                          {item.name}
                        </p>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          Unit: {item.unit || "KGS"}{item.hsn ? ` · HSN: ${item.hsn}` : ""}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                          isPurchaseOnly
                            ? "bg-slate-100 text-slate-700 border-slate-300"
                            : "bg-sky-50 text-sky-700 border-sky-200"
                        }`}>
                          {isPurchaseOnly ? "Hidden Purchase Stock" : "Direct-Sell Packaged"}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 font-medium">{item.category || "Raw Ingredients"}</td>
                      <td className="py-3.5 px-3 text-right font-mono font-bold text-slate-800">₹{(item.purchasePrice || 0).toFixed(2)}</td>
                      <td className="py-3.5 px-3 text-right font-mono text-slate-500">
                        {isPurchaseOnly ? "Kitchen Use" : `₹${(item.salePrice || 0).toFixed(2)}`}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span
                          id={`item-row-${item.id}-quantity`}
                          className={`inline-block font-mono text-xs font-black px-2.5 py-1 rounded-lg border ${
                            isShortage
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          {item.stockQuantity} {item.unit}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center space-x-1">
                          <button
                            id={`quick-issue-${item.id}-btn`}
                            type="button"
                            onClick={() => {
                              setIssueItemId(item.id);
                              setRestaurantSection('stock_issue');
                            }}
                            className="p-1.5 px-2 text-amber-700 hover:bg-amber-50 rounded-lg transition cursor-pointer font-bold text-[11px]"
                            title="Issue Stock to Kitchen"
                          >
                            <PackageMinus className="w-4 h-4" />
                          </button>
                          {perms.update && (
                            <button
                              id={`edit-item-${item.id}-btn`}
                              onClick={() => openEditModal(item)}
                              className="p-1.5 px-2 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                              title="Edit Purchase Item"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {perms.delete && (
                            <button
                              id={`delete-item-${item.id}-btn`}
                              onClick={() => handleDelete(item.id, item.name)}
                              className="p-1.5 px-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                              title="Delete Item"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : isRestaurantMode ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-bold uppercase text-slate-500">
                  <th className="py-3 px-4">Dish & Short Code</th>
                  <th className="py-3 px-3">Course / Category</th>
                  <th className="py-3 px-3">Kitchen Station</th>
                  <th className="py-3 px-3 text-right">Menu Price (Full / Half)</th>
                  <th className="py-3 px-3 text-center">GST %</th>
                  <th className="py-3 px-4 text-center">Availability</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map(item => {
                  const isAvailable = item.isAvailable !== false;
                  const tracksInventory = item.itemRole === 'direct_sell' || item.trackStock === true;
                  const isPackShortage = tracksInventory && (item.stockQuantity || 0) <= (item.minStockAlert || 0);
                  return (
                    <tr
                      key={item.id}
                      className={`border-b border-slate-100 hover:bg-slate-50 transition ${!isAvailable ? "bg-slate-50/60 opacity-80" : ""}`}
                    >
                      {/* Dish & Short Code */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-start space-x-3">
                          <div className="mt-0.5">
                            <DietaryMark type={item.dietaryType || inferDietaryType(item.name)} />
                          </div>
                          <div>
                            <p id={`item-row-${item.id}-name`} className="font-bold text-slate-900 text-sm leading-tight">
                              {item.name}
                            </p>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                              {[
                                item.shortCode ? `Code: ${item.shortCode}` : null,
                                `Unit: ${item.unit || "PLATE"}`,
                                item.barcodes && item.barcodes.length > 0 ? `Barcode: ${item.barcodes[0]}` : null
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Course / Category */}
                      <td className="py-3.5 px-3 text-slate-700 font-semibold">
                        {item.category || "Uncategorized"}
                      </td>

                      {/* Kitchen Station */}
                      <td className="py-3.5 px-3 text-slate-600">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <ChefHat className="w-3.5 h-3.5 text-slate-400" />
                          <span>{item.kitchenStation || "Main Kitchen"}</span>
                        </span>
                      </td>

                      {/* Menu Price (Full / Half) */}
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                        <div className="text-sm font-bold text-slate-900">₹{item.salePrice.toFixed(2)}</div>
                        {item.halfPrice && item.halfPrice > 0 ? (
                          <div className="text-[11px] text-slate-500">Half: ₹{item.halfPrice.toFixed(2)}</div>
                        ) : null}
                      </td>

                      {/* GST Rate */}
                      <td className="py-3.5 px-3 text-center font-mono font-semibold text-slate-700">
                        {item.gstRate}%
                      </td>

                      {/* Availability & Optional Stock (Direct-Sell Only) */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <button
                            id={`toggle-avail-${item.id}-btn`}
                            type="button"
                            disabled={!perms.update}
                            onClick={() => handleToggleMenuAvailability(item)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                              isAvailable
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                                : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                            }`}
                            title="Click to toggle today's kitchen availability"
                          >
                            {isAvailable ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Ban className="w-3.5 h-3.5 text-rose-600" />
                            )}
                            <span>{isAvailable ? "Available" : "Sold Out"}</span>
                          </button>

                          {tracksInventory && (
                            <span
                              id={`item-row-${item.id}-quantity`}
                              className={`font-mono text-[10px] font-bold ${
                                isPackShortage ? "text-rose-600" : "text-slate-500"
                              }`}
                            >
                              Pack Stock: {item.stockQuantity} {item.unit}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Action buttons */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center space-x-1">
                          {item.barcodes && item.barcodes.length > 0 && (
                            <button
                              id={`print-barcode-${item.id}-btn`}
                              onClick={() => handleOpenPrintModal(item)}
                              className="p-1.5 px-2 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                              title="Print Barcode Labels / Stickers"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          )}

                          {perms.update && (
                            <button
                              id={`edit-item-${item.id}-btn`}
                              onClick={() => openEditModal(item)}
                              className="p-1.5 px-2 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition cursor-pointer"
                              title="Edit Menu Item"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {perms.delete && (
                            <button
                              id={`delete-item-${item.id}-btn`}
                              onClick={() => handleDelete(item.id, item.name)}
                              className="p-1.5 px-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                              title="Delete Menu Item"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 font-bold uppercase text-slate-500">
                  <th className="py-3 px-4">Product / Item Code</th>
                  <th className="py-3 px-3 text-center">Batch & Expiry</th>
                  <th className="py-3 px-3 text-center">HSN / Brand</th>
                  <th className="py-3 px-3 text-right">Purchase Price</th>
                  <th className="py-3 px-3 text-right">Retail Price</th>
                  <th className="py-3 px-3 text-right">Wholesale Price</th>
                  <th className="py-3 px-3 text-center">Tax Rate</th>
                  <th className="py-3 px-4 text-center">Stock</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map(item => {
                  const isShortage = (item.stockQuantity || 0) <= (item.minStockAlert || 0);
                  const exp = getExpiryStatus(item.expiryDate);
                  return (
                    <tr key={item.id} className="border-b border-slate-100 hover:bg-slate-50 transition">
                      {/* Item Name */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center space-x-3">
                          <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
                            <Tag className="w-4 h-4" />
                          </div>
                          <div>
                            <p id={`item-row-${item.id}-name`} className="font-bold text-slate-800 text-sm">{item.name}</p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className="text-[10px] text-slate-400">Unit: <span className="font-mono font-semibold">{item.unit}</span></span>
                              {item.boxPackingRatio && item.boxPackingRatio > 0 && (
                                <span className="text-[9px] text-blue-700 font-bold bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded">
                                  1 {item.boxUnit || "BOX"} = {item.boxPackingRatio} {item.unit}
                                </span>
                              )}
                              {item.brand && (
                                <span className="text-[9px] text-purple-700 font-bold bg-purple-50 border border-purple-100 px-1.5 py-0.5 rounded">
                                  {item.brand}
                                </span>
                              )}
                              {item.barcodes && item.barcodes.length > 0 && (
                                <div className="flex items-center gap-1 flex-wrap">
                                  {item.barcodes.map((bc, bIdx) => (
                                    <span key={bIdx} className="text-[9px] text-emerald-800 font-mono font-bold bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded flex items-center gap-1">
                                      <Barcode className="w-2.5 h-2.5 text-emerald-600" />
                                      {bc}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Batch & Expiry Column */}
                      <td className="py-3.5 px-3 text-center">
                        {item.batchNumber || item.expiryDate ? (
                          <div className="space-y-1">
                            {item.batchNumber && (
                              <span className="inline-block font-mono text-[10px] font-bold bg-slate-100 border border-slate-200 text-slate-700 px-2 py-0.5 rounded">
                                Batch: {item.batchNumber}
                              </span>
                            )}
                            {item.expiryDate && (
                              <div>
                                {exp.status === 'expired' ? (
                                  <span className="inline-flex items-center gap-1 font-bold text-[9px] bg-rose-100 border border-rose-300 text-rose-800 px-1.5 py-0.5 rounded-full">
                                    <AlertCircle className="w-3 h-3 text-rose-600" />
                                    {exp.label}
                                  </span>
                                ) : exp.status === 'expiring_soon' ? (
                                  <span className="inline-flex items-center gap-1 font-bold text-[9px] bg-orange-100 border border-orange-300 text-orange-800 px-1.5 py-0.5 rounded-full">
                                    <Clock className="w-3 h-3 text-orange-600" />
                                    Exp: {item.expiryDate} ({exp.daysRemaining}d)
                                  </span>
                                ) : (
                                  <span className="inline-block text-[10px] text-slate-500 font-mono">
                                    Exp: {item.expiryDate}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-300 text-[11px]">-</span>
                        )}
                      </td>

                      {/* HSN & Brand */}
                      <td className="py-3.5 px-3 text-center">
                        <div className="font-mono text-slate-700 font-bold">{item.hsn || "-"}</div>
                        {item.category && <div className="text-[10px] text-slate-400">{item.category}</div>}
                      </td>

                      {/* Purchase Price */}
                      <td className="py-3.5 px-3 text-right font-mono text-slate-700">₹{(item.purchasePrice).toFixed(2)}</td>

                      {/* Retail Selling price */}
                      <td className="py-3.5 px-3 text-right font-mono text-slate-900 font-semibold">
                        ₹{(item.salePrice).toFixed(2)}
                        {item.mrp && item.mrp > item.salePrice ? (
                          <div className="text-[10px] text-slate-400 line-through">MRP: ₹{item.mrp}</div>
                        ) : null}
                      </td>

                      {/* Wholesale price */}
                      <td className="py-3.5 px-3 text-right font-mono">
                        {item.wholesalePrice && item.wholesalePrice > 0 ? (
                          <div>
                            <span className="text-blue-700 font-bold">₹{item.wholesalePrice.toFixed(2)}</span>
                            <div className="text-[9px] text-slate-400 font-sans">MOQ: {item.minWholesaleQty || 5} {item.unit}</div>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">-</span>
                        )}
                      </td>

                      {/* GST Rate */}
                      <td className="py-3.5 px-3 text-center">
                        <span className="font-bold bg-slate-100 text-slate-700 text-[10px] py-1 px-2 rounded-full">
                          {item.gstRate}% GST
                        </span>
                      </td>

                      {/* Stock quantity */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex flex-col items-center justify-center">
                          <span id={`item-row-${item.id}-quantity`} className={`font-mono text-sm font-black px-2 py-0.5 rounded-lg ${
                            isShortage
                              ? "bg-rose-50 text-rose-600 border border-rose-100"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-100"
                          }`}>
                            {item.stockQuantity} {item.unit}
                          </span>
                          {isShortage && (
                            <span className="text-[9px] text-rose-500 font-bold mt-1 flex items-center space-x-0.5">
                              <AlertTriangle className="w-3 h-3 text-rose-500" />
                              <span>Shortage (≤{item.minStockAlert})</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Action buttons */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center space-x-1">
                          {/* Print Barcode Label Button */}
                          <button
                            id={`print-barcode-${item.id}-btn`}
                            onClick={() => handleOpenPrintModal(item)}
                            className="p-1.5 px-2 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition"
                            title="Print Barcode Labels / Stickers"
                          >
                            <Printer className="w-4 h-4" />
                          </button>

                          {perms.update && (
                            <button
                              id={`edit-item-${item.id}-btn`}
                              onClick={() => openEditModal(item)}
                              className="p-1.5 px-2 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition"
                              title="Edit Item"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {perms.delete && (
                            <button
                              id={`delete-item-${item.id}-btn`}
                              onClick={() => handleDelete(item.id, item.name)}
                              className="p-1.5 px-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                              title="Delete Item"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>

                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Item Modal Popup Form: Drawer sliding effect */}
      {isModalOpen && (
        <div id="item-modal-container" className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-end">
          <div id="item-modal-drawer" className="bg-white w-full max-w-xl h-screen flex flex-col shadow-2xl p-6 overflow-y-auto">
            
            {/* Modal header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-6">
              <div className="flex items-center space-x-2">
                {isRestaurantMode ? (
                  <Utensils className="w-5 h-5 text-emerald-600" />
                ) : (
                  <Boxes className="w-5 h-5 text-emerald-600" />
                )}
                <h3 className="font-bold text-slate-900 font-sans text-base">
                  {isRestaurantMode
                    ? (editingItem ? "Edit Menu Dish" : "Add New Menu Item")
                    : (editingItem ? "Edit Inventory Item" : "New Inventory Record")}
                </h3>
              </div>
              
              <div className="flex items-center space-x-2">
                {editingItem && (!isRestaurantMode || barcodeEntries.length > 0) && (
                  <button
                    type="button"
                    onClick={() => handleOpenPrintModal({ ...formData, id: editingItem.id } as Item)}
                    className="inline-flex items-center space-x-1.5 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-bold transition"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Labels</span>
                  </button>
                )}
                <button
                  id="close-item-modal-btn"
                  onClick={() => setIsModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 text-sm font-semibold select-none bg-slate-100 rounded-lg px-2.5 py-1 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-5 flex-1 flex flex-col justify-between">
              {isRestaurantMode ? (
                <div className="space-y-4">
                  {/* Restaurant Item Architecture Role Selector */}
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                    <label className="block text-[10px] font-black text-slate-600 uppercase tracking-wider">Item Usage & Stock Architecture</label>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        { id: 'menu_dish', title: 'Menu Dish', sub: 'No Stock Tracked' },
                        { id: 'direct_sell', title: 'Direct-Sell Drink', sub: 'Menu + Auto Stock' },
                        { id: 'purchase_item', title: 'Purchase Stock', sub: 'Hidden from Menu' }
                      ] as { id: ItemRole; title: string; sub: string }[]).map(roleOpt => {
                        const active = (formData.itemRole || (formData.trackStock ? 'direct_sell' : 'menu_dish')) === roleOpt.id;
                        return (
                          <button
                            key={roleOpt.id}
                            id={`modal-item-role-${roleOpt.id}`}
                            type="button"
                            onClick={() => {
                              setFormData(prev => ({
                                ...prev,
                                itemRole: roleOpt.id,
                                trackStock: roleOpt.id !== 'menu_dish',
                                unit: roleOpt.id === 'purchase_item'
                                  ? (prev.unit === 'PLATE' || prev.unit === 'BOWL' ? 'KGS' : prev.unit)
                                  : (roleOpt.id === 'menu_dish' && (prev.unit === 'KGS' || prev.unit === 'LTR') ? 'PLATE' : prev.unit),
                                category: roleOpt.id === 'purchase_item' && (!prev.category || prev.category === 'Main Course')
                                  ? 'Raw Ingredients'
                                  : prev.category
                              }));
                              setShowPackagedStockSection(roleOpt.id !== 'menu_dish');
                            }}
                            className={`p-2 rounded-lg border text-left transition cursor-pointer ${
                              active
                                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            <div className="text-[11px] font-bold leading-tight">{roleOpt.title}</div>
                            <div className={`text-[9px] mt-0.5 ${active ? 'text-emerald-300' : 'text-slate-400'}`}>{roleOpt.sub}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {formData.itemRole === 'purchase_item' ? (
                    <div className="space-y-4">
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900">
                        Purchase items never appear on Dining Table or Waiter menus. Purchases add stock here, and <strong>Kitchen Stock Issue</strong> deducts stock as raw materials are used.
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Purchase Item Name *</label>
                        <input
                          id="modal-item-name"
                          type="text"
                          name="name"
                          required
                          value={formData.name}
                          onChange={handleInputChange}
                          placeholder="e.g. Amul Paneer Block / Basmati Rice / Cooking Oil"
                          className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-bold"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Ingredient Category</label>
                          <input
                            id="modal-item-category"
                            type="text"
                            name="category"
                            value={formData.category || ""}
                            onChange={handleInputChange}
                            placeholder="e.g. Dairy / Vegetables / Spices"
                            className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Stock Unit</label>
                          <select
                            id="modal-item-unit"
                            name="unit"
                            value={formData.unit}
                            onChange={handleInputChange}
                            className="w-full px-2.5 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs bg-white outline-none font-bold"
                          >
                            {Array.from(new Set([...UNITS, ...RESTAURANT_UNITS, ...(formData.unit ? [formData.unit] : [])])).map(unit => (
                              <option key={unit} value={unit}>{unit}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Purchase Rate (₹)</label>
                          <input
                            id="modal-item-purchase-price"
                            type="number"
                            name="purchasePrice"
                            min="0"
                            step="0.01"
                            value={formData.purchasePrice || ""}
                            onChange={handleInputChange}
                            placeholder="₹ 320"
                            className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Current Stock</label>
                          <input
                            id="modal-item-stock-qty"
                            type="number"
                            name="stockQuantity"
                            step="any"
                            value={formData.stockQuantity}
                            onChange={handleInputChange}
                            className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-mono font-bold outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Low Stock Alert</label>
                          <input
                            id="modal-item-min-alert"
                            type="number"
                            name="minStockAlert"
                            min="0"
                            step="any"
                            value={formData.minStockAlert}
                            onChange={handleInputChange}
                            className="w-full px-2.5 py-2 border border-slate-300 rounded-lg text-xs font-mono outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">GST Rate (%)</label>
                          <select
                            id="modal-item-gstrate"
                            name="gstRate"
                            value={formData.gstRate}
                            onChange={handleInputChange}
                            className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white font-bold outline-none"
                          >
                            {TAX_RATES.map(rate => (
                              <option key={rate} value={rate}>{rate}% GST</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">HSN Code (Optional)</label>
                          <input
                            id="modal-item-hsn"
                            type="text"
                            name="hsn"
                            maxLength={8}
                            value={formData.hsn}
                            onChange={handleInputChange}
                            placeholder="e.g. 0406"
                            className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-mono outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                  <>
                  {/* Dish Name & Short Code */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Dish / Item Name *</label>
                      <input
                        id="modal-item-name"
                        type="text"
                        name="name"
                        required
                        value={formData.name}
                        onChange={handleInputChange}
                        placeholder="e.g. Paneer Butter Masala / Masala Dosa"
                        className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Short Code</label>
                      <input
                        id="modal-item-shortcode"
                        type="text"
                        name="shortCode"
                        maxLength={10}
                        value={formData.shortCode || ""}
                        onChange={handleInputChange}
                        placeholder="e.g. PBM / 101"
                        className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-mono font-bold uppercase"
                      />
                    </div>
                  </div>

                  {/* Dietary Type Selector */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Dietary Preference</label>
                    <div className="grid grid-cols-4 gap-2">
                      {([
                        { id: 'veg', label: 'Veg' },
                        { id: 'non_veg', label: 'Non-Veg' },
                        { id: 'egg', label: 'Egg' },
                        { id: 'beverage', label: 'Drink' }
                      ] as const).map(opt => {
                        const selected = (formData.dietaryType || 'veg') === opt.id;
                        return (
                          <button
                            id={`modal-dietary-opt-${opt.id}`}
                            key={opt.id}
                            type="button"
                            onClick={() => setFormData(prev => ({ ...prev, dietaryType: opt.id }))}
                            className={`px-2.5 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                              selected
                                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <DietaryMark type={opt.id} />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Course / Category & Kitchen Station */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Menu Course / Category</label>
                      <input
                        id="modal-item-category"
                        type="text"
                        name="category"
                        list="restaurant-categories-list"
                        value={formData.category || ""}
                        onChange={handleInputChange}
                        placeholder="e.g. Main Course / Starters"
                        className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-semibold"
                      />
                      <datalist id="restaurant-categories-list">
                        {RESTAURANT_CATEGORIES.map(c => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Kitchen / KOT Station</label>
                      <input
                        id="modal-item-station"
                        type="text"
                        name="kitchenStation"
                        list="kitchen-stations-list"
                        value={formData.kitchenStation || ""}
                        onChange={handleInputChange}
                        placeholder="e.g. Indian Kitchen / Tandoor"
                        className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-semibold"
                      />
                      <datalist id="kitchen-stations-list">
                        {kitchenStationOptions.map(st => (
                          <option key={st} value={st} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  {/* Serving Unit & GST */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Serving Unit</label>
                      <select
                        id="modal-item-unit"
                        name="unit"
                        value={formData.unit}
                        onChange={handleInputChange}
                        className="w-full px-2.5 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs bg-white outline-none font-bold"
                      >
                        {Array.from(new Set([...RESTAURANT_UNITS, ...(formData.unit ? [formData.unit] : [])])).map(unit => (
                          <option key={unit} value={unit}>{unit}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">GST Rate (%)</label>
                      <select
                        id="modal-item-gstrate"
                        name="gstRate"
                        value={formData.gstRate}
                        onChange={handleInputChange}
                        className="w-full px-2.5 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs bg-white outline-none font-bold"
                      >
                        {TAX_RATES.map(rate => (
                          <option key={rate} value={rate}>{rate}% GST</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Menu Pricing Card: Full & Optional Half Price */}
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <span className="text-[11px] font-black text-slate-700 uppercase tracking-wider block">
                      Menu Portion Pricing
                    </span>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-emerald-800 uppercase mb-1">Full / Regular Price (₹) *</label>
                        <input
                          id="modal-item-sale-price"
                          type="number"
                          name="salePrice"
                          min="0"
                          step="0.01"
                          required
                          value={formData.salePrice || ""}
                          onChange={handleInputChange}
                          placeholder="₹ 220"
                          className="w-full px-2.5 py-2 bg-white border border-emerald-300 rounded-lg text-xs font-mono font-bold text-emerald-900 outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Half / Small Price (₹, optional)</label>
                        <input
                          id="modal-item-half-price"
                          type="number"
                          name="halfPrice"
                          min="0"
                          step="0.01"
                          value={formData.halfPrice || ""}
                          onChange={handleInputChange}
                          placeholder="₹ 140 (leave blank if N/A)"
                          className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Availability Toggle */}
                  <div className="flex items-center justify-between p-3.5 bg-white border border-slate-200 rounded-xl">
                    <div>
                      <p className="text-xs font-bold text-slate-800">Available on Menu Today</p>
                      <p className="text-[11px] text-slate-500">Uncheck to mark as Sold Out across POS & Waiter tablets</p>
                    </div>
                    <button
                      id="modal-item-available-toggle"
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, isAvailable: prev.isAvailable === false ? true : false }))}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                        formData.isAvailable !== false
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      {formData.isAvailable !== false ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Available</span>
                        </>
                      ) : (
                        <>
                          <Ban className="w-3.5 h-3.5" />
                          <span>Sold Out</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Direct-Sell Packaged Stock & Barcodes (Shown only when direct_sell or expanded) */}
                  {(formData.itemRole === 'direct_sell' || showPackagedStockSection) && (
                    <div className="p-3.5 space-y-3 bg-sky-50/40 border border-sky-200 rounded-xl">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-sky-900">Direct-Sell Stock, Cost & Barcodes</span>
                        {formData.itemRole !== 'direct_sell' && (
                          <button
                            type="button"
                            onClick={() => setShowPackagedStockSection(false)}
                            className="text-[11px] text-slate-500 hover:text-slate-700"
                          >
                            Hide
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">HSN / SAC Code</label>
                          <input
                            id="modal-item-hsn"
                            type="text"
                            name="hsn"
                            maxLength={8}
                            value={formData.hsn}
                            onChange={handleInputChange}
                            placeholder="e.g. 2106 / 2201"
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Purchase Price (₹)</label>
                          <input
                            type="number"
                            name="purchasePrice"
                            min="0"
                            step="0.01"
                            value={formData.purchasePrice || ""}
                            onChange={handleInputChange}
                            placeholder="₹ 0"
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono outline-none"
                          />
                        </div>
                      </div>

                      {formData.trackStock && (
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Current Stock</label>
                            <input
                              id="modal-item-stock-qty"
                              type="number"
                              name="stockQuantity"
                              value={formData.stockQuantity}
                              onChange={handleInputChange}
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono font-bold outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Low Stock Alert</label>
                            <input
                              id="modal-item-min-alert"
                              type="number"
                              name="minStockAlert"
                              min="0"
                              value={formData.minStockAlert}
                              onChange={handleInputChange}
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono outline-none"
                            />
                          </div>
                        </div>
                      )}

                      <div className="pt-2 border-t border-sky-100 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                            <Barcode className="w-3.5 h-3.5 text-emerald-600" />
                            Barcodes ({barcodeEntries.length})
                          </span>
                          <button
                            type="button"
                            onClick={handleGenerateCustomBarcode}
                            className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                          >
                            + Auto-Generate
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={newBarcodeInput}
                            onChange={(e) => setNewBarcodeInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddBarcode();
                              }
                            }}
                            placeholder="Scan or type barcode..."
                            className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-mono outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddBarcode()}
                            className="px-3 py-1.5 bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer"
                          >
                            Add
                          </button>
                        </div>
                        {barcodeWarning && (
                          <p className="text-[11px] text-amber-700">{barcodeWarning}</p>
                        )}
                        {barcodeEntries.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {barcodeEntries.map((entry, idx) => (
                              <span key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-200 rounded text-[11px] font-mono text-slate-700">
                                {entry.code}
                                <button type="button" onClick={() => handleRemoveBarcode(idx)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  {formData.itemRole === 'menu_dish' && !showPackagedStockSection && (
                    <button
                      type="button"
                      onClick={() => setShowPackagedStockSection(true)}
                      className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline cursor-pointer"
                    >
                      + Add Optional HSN / Barcode
                    </button>
                  )}
                  </>
                  )}
                </div>
              ) : (
              <div className="space-y-4">
                {/* Product Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5 label-required">Product Name *</label>
                  <input
                    id="modal-item-name"
                    type="text"
                    name="name"
                    required
                    value={formData.name}
                    onChange={handleInputChange}
                    placeholder="e.g. Denim Stretch Jeans / Basmati Rice 25kg / LED Bulb 9W"
                    className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-bold"
                  />
                </div>

                {/* Brand & Category side-by-side */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Brand / Company</label>
                    <input
                      type="text"
                      name="brand"
                      value={formData.brand}
                      onChange={handleInputChange}
                      placeholder="e.g. Philips / Raymond / Nestle"
                      className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Category</label>
                    <input
                      type="text"
                      name="category"
                      value={formData.category}
                      onChange={handleInputChange}
                      placeholder="e.g. Electronics / Apparel / Grocery"
                      className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none"
                    />
                  </div>
                </div>

                {/* MULTIPLE BARCODES SECTION */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-1.5">
                      <Barcode className="w-4 h-4 text-emerald-600" />
                      <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                        Product Barcodes ({barcodeEntries.length})
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleGenerateCustomBarcode}
                      className="inline-flex items-center space-x-1.5 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold shadow-xs transition active:scale-95 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Generate Custom Barcode</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Link multiple barcodes (e.g. Store Custom, Manufacturer EAN, Outer Box or Size/Variant). Any linked barcode can be scanned at POS checkout.
                  </p>

                  {/* Add / Scan New Barcode Input Group */}
                  <div className="flex items-center gap-2">
                    <select
                      value={newBarcodeType}
                      onChange={(e) => setNewBarcodeType(e.target.value as any)}
                      className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-medium outline-none focus:border-emerald-500 shrink-0"
                    >
                      <option value="custom">Store Custom</option>
                      <option value="manufacturer">Manufacturer EAN</option>
                      <option value="pack">Outer Box / Pack</option>
                      <option value="variant">Size / Variant</option>
                    </select>

                    <input
                      type="text"
                      value={newBarcodeInput}
                      onChange={(e) => setNewBarcodeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddBarcode();
                        }
                      }}
                      placeholder="Scan with barcode gun or type barcode..."
                      className="flex-1 px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs font-mono outline-none bg-white"
                    />

                    <button
                      type="button"
                      onClick={() => handleAddBarcode()}
                      className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold shrink-0 transition"
                    >
                      + Add
                    </button>
                  </div>

                  {/* Warning on Duplicate Barcode */}
                  {barcodeWarning && (
                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>{barcodeWarning}</span>
                    </div>
                  )}

                  {/* Linked Barcodes List */}
                  {barcodeEntries.length > 0 ? (
                    <div className="space-y-2 pt-1 max-h-48 overflow-y-auto">
                      {barcodeEntries.map((entry, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-3 shadow-2xs hover:border-slate-300 transition"
                        >
                          <div className="flex items-center space-x-3 min-w-0">
                            {/* Barcode mini preview */}
                            <div className="bg-slate-50 border border-slate-100 rounded p-1 w-24 shrink-0 flex items-center justify-center">
                              <BarcodeSvg
                                value={entry.code}
                                width={85}
                                height={24}
                                fontSize={8}
                                showText={false}
                              />
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold text-slate-800 truncate">
                                  {entry.code}
                                </span>
                                {entry.isPrimary && (
                                  <span className="text-[9px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-200 px-1.5 py-0.2 rounded-full uppercase">
                                    Primary
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[10px] text-slate-400 capitalize">
                                  {entry.type === "custom" && "🏷️ Store Custom"}
                                  {entry.type === "manufacturer" && "🏭 Manufacturer EAN"}
                                  {entry.type === "pack" && "📦 Outer Pack"}
                                  {entry.type === "variant" && "🎨 Size/Variant"}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center space-x-1.5 shrink-0">
                            {!entry.isPrimary && (
                              <button
                                type="button"
                                onClick={() => handleSetPrimaryBarcode(idx)}
                                className="px-2 py-1 text-[10px] font-bold text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded border border-slate-200 transition"
                                title="Set as primary barcode"
                              >
                                Set Primary
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveBarcode(idx)}
                              className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                              title="Remove Barcode"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-3 text-center text-slate-400 border border-dashed border-slate-200 rounded-xl text-xs">
                      No barcodes linked yet. Click "Generate Custom Barcode" or scan with a barcode gun.
                    </div>
                  )}
                </div>

                {/* HSN Code & Unit side-by-side */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">HSN Code</label>
                    <input
                      id="modal-item-hsn"
                      type="text"
                      name="hsn"
                      maxLength={8}
                      value={formData.hsn}
                      onChange={handleInputChange}
                      placeholder="e.g. 6203 / 1006"
                      className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Commercial Unit</label>
                    <select
                      id="modal-item-unit"
                      name="unit"
                      value={formData.unit}
                      onChange={handleInputChange}
                      className="w-full px-2 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs bg-white outline-none font-bold"
                    >
                      {UNITS.map(unit => (
                        <option key={unit} value={unit}>{unit}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Multi-Tier Pricing Card */}
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                  <span className="text-[11px] font-black text-slate-700 uppercase tracking-wider block">
                    💰 Multi-Tier Pricing Structure
                  </span>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Purchase Price</label>
                      <input
                        type="number"
                        name="purchasePrice"
                        min="0"
                        value={formData.purchasePrice || ""}
                        onChange={handleInputChange}
                        placeholder="₹ 1200"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Printed MRP</label>
                      <input
                        type="number"
                        name="mrp"
                        min="0"
                        value={formData.mrp || ""}
                        onChange={handleInputChange}
                        placeholder="₹ 1500"
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-emerald-800 uppercase mb-1">Retail Sale Price *</label>
                      <input
                        id="modal-item-sale-price"
                        type="number"
                        name="salePrice"
                        min="0"
                        required
                        value={formData.salePrice || ""}
                        onChange={handleInputChange}
                        placeholder="₹ 1400"
                        className="w-full px-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs font-mono font-bold text-emerald-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/80">
                    <div>
                      <label className="block text-[10px] font-bold text-blue-800 uppercase mb-1">Wholesale Rate</label>
                      <input
                        type="number"
                        name="wholesalePrice"
                        min="0"
                        value={formData.wholesalePrice || ""}
                        onChange={handleInputChange}
                        placeholder="₹ 1320"
                        className="w-full px-2.5 py-1.5 bg-white border border-blue-300 rounded-lg text-xs font-mono font-bold text-blue-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-blue-800 uppercase mb-1">Min Wholesale Qty (MOQ)</label>
                      <input
                        type="number"
                        name="minWholesaleQty"
                        min="1"
                        value={formData.minWholesaleQty || ""}
                        onChange={handleInputChange}
                        placeholder="e.g. 5"
                        className="w-full px-2.5 py-1.5 bg-white border border-blue-300 rounded-lg text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* Box Packing Ratio Conversion */}
                <div className="p-3 bg-blue-50/50 border border-blue-200 rounded-xl grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-blue-900 uppercase mb-1">Units per Box / Carton</label>
                    <input
                      type="number"
                      name="boxPackingRatio"
                      min="0"
                      value={formData.boxPackingRatio || ""}
                      onChange={handleInputChange}
                      placeholder="e.g. 24"
                      className="w-full px-2.5 py-1.5 bg-white border border-blue-300 rounded-lg text-xs font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-blue-900 uppercase mb-1">Packaging Unit Name</label>
                    <select
                      name="boxUnit"
                      value={formData.boxUnit}
                      onChange={handleInputChange}
                      className="w-full px-2 py-1.5 bg-white border border-blue-300 rounded-lg text-xs font-bold text-blue-900"
                    >
                      <option value="BOX">BOX</option>
                      <option value="BAG">BAG</option>
                      <option value="CARTON">CARTON</option>
                      <option value="CASE">CASE</option>
                    </select>
                  </div>
                </div>

                {/* Batch & Expiry Tracking Card */}
                <div className="p-3.5 bg-amber-50/60 border border-amber-200/80 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-700" />
                      Batch & Expiry Date Tracking
                    </span>
                    <span className="text-[9px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-bold">Pharma / FMCG / Retail</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-amber-900 uppercase mb-1">Batch Number</label>
                      <input
                        type="text"
                        name="batchNumber"
                        value={formData.batchNumber || ""}
                        onChange={handleInputChange}
                        placeholder="e.g. B-2026/09"
                        className="w-full px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-mono font-bold text-amber-950 placeholder:font-normal"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-amber-900 uppercase mb-1">Mfg Date</label>
                      <input
                        type="date"
                        name="mfgDate"
                        value={formData.mfgDate || ""}
                        onChange={handleInputChange}
                        className="w-full px-2 py-1.5 bg-white border border-amber-300 rounded-lg text-[11px] font-mono font-bold text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-rose-800 uppercase mb-1">Expiry Date</label>
                      <input
                        type="date"
                        name="expiryDate"
                        value={formData.expiryDate || ""}
                        onChange={handleInputChange}
                        className="w-full px-2 py-1.5 bg-white border border-rose-300 rounded-lg text-[11px] font-mono font-bold text-rose-900"
                      />
                    </div>
                  </div>
                  <p className="text-[10px] text-amber-700/80 leading-tight">
                    * Batch and expiry dates will print on invoices and trigger automatic expiry alerts.
                  </p>
                </div>

                {/* GST Tax Rate Selection */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">GST Rate (%)</label>
                  <select
                    id="modal-item-gstrate"
                    name="gstRate"
                    value={formData.gstRate}
                    onChange={handleInputChange}
                    className="w-full px-2 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs bg-white outline-none font-bold"
                  >
                    {TAX_RATES.map(rate => (
                      <option key={rate} value={rate}>{rate}% Tax Bracket</option>
                    ))}
                  </select>
                </div>

                {/* Inventories: Current stock, min alerts */}
                <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Opening Stock</label>
                    <input
                      id="modal-item-stock-qty"
                      type="number"
                      name="stockQuantity"
                      value={formData.stockQuantity}
                      onChange={handleInputChange}
                      placeholder="e.g. 50"
                      className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Low Stock Alert Limit</label>
                    <input
                      id="modal-item-min-alert"
                      type="number"
                      name="minStockAlert"
                      min="0"
                      value={formData.minStockAlert}
                      onChange={handleInputChange}
                      placeholder="e.g. 5"
                      className="w-full px-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-mono"
                    />
                  </div>
                </div>
              </div>
              )}

              {/* Submit Buttons */}
              <div className="pt-6 border-t border-slate-100">
                <button
                  id="save-item-modal-btn"
                  type="submit"
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2.5 px-4 rounded-xl text-xs tracking-wider uppercase shadow transition flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <span>
                    {isRestaurantMode
                      ? formData.itemRole === 'purchase_item'
                        ? "Save Purchase Stock Item"
                        : "Save Menu Dish"
                      : "Save Product Record"}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* Share Menu & Multi-Waiter LAN Ordering Modal */}
      {isShareMenuOpen && (
        <div id="share-waiter-menu-modal" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">Send Menu to Waiters & Multi-Device Access</h3>
                  <p className="text-[11px] text-slate-500">Share digital menu or let multiple waiters take table orders over Wi-Fi</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsShareMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                <div className="font-bold text-emerald-900 flex items-center justify-between">
                  <span>Waiter Wi-Fi / LAN Ordering URLs</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    serverInfo?.allowLanWaiterAccess || !serverInfo?.isDesktopEnv
                      ? "bg-emerald-600 text-white"
                      : "bg-amber-500 text-white"
                  }`}>
                    {serverInfo?.allowLanWaiterAccess || !serverInfo?.isDesktopEnv ? "Wi-Fi Access Active" : "Local Only"}
                  </span>
                </div>
                {serverInfo?.lanUrls && serverInfo.lanUrls.length > 0 ? (
                  <div className="space-y-1.5">
                    {serverInfo.lanUrls.map(url => (
                      <div key={url} className="flex items-center justify-between bg-white border border-emerald-200 px-3 py-2 rounded-lg font-mono text-xs font-bold text-slate-800">
                        <span>{url}</span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(url).catch(() => {});
                          }}
                          className="text-emerald-700 hover:text-emerald-900 flex items-center gap-1 text-[11px] font-sans font-bold cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy URL</span>
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-white border border-emerald-200 px-3 py-2 rounded-lg font-mono text-xs text-slate-700">
                    {typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"}
                  </div>
                )}
                <p className="text-[11px] text-emerald-800">
                  Create Waiter logins in <strong>User Access</strong> (role: <strong>Waiter</strong>). Waiters open the URL above on any phone/tablet on the same Wi-Fi to take Table Orders and print Kitchen KOTs.
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">Ready-to-Send Menu Text ({restaurantMenuItems.filter(i => i.isAvailable !== false).length} Dishes)</span>
                  <button
                    id="copy-waiter-menu-text-btn"
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(buildShareableMenuText()).catch(() => {});
                      setCopiedMenuText(true);
                      setTimeout(() => setCopiedMenuText(false), 2500);
                    }}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedMenuText ? "Copied Menu!" : "Copy for WhatsApp / Waiters"}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={8}
                  value={buildShareableMenuText()}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px] text-slate-700 outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Barcode Print Modal */}
      <BarcodePrintModal
        isOpen={isBarcodePrintModalOpen}
        onClose={() => {
          setIsBarcodePrintModalOpen(false);
          setSelectedItemForPrint(null);
        }}
        item={selectedItemForPrint}
        business={business}
      />

      {/* AI Handwritten / Printed Items Scan Modal */}
      <ItemsScanModal
        isOpen={isScanModalOpen}
        onClose={() => setIsScanModalOpen(false)}
        onItemsImported={handleBatchImportScannedItems}
        existingItems={items}
      />

      {/* Universal Data Migration / CSV Modal */}
      <DataMigrationModal
        isOpen={isMigrationModalOpen}
        onClose={() => setIsMigrationModalOpen(false)}
        onImportCompleted={async () => {
          if (onRefreshDb) await onRefreshDb();
        }}
        existingItems={items}
      />

    </div>
  );
}
