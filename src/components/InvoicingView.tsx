/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from "react";
import { Item, Party, Invoice, InvoiceItem, BusinessProfile } from "../types.js";
import {
  Plus,
  Minus,
  Trash2,
  CalendarDays,
  User,
  ShoppingBag,
  Building2,
  Coins,
  Receipt,
  Scale,
  Gift,
  ArrowRight,
  ScanLine,
  AlertCircle,
  Keyboard,
  Search,
  RotateCcw,
  Info,
  Truck,
  FileText,
  Barcode,
  CreditCard,
  Wallet,
  Banknote,
  QrCode,
  PauseCircle,
  PlayCircle,
  Check,
  CheckCircle2,
  Grid,
  List,
  Percent,
  IndianRupee,
  X,
  ChevronDown,
  ChevronUp,
  Printer,
  Sliders,
  UtensilsCrossed,
  Utensils
} from "lucide-react";
import { InvoiceUploadModal, ParsedInvoiceData } from "./InvoiceUploadModal.js";
import EWayBillModal from "./EWayBillModal.js";
import ThermalDesignerModal from "./ThermalDesignerModal.js";
import KOTPrintModal from "./KOTPrintModal.js";
import { DietaryMark } from "./ItemsView.js";
import { inferDietaryType } from "../utils/dietaryUtils.js";
import { matchItemByBarcode, getItemAllBarcodes } from "../utils/barcodeUtils.js";
import { RestaurantTable, TableRunningOrderItem } from "../types.js";
import { buildRunningItemsSummary, restoreRunningLinesFromTable } from "../utils/tableOrderUtils.js";

interface InvoicingViewProps {
  key?: React.Key;
  type: 'sale' | 'purchase';
  items: Item[];
  parties: Party[];
  business: BusinessProfile;
  invoiceToEdit?: Invoice | null;
  isReturnMode?: boolean;
  onSaveInvoice: (invoice: Invoice) => Promise<void>;
  onNavigateTab: (tab: string) => void;
  onCancelEdit?: () => void;
  permissions?: any;
  tables?: RestaurantTable[];
  selectedTableForPOS?: RestaurantTable | null;
  tablePOSOpenKey?: number;
  onSelectTableForPOS?: (table: RestaurantTable | null) => void;
  onClearTableForPOS?: () => void;
  onSaveTable?: (table: RestaurantTable) => Promise<void>;
  sessionRole?: string;
  sessionName?: string;
  sessionUsername?: string;
}

interface InvoiceLine {
  itemId: string;
  itemName?: string;
  hsn?: string;
  unit?: string;
  quantity: number;
  customPrice: number;
  discount: number;
  discountType?: 'percent' | 'amount';
  gstRate: number;
  portionLabel?: 'Full' | 'Half';
}

interface ParkedBill {
  id: string;
  timestamp: string;
  invoiceNumber: string;
  customerName: string;
  partyId: string;
  lines: InvoiceLine[];
  extraCharges: Array<{ title: string; amount: number }>;
  notes: string;
  paymentType: 'cash' | 'bank' | 'unpaid';
  totalAmount: number;
}

// Simple Web Audio API sound generator for tactile POS feedback
const playPOSSound = (type: 'beep' | 'success' | 'alert' = 'beep') => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'beep') {
      osc.frequency.setValueAtTime(880, ctx.currentTime); // A5 beep
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } else if (type === 'success') {
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08); // A5
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    }
  } catch {
    // Silent fallback if audio context blocked
  }
};

export default function InvoicingView({
  type,
  items: initialItems,
  parties: initialParties,
  business,
  invoiceToEdit,
  isReturnMode,
  onSaveInvoice,
  onNavigateTab,
  onCancelEdit,
  permissions,
  tables = [],
  selectedTableForPOS = null,
  tablePOSOpenKey = 0,
  onSelectTableForPOS,
  onClearTableForPOS,
  onSaveTable,
  sessionRole,
  sessionName,
  sessionUsername
}: InvoicingViewProps) {
  const perms = permissions || { view: true, create: true, update: true, delete: true };
  const isRestaurantMode = business?.businessType === "restaurant";
  const isWaiterMode = isRestaurantMode && type === "sale" && (sessionRole === "waiter" || perms.create === false);

  // Restaurant & Dining Order States
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<string>(() => selectedTableForPOS?.id || "");
  const [isKotModalOpen, setIsKotModalOpen] = useState(false);

  // Local additions from bill scanning
  const [addedItems, setAddedItems] = useState<Item[]>([]);
  const [addedParties, setAddedParties] = useState<Party[]>([]);

  const items = useMemo(() => {
    const combined = [...initialItems];
    for (const ai of addedItems) {
      if (!combined.some(i => i.id === ai.id)) {
        combined.push(ai);
      }
    }
    return combined;
  }, [initialItems, addedItems]);

  // Menu dishes & direct-sell only in Restaurant Sales; all items in Purchases & Retail
  const posAvailableItems = useMemo(() => {
    if (isRestaurantMode && type === "sale") {
      return items.filter(it => it.itemRole !== "purchase_item");
    }
    if (isRestaurantMode && type === "purchase") {
      return [...items].sort((a, b) => {
        const rank = (it: Item) => (it.itemRole === "purchase_item" ? 0 : it.itemRole === "direct_sell" ? 1 : 2);
        return rank(a) - rank(b);
      });
    }
    return items;
  }, [items, isRestaurantMode, type]);

  const parties = useMemo(() => {
    const combined = [...initialParties];
    for (const ap of addedParties) {
      if (!combined.some(p => p.id === ap.id)) {
        combined.push(ap);
      }
    }
    return combined;
  }, [initialParties, addedParties]);

  // Transaction subtype: sale vs sale_return, purchase vs purchase_return
  const [txSubtype, setTxSubtype] = useState<'sale' | 'purchase' | 'sale_return' | 'purchase_return'>(
    isReturnMode ? (type === "sale" ? "sale_return" : "purchase_return") : type
  );

  // Filter parties by role
  const relevantParties = useMemo(() => {
    return parties.filter(p => p.type === (type === "sale" ? "customer" : "supplier"));
  }, [parties, type]);

  // Form states
  const [selectedPartyId, setSelectedPartyId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [originalInvoiceNumber, setOriginalInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [invoiceLines, setInvoiceLines] = useState<InvoiceLine[]>([]);
  const [extraCharges, setExtraCharges] = useState<Array<{ title: string; amount: number }>>([]);
  const [showExtraChargesSection, setShowExtraChargesSection] = useState(false);

  // Only percentage-labelled service charges are auto-managed. A manually
  // entered charge named simply "Service Charge" must survive table saves,
  // business-setting hydration, and order-type changes.
  const isManagedServiceChargeTitle = (title: string) =>
    /^service charge\s*\(\s*\d+(?:\.\d+)?%\s*\)$/i.test((title || "").trim());

  const isManagedChargeTitle = (title: string) => {
    const t = (title || "").toLowerCase().trim();
    return (
      isManagedServiceChargeTitle(t) ||
      t.startsWith("packaging / parcel charge") ||
      t.startsWith("parcel charge") ||
      t.startsWith("home delivery charge") ||
      t.startsWith("delivery charge")
    );
  };

  const handleOrderTypeChange = (nextType: 'dine_in' | 'takeaway' | 'delivery') => {
    setOrderType(nextType);
    if (nextType !== 'dine_in') {
      setSelectedTableId('');
    }
    if (!isRestaurantMode || type !== 'sale') return;

    const pkgCharge = Number(business?.restaurantPackagingCharge) || 0;
    const delCharge = Number(business?.restaurantDeliveryCharge) || 0;
    const svcPercent = Number(business?.restaurantServiceChargePercent) || 0;

    setExtraCharges(prev => {
      const manualOnly = prev.filter(c => !isManagedChargeTitle(c.title));
      if (nextType === 'takeaway' && pkgCharge > 0) {
        return [...manualOnly, { title: "Packaging / Parcel Charge", amount: pkgCharge }];
      }
      if (nextType === 'delivery' && delCharge > 0) {
        return [...manualOnly, { title: "Home Delivery Charge", amount: delCharge }];
      }
      return manualOnly;
    });

    if (
      (nextType === 'takeaway' && pkgCharge > 0) ||
      (nextType === 'delivery' && delCharge > 0) ||
      (nextType === 'dine_in' && svcPercent > 0 && invoiceLines.length > 0)
    ) {
      setShowExtraChargesSection(true);
    }
  };

  // Automatically compute & sync Dine-In Service Charge (%) when items or orderType changes
  useEffect(() => {
    if (!isRestaurantMode || type !== 'sale' || invoiceToEdit) return;
    const svcPercent = Number(business?.restaurantServiceChargePercent) || 0;

    if (orderType !== 'dine_in' || svcPercent <= 0) {
      setExtraCharges(prev => {
        const filtered = prev.filter(c => !isManagedServiceChargeTitle(c.title));
        return filtered.length === prev.length ? prev : filtered;
      });
      return;
    }

    const runningSubtotal = invoiceLines.reduce((sum, line) => {
      const orig = items.find(i => i.id === line.itemId);
      const rate = line.customPrice !== undefined && !isNaN(line.customPrice) ? line.customPrice : (orig?.salePrice || 0);
      const qty = line.quantity || 0;
      const gross = qty * rate;
      const rawDisc = typeof line.discount === 'number' && !isNaN(line.discount) ? Math.max(0, line.discount) : 0;
      const disc = line.discountType === 'amount'
        ? Math.min(gross, rawDisc)
        : (gross * Math.min(100, rawDisc)) / 100;
      return sum + Math.max(0, gross - disc);
    }, 0);

    if (runningSubtotal <= 0) {
      setExtraCharges(prev => {
        const filtered = prev.filter(c => !isManagedServiceChargeTitle(c.title));
        return filtered.length === prev.length ? prev : filtered;
      });
      return;
    }

    const expectedTitle = `Service Charge (${svcPercent}%)`;
    const expectedAmount = Math.round(((runningSubtotal * svcPercent) / 100) * 100) / 100;

    setExtraCharges(prev => {
      const existingIdx = prev.findIndex(c => isManagedServiceChargeTitle(c.title));
      if (existingIdx >= 0) {
        const cur = prev[existingIdx];
        if (cur.title === expectedTitle && Math.abs((cur.amount || 0) - expectedAmount) < 0.01) {
          return prev;
        }
        const copy = [...prev];
        copy[existingIdx] = { title: expectedTitle, amount: expectedAmount };
        return copy;
      }
      return [...prev, { title: expectedTitle, amount: expectedAmount }];
    });
    setShowExtraChargesSection(true);
  }, [isRestaurantMode, type, orderType, business?.restaurantServiceChargePercent, invoiceLines, items, invoiceToEdit]);

  const [paymentType, setPaymentType] = useState<'cash' | 'bank' | 'unpaid'>('cash');
  const [cashTendered, setCashTendered] = useState<number>(0);
  const [paidAmt, setPaidAmt] = useState<number>(0);
  const [customPaidAmount, setCustomPaidAmount] = useState<boolean>(false);
  const [notes, setNotes] = useState("");
  const [errorText, setErrorText] = useState("");
  const [sourceChallanId, setSourceChallanId] = useState<string | undefined>(undefined);
  const [sourceChallanNumber, setSourceChallanNumber] = useState<string | undefined>(undefined);
  const [sourceQuotationId, setSourceQuotationId] = useState<string | undefined>(undefined);
  const [sourceQuotationNumber, setSourceQuotationNumber] = useState<string | undefined>(undefined);

  // Billing Mode state (GST vs Non-GST 0% Tax)
  const [billingMode, setBillingMode] = useState<'gst' | 'non_gst'>(() => {
    if (invoiceToEdit) {
      return (invoiceToEdit.isNonGst || invoiceToEdit.billingMode === 'non_gst') ? 'non_gst' : 'gst';
    }
    if (business?.defaultBillingMode === 'non_gst' || business?.defaultGstSlab === 0) {
      return 'non_gst';
    }
    if (business?.defaultBillingMode === 'gst' || (business?.defaultGstSlab !== undefined && business?.defaultGstSlab > 0)) {
      return 'gst';
    }
    try {
      const saved = localStorage.getItem('billingonhand_billing_mode');
      if (saved === 'non_gst' || saved === 'gst') return saved;
    } catch {}
    return 'gst';
  });

  // Helper to determine effective GST rate when adding/selecting items
  const getEffectiveItemGstRate = (itemGstRate: number | undefined) => {
    if (type === "sale") {
      if (billingMode === 'non_gst' || business?.defaultBillingMode === 'non_gst' || business?.defaultGstSlab === 0) {
        return 0;
      }
    }
    return itemGstRate ?? 0;
  };

  // Toggle billing mode and sync line items
  const handleToggleBillingMode = (newMode: 'gst' | 'non_gst') => {
    setBillingMode(newMode);
    try {
      localStorage.setItem('billingonhand_billing_mode', newMode);
    } catch {}
    if (newMode === 'non_gst') {
      setInvoiceLines(prev => prev.map(line => ({ ...line, gstRate: 0 })));
    } else {
      setInvoiceLines(prev => prev.map(line => {
        const origItem = items.find(i => i.id === line.itemId);
        return { ...line, gstRate: origItem ? origItem.gstRate : line.gstRate };
      }));
    }
  };

  // Sync with business settings if changed
  useEffect(() => {
    if (!invoiceToEdit && type === "sale") {
      if (business?.defaultBillingMode === 'non_gst' || business?.defaultGstSlab === 0) {
        setBillingMode('non_gst');
        setInvoiceLines(prev => prev.map(line => ({ ...line, gstRate: 0 })));
      }
    }
  }, [business?.defaultBillingMode, business?.defaultGstSlab, invoiceToEdit, type]);

  // Quick-Pick Catalog UI state
  const [showCatalog, setShowCatalog] = useState(true);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogCategory, setCatalogCategory] = useState<string>("all");

  // Party selection Autocomplete state
  const [partySearchText, setPartySearchText] = useState("");
  const [isPartySearchOpen, setIsPartySearchOpen] = useState(false);
  const [partyHighlightedIndex, setPartyHighlightedIndex] = useState(0);

  // Quick Terminal Barcode Scanner state
  const [quickQuery, setQuickQuery] = useState("");
  const [isQuickTerminalFocused, setIsQuickTerminalFocused] = useState(false);
  const [quickHighlightedIndex, setQuickHighlightedIndex] = useState(0);
  const [quickNotification, setQuickNotification] = useState("");

  // Parked / Held Bills state
  const [parkedBills, setParkedBills] = useState<ParkedBill[]>([]);
  const [isParkedModalOpen, setIsParkedModalOpen] = useState(false);

  // Notes accordion
  const [showNotes, setShowNotes] = useState(false);

  // E-Way Bill & E-Invoice Modal state
  const [ewayBillModalInvoice, setEwayBillModalInvoice] = useState<Invoice | null>(null);
  const [isThermalDesignerOpen, setIsThermalDesignerOpen] = useState(false);

  // Supplier Bill Scanner state (Only visible if Gemini AI credits are available)
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [scanNotification, setScanNotification] = useState("");
  const [isScanAvailable, setIsScanAvailable] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const checkQuota = () => {
      fetch("/api/ai/quota-status")
        .then(res => res.json())
        .then(data => {
          if (isMounted && data && typeof data.available === "boolean") {
            setIsScanAvailable(data.available);
          }
        })
        .catch(() => {
          if (isMounted) {
            setIsScanAvailable(false);
          }
        });
    };

    checkQuota();
    // Warm-up retry for Windows desktop app when local Express server initializes
    const t1 = setTimeout(checkQuota, 1500);
    const t2 = setTimeout(checkQuota, 3500);

    return () => {
      isMounted = false;
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [type]);

  const handleInvoiceParsed = (parsedData: ParsedInvoiceData) => {
    // 1. Match or Auto-create Supplier
    let supplierId = "";
    if (parsedData.supplierGstin) {
      const cleanGst = parsedData.supplierGstin.trim().toUpperCase();
      const matchedByGstin = parties.find(
        p => p.type === "supplier" && p.gstin && p.gstin.trim().toUpperCase() === cleanGst
      );
      if (matchedByGstin) {
        supplierId = matchedByGstin.id;
        setSelectedPartyId(matchedByGstin.id);
        setPartySearchText(matchedByGstin.name);
      }
    }
    
    if (!supplierId && parsedData.supplierName) {
      const cleanName = parsedData.supplierName.toLowerCase().trim();
      const matchedByName = parties.find(
        p => p.type === "supplier" && (
          p.name.toLowerCase().includes(cleanName) ||
          cleanName.includes(p.name.toLowerCase())
        )
      );
      if (matchedByName) {
        supplierId = matchedByName.id;
        setSelectedPartyId(matchedByName.id);
        setPartySearchText(matchedByName.name);
      }
    }

    // If supplier is not in database, auto-register them
    if (!supplierId && (parsedData.supplierName || parsedData.supplierGstin)) {
      const newSupplierId = `sup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newSupplier: Party = {
        id: newSupplierId,
        name: parsedData.supplierName || "New Supplier",
        type: "supplier",
        gstin: parsedData.supplierGstin || "",
        address: parsedData.supplierAddress || "",
        state: parsedData.supplierState || "",
        phone: parsedData.supplierPhone || "",
        email: parsedData.supplierEmail || "",
        initialBalance: 0,
        currentBalance: 0
      };
      setAddedParties(prev => [...prev, newSupplier]);
      setSelectedPartyId(newSupplier.id);
      setPartySearchText(newSupplier.name);
      fetch("/api/parties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newSupplier)
      }).catch(() => {});
    }

    // 2. Set invoice number and date
    if (parsedData.invoiceNumber) {
      setInvoiceNumber(parsedData.invoiceNumber);
    }
    if (parsedData.invoiceDate) {
      setInvoiceDate(parsedData.invoiceDate);
    }

    // 3. Map items to lines and register any new items from the bill
    if (parsedData.items && parsedData.items.length > 0) {
      const newLines: InvoiceLine[] = [];
      const newItemsToRegister: Item[] = [];

      parsedData.items.forEach((extractedItem, idx) => {
        const cleanExtractedName = (extractedItem.name || "").toLowerCase().trim();
        const cleanExtractedHsn = (extractedItem.hsn || "").trim();

        const matchedDbItem = items.find(i => {
          const dbName = i.name.toLowerCase().trim();
          return dbName === cleanExtractedName || 
                 dbName.includes(cleanExtractedName) || 
                 cleanExtractedName.includes(dbName) ||
                 (cleanExtractedHsn && i.hsn && cleanExtractedHsn === i.hsn.trim());
        });

        const parsedGstRate = extractedItem.gstRate !== undefined && extractedItem.gstRate !== null
          ? Number(extractedItem.gstRate)
          : (matchedDbItem?.gstRate !== undefined ? Number(matchedDbItem.gstRate) : 0);

        if (matchedDbItem) {
          const desiredTrackStock = extractedItem.trackStock !== undefined
            ? Boolean(extractedItem.trackStock)
            : matchedDbItem.trackStock;
          const desiredRole = extractedItem.itemRole || matchedDbItem.itemRole;
          if (desiredTrackStock !== matchedDbItem.trackStock || desiredRole !== matchedDbItem.itemRole) {
            fetch("/api/items", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...matchedDbItem,
                trackStock: desiredTrackStock,
                itemRole: desiredRole
              })
            }).catch(() => {});
          }
          newLines.push({
            itemId: matchedDbItem.id,
            quantity: extractedItem.quantity || 1,
            customPrice: extractedItem.rate || matchedDbItem.purchasePrice,
            discount: extractedItem.discount || 0,
            discountType: 'percent',
            gstRate: parsedGstRate
          });
        } else {
          // Register this new item from the bill with accurate details and stockable flag
          const isStockable = extractedItem.trackStock !== undefined ? Boolean(extractedItem.trackStock) : true;
          const resolvedRole = extractedItem.itemRole || (
            isRestaurantMode && type === "purchase"
              ? (isStockable ? "purchase_item" : "menu_dish")
              : undefined
          );
          const newItemId = `item_scanned_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
          const newItem: Item = {
            id: newItemId,
            name: extractedItem.name || `Scanned Item ${idx + 1}`,
            hsn: extractedItem.hsn || "",
            purchasePrice: extractedItem.rate || 0,
            salePrice: resolvedRole === "purchase_item" ? 0 : Math.round((extractedItem.rate || 0) * 1.15),
            stockQuantity: 0,
            minStockAlert: 5,
            gstRate: parsedGstRate,
            unit: extractedItem.unit || "Nos",
            trackStock: isStockable,
            itemRole: resolvedRole
          };
          newItemsToRegister.push(newItem);

          newLines.push({
            itemId: newItem.id,
            quantity: extractedItem.quantity || 1,
            customPrice: extractedItem.rate || 0,
            discount: extractedItem.discount || 0,
            discountType: 'percent',
            gstRate: parsedGstRate
          });

          // Save new item to database in background
          fetch("/api/items", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(newItem)
          }).catch(() => {});
        }
      });

      if (newItemsToRegister.length > 0) {
        setAddedItems(prev => [...prev, ...newItemsToRegister]);
      }

      if (newLines.length > 0) {
        setInvoiceLines(newLines);
      }
    }

    // 4. Notes
    setNotes(prev => {
      const scanNote = `Scanned from ${parsedData.supplierName || 'Supplier'} Bill #${parsedData.invoiceNumber}`;
      return prev ? `${prev} | ${scanNote}` : scanNote;
    });

    playPOSSound("success");
    setScanNotification(`Supplier Bill #${parsedData.invoiceNumber} (${parsedData.supplierName || 'Supplier'}) with ${parsedData.items.length} items loaded successfully. Please review and save.`);
    setTimeout(() => setScanNotification(""), 8000);
  };

  // DOM Refs
  const quickInputRef = useRef<HTMLInputElement>(null);
  const partyInputRef = useRef<HTMLInputElement>(null);

  // Resolve active selected party (including Walk-in Cash Customer fallback)
  const activeParty = useMemo(() => {
    if (selectedPartyId === "walkin_customer") {
      return {
        id: "walkin_customer",
        name: "Walk-in Customer (Cash Sale)",
        type: "customer" as const,
        phone: "Counter Sale",
        email: "",
        address: "Store Counter",
        state: business.state,
        gstin: "",
        initialBalance: 0,
        currentBalance: 0
      };
    }
    return parties.find(p => p.id === selectedPartyId);
  }, [parties, selectedPartyId, business.state]);

  // Format currency helpers
  const formatINR = (val: number) => {
    return "₹" + (val || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // Track initialization & active table loads so background state refreshes never wipe the cart
  const initSignatureRef = useRef<string>("");
  const lastLoadedTablePosRef = useRef<string>("");
  const selectedTableIdRef = useRef<string>(selectedTableId);
  useEffect(() => {
    selectedTableIdRef.current = selectedTableId;
  }, [selectedTableId]);

  const loadTableOrderIntoPOS = (incomingTable: RestaurantTable) => {
    const tableFromCurrentState = tables.find(t => t.id === incomingTable.id);
    const incomingUpdatedAt = Date.parse(incomingTable.runningOrderUpdatedAt || "");
    const currentUpdatedAt = Date.parse(tableFromCurrentState?.runningOrderUpdatedAt || "");
    // Prefer the server-refreshed selection unless the live table collection
    // demonstrably contains a newer order snapshot.
    const tbl = tableFromCurrentState && currentUpdatedAt > incomingUpdatedAt
      ? tableFromCurrentState
      : incomingTable;
    const savedDraft = tbl.currentOrderDraft;
    setSelectedTableId(tbl.id);
    setInvoiceNumber(savedDraft?.invoiceNumber || tbl.currentOrderInvoiceNumber || invoiceNumber);
    setInvoiceDate(savedDraft?.invoiceDate || new Date().toISOString().split("T")[0]);
    setOrderType(savedDraft?.orderType || 'dine_in');
    setTxSubtype(savedDraft?.transactionType || "sale");
    setOriginalInvoiceNumber(savedDraft?.originalInvoiceNumber || "");
    setPaymentType(savedDraft?.paymentType || "cash");
    setPaidAmt(Number(savedDraft?.paidAmount) || 0);
    setCashTendered(Number(savedDraft?.cashTendered) || Number(savedDraft?.paidAmount) || 0);
    setCustomPaidAmount(Boolean(savedDraft?.customPaidAmount));
    setSourceChallanId(savedDraft?.sourceChallanId);
    setSourceChallanNumber(savedDraft?.sourceChallanNumber);
    setSourceQuotationId(savedDraft?.sourceQuotationId);
    setSourceQuotationNumber(savedDraft?.sourceQuotationNumber);

    const restoredBillingMode = savedDraft?.billingMode || tbl.runningBillingMode;
    if (restoredBillingMode === 'gst' || restoredBillingMode === 'non_gst') setBillingMode(restoredBillingMode);

    const restoredPartyId = savedDraft?.selectedPartyId || tbl.runningPartyId || "walkin_customer";
    const matchedParty = parties.find(p => p.id === restoredPartyId);
    setSelectedPartyId(restoredPartyId);
    setPartySearchText(savedDraft?.partySearchText || savedDraft?.partyName || matchedParty?.name || tbl.runningPartyName || `Table ${tbl.tableNumber} (Dine-In)`);

    const restoredItems = restoreRunningLinesFromTable(tbl, items, getEffectiveItemGstRate);
    setInvoiceLines(restoredItems);

    const restoredExtras = Array.isArray(tbl.runningExtraCharges)
      ? tbl.runningExtraCharges.map(ec => ({ title: String(ec.title || ""), amount: Number(ec.amount) || 0 }))
      : [];
    setExtraCharges(restoredExtras);
    setShowExtraChargesSection(restoredExtras.length > 0);
    const restoredNotes = savedDraft?.notes ?? tbl.runningNotes ?? "";
    setNotes(restoredNotes);
    setShowNotes(restoredNotes.trim().length > 0);
    setCustomPaidAmount(false);
    setCashTendered(0);
    setErrorText("");
  };

  // Sync / pre-populate form on editing or mode/type initialization (never wipe when dbState refreshes)
  useEffect(() => {
    const nextSignature = `${type}|${invoiceToEdit?.id || ""}|${isReturnMode ? "1" : "0"}`;
    const isNewSignature = initSignatureRef.current !== nextSignature;
    if (!isNewSignature) {
      // If parties loaded asynchronously after mount and no party/table was set yet, default customer gracefully
      if (!invoiceToEdit && !isReturnMode && type === "sale" && !selectedTableIdRef.current && !selectedPartyId && relevantParties.length > 0) {
        const cashParty = relevantParties.find(p => p.name.toLowerCase().includes("cash") || p.name.toLowerCase().includes("walk-in"));
        if (cashParty) {
          setSelectedPartyId(cashParty.id);
          setPartySearchText(cashParty.name);
        } else {
          setSelectedPartyId(relevantParties[0].id);
          setPartySearchText(relevantParties[0].name);
        }
      }
      return;
    }

    initSignatureRef.current = nextSignature;

    if (invoiceToEdit) {
      setTxSubtype(invoiceToEdit.type as any);
      setSelectedPartyId(invoiceToEdit.partyId);
      const prt = parties.find(p => p.id === invoiceToEdit.partyId);
      if (prt) setPartySearchText(prt.name);
      else if (invoiceToEdit.partyName) setPartySearchText(invoiceToEdit.partyName);

      setInvoiceNumber(invoiceToEdit.invoiceNumber);
      setOriginalInvoiceNumber(invoiceToEdit.originalInvoiceNumber || "");
      setInvoiceDate(invoiceToEdit.date);
      setNotes(invoiceToEdit.notes || "");
      setSourceChallanId(invoiceToEdit.sourceChallanId);
      setSourceChallanNumber(invoiceToEdit.sourceChallanNumber);
      setSourceQuotationId(invoiceToEdit.sourceQuotationId);
      setSourceQuotationNumber(invoiceToEdit.sourceQuotationNumber);
      setPaymentType(invoiceToEdit.paymentType || (invoiceToEdit.type.includes("return") ? "unpaid" : "cash"));
      setPaidAmt(invoiceToEdit.paidAmount || 0);
      setCashTendered(invoiceToEdit.paidAmount || 0);
      setCustomPaidAmount(true);
      setExtraCharges(invoiceToEdit.extraCharges || []);
      if (invoiceToEdit.extraCharges && invoiceToEdit.extraCharges.length > 0) {
        setShowExtraChargesSection(true);
      }

      if (invoiceToEdit.items && invoiceToEdit.items.length > 0) {
        setInvoiceLines(invoiceToEdit.items.map(item => {
          const discountAmt = item.discount || 0;
          const gross = (item.quantity || 0) * (item.price || 0);
          let discType: 'percent' | 'amount' = 'percent';
          let discVal = 0;

          if (discountAmt > 0) {
            if (gross > 0) {
              const pct = (discountAmt / gross) * 100;
              if (Number.isInteger(pct) || Number(pct.toFixed(2)) === pct) {
                discVal = parseFloat(pct.toFixed(2));
                discType = 'percent';
              } else {
                discVal = discountAmt;
                discType = 'amount';
              }
            } else {
              discVal = discountAmt;
              discType = 'amount';
            }
          }

          return {
            itemId: item.itemId,
            itemName: item.itemName,
            hsn: item.hsn,
            quantity: item.quantity,
            customPrice: item.price,
            discount: discVal,
            discountType: discType,
            gstRate: item.gstRate,
            portionLabel: item.portionLabel || (item.itemName?.toLowerCase().includes("(half)") ? "Half" : undefined)
          };
        }));
      }
    } else if (isReturnMode) {
      const returnSubtype = type === "sale" ? "sale_return" : "purchase_return";
      setTxSubtype(returnSubtype);
      setSelectedPartyId("");
      setPartySearchText("");
      setOriginalInvoiceNumber("");
      setNotes("");
      setPaymentType("unpaid");
      setCustomPaidAmount(false);
      setExtraCharges([]);
      setInvoiceLines([{ itemId: "", quantity: 1, customPrice: 0, discount: 0, discountType: 'percent', gstRate: 0 }]);
      const randomSuffix = Math.floor(100 + Math.random() * 900);
      const prefix = type === "sale" ? "CN" : "DN";
      setInvoiceNumber(`${prefix}-2026-${randomSuffix}`);
      setInvoiceDate(new Date().toISOString().split("T")[0]);
    } else {
      setTxSubtype(type);
      setOriginalInvoiceNumber("");
      if (type === "purchase") {
        // Completely Fresh Purchase Bill (Zero dummy/test information)
        setSelectedPartyId("");
        setPartySearchText("");
        setInvoiceNumber("");
        setNotes("");
        setPaymentType("unpaid");
        setPaidAmt(0);
        setCashTendered(0);
        setCustomPaidAmount(false);
        setExtraCharges([]);
        setInvoiceLines([]);
        setInvoiceDate(new Date().toISOString().split("T")[0]);
      } else {
        // POS Sales Counter Checkout Mode
        const randomSuffix = Math.floor(100 + Math.random() * 900);
        setInvoiceNumber(`INV-2026-${randomSuffix}`);
        setInvoiceDate(new Date().toISOString().split("T")[0]);
        setPaymentType("cash");
        setPaidAmt(0);
        setCashTendered(0);
        setCustomPaidAmount(false);

        // Preserve incoming table order if opening directly from TablesView
        if (!selectedTableForPOS && !selectedTableIdRef.current) {
          const cashParty = relevantParties.find(p => p.name.toLowerCase().includes("cash") || p.name.toLowerCase().includes("walk-in"));
          if (cashParty) {
            setSelectedPartyId(cashParty.id);
            setPartySearchText(cashParty.name);
          } else if (relevantParties.length > 0) {
            setSelectedPartyId(relevantParties[0].id);
            setPartySearchText(relevantParties[0].name);
          } else {
            setSelectedPartyId("walkin_customer");
            setPartySearchText("Walk-in Customer (Cash Sale)");
          }
          setNotes("");
          setExtraCharges([]);
          setInvoiceLines([]);
        }
      }
    }
  }, [type, invoiceToEdit, isReturnMode, parties, relevantParties, selectedTableForPOS]);

  // Restore a table only after the item catalog is ready. This avoids marking
  // an early, partially hydrated snapshot as loaded and losing catalog recovery.
  useEffect(() => {
    if (!selectedTableForPOS) {
      lastLoadedTablePosRef.current = "";
      return;
    }
    if (items.length === 0) return;
    const restoreKey = selectedTableForPOS.id + "::" + tablePOSOpenKey;
    if (restoreKey !== lastLoadedTablePosRef.current) {
      lastLoadedTablePosRef.current = restoreKey;
      loadTableOrderIntoPOS(selectedTableForPOS);
    }
  }, [selectedTableForPOS, items, tablePOSOpenKey]);

  // Subtype toggle handler
  const handleToggleSubtype = (newSub: 'sale' | 'purchase' | 'sale_return' | 'purchase_return') => {
    setTxSubtype(newSub);
    if (!invoiceToEdit || !invoiceToEdit.id) {
      const prefix = newSub === "sale_return" ? "CN" : newSub === "purchase_return" ? "DN" : newSub === "sale" ? "INV" : "PUR";
      const randomSuffix = Math.floor(100 + Math.random() * 900);
      setInvoiceNumber(`${prefix}-2026-${randomSuffix}`);
      if (newSub.includes("return")) {
        setPaymentType("unpaid");
      }
    }
  };

  // Quick select Walk-in Customer
  const handleSelectWalkInCustomer = () => {
    const cashParty = relevantParties.find(p => p.name.toLowerCase().includes("cash") || p.name.toLowerCase().includes("walk-in"));
    if (cashParty) {
      setSelectedPartyId(cashParty.id);
      setPartySearchText(cashParty.name);
    } else {
      setSelectedPartyId("walkin_customer");
      setPartySearchText("Walk-in Customer (Cash Sale)");
    }
    setIsPartySearchOpen(false);
    playPOSSound('beep');
    if (quickInputRef.current) {
      quickInputRef.current.focus();
    }
  };

  // Core financial calculations for invoice
  const computedInvoiceDetails = useMemo(() => {
    let subtotal = 0;
    let taxAmount = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    let totalDiscountGiven = 0;

    const formattedLines: InvoiceItem[] = invoiceLines.map(line => {
      const originalItem = items.find(i => i.id === line.itemId || (line.itemName && i.name.toLowerCase() === line.itemName.toLowerCase()));
      const baseName = originalItem?.name || line.itemName || (line.itemId ? "Item" : "");
      const itemName = line.portionLabel === 'Half' && baseName && !baseName.toLowerCase().includes("(half)")
        ? `${baseName} (Half)`
        : baseName;
      const hsn = originalItem?.hsn || line.hsn || "9999";
      const itemId = originalItem?.id || line.itemId || ("item_" + Date.now());

      if (!itemName) {
        return {
          itemId: "",
          itemName: "",
          hsn: "",
          quantity: 0,
          price: 0,
          discount: 0,
          gstRate: 0,
          amountBeforeTax: 0,
          taxAmount: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: 0
        };
      }

      const rate = line.customPrice !== undefined && !isNaN(line.customPrice) ? line.customPrice : (originalItem?.salePrice || 0);
      const qty = line.quantity || 0;
      const grossAmt = qty * rate;
      const rawDisc = typeof line.discount === 'number' && !isNaN(line.discount) ? Math.max(0, line.discount) : 0;

      let lineDisc = 0;
      if (line.discountType === 'amount') {
        lineDisc = Math.min(grossAmt, rawDisc);
      } else {
        lineDisc = (grossAmt * Math.min(100, rawDisc)) / 100;
      }

      const rawGstRate = line.gstRate !== undefined ? line.gstRate : (originalItem?.gstRate || 0);
      const lineGstRate = (type === "sale" && (billingMode === 'non_gst' || business?.defaultBillingMode === 'non_gst' || business?.defaultGstSlab === 0))
        ? 0
        : rawGstRate;
      const amtBeforeTax = Math.max(0, grossAmt - lineDisc);
      const rowTax = amtBeforeTax * (lineGstRate / 100);
      const rowTotal = amtBeforeTax + rowTax;

      // GST determination based on inter-state shipping rules
      let itemCgst = 0;
      let itemSgst = 0;
      let itemIgst = 0;

      const isInterstate = activeParty && activeParty.state && business.state && activeParty.state !== business.state;

      if (!isInterstate) {
        itemCgst = rowTax / 2;
        itemSgst = rowTax / 2;
      } else {
        itemIgst = rowTax;
      }

      subtotal += amtBeforeTax;
      taxAmount += rowTax;
      cgstTotal += itemCgst;
      sgstTotal += itemSgst;
      igstTotal += itemIgst;
      totalDiscountGiven += lineDisc;

      return {
        itemId: itemId,
        itemName: itemName,
        hsn: hsn,
        quantity: line.quantity,
        price: rate,
        discount: lineDisc,
        gstRate: lineGstRate,
        amountBeforeTax: amtBeforeTax,
        taxAmount: rowTax,
        cgst: itemCgst,
        sgst: itemSgst,
        igst: itemIgst,
        totalAmount: rowTotal,
        portionLabel: line.portionLabel,
        trackStock: originalItem?.trackStock,
        itemRole: originalItem?.itemRole
      };
    }).filter(i => i.itemName.trim() !== "" && (i.quantity > 0 || i.price > 0));

    // Sum up dynamic extra charges
    const extraChargesSum = extraCharges.reduce((sum, curr) => sum + (curr.amount || 0), 0);

    // Multi-Form Customer Scheme & Discount Calculations (Instant Discount, Slab Discount, Cashback, Loyalty)
    const schemeConfig = business.schemeConfig;
    let schemeDiscount = 0;
    let schemeTypeApplied: string | undefined = undefined;
    let cashbackEarned = 0;
    let pointsEarned = 0;

    if (txSubtype === 'sale' && schemeConfig && schemeConfig.enabled) {
      if (schemeConfig.instantDiscount?.enabled && subtotal >= (schemeConfig.instantDiscount.minBillAmount || 0)) {
        if (schemeConfig.instantDiscount.discountType === 'percentage') {
          const raw = (subtotal * (schemeConfig.instantDiscount.discountValue || 0)) / 100;
          schemeDiscount = schemeConfig.instantDiscount.maxDiscountAmount
            ? Math.min(schemeConfig.instantDiscount.maxDiscountAmount, raw)
            : raw;
        } else {
          schemeDiscount = schemeConfig.instantDiscount.discountValue || 0;
        }
        schemeTypeApplied = 'instant_discount';
      }

      if (schemeConfig.slabDiscount?.enabled && schemeConfig.slabDiscount.slabs?.length > 0) {
        const sorted = [...schemeConfig.slabDiscount.slabs].sort((a, b) => b.minAmount - a.minAmount);
        const matched = sorted.find(s => subtotal >= s.minAmount);
        if (matched) {
          const slabVal = matched.discountType === 'percentage'
            ? (subtotal * matched.discountValue) / 100
            : matched.discountValue;
          if (slabVal >= schemeDiscount) {
            schemeDiscount = slabVal;
            schemeTypeApplied = 'slab_discount';
          }
        }
      }

      if (schemeConfig.cashback?.enabled && subtotal >= (schemeConfig.cashback.minBillAmount || 0)) {
        const rawCb = (subtotal * (schemeConfig.cashback.cashbackPercent || 0)) / 100;
        cashbackEarned = schemeConfig.cashback.maxCashbackPerBill
          ? Math.min(schemeConfig.cashback.maxCashbackPerBill, rawCb)
          : rawCb;
      }

      if (schemeConfig.loyalty?.enabled || business.loyaltyConfig?.enabled) {
        const rate = (schemeConfig.loyalty?.pointsPer100Rupees || business.loyaltyConfig?.pointsPer100Rupees || 1);
        const netBase = Math.max(0, subtotal - schemeDiscount);
        pointsEarned = Math.floor((netBase / 100) * rate);
      }
    } else if (txSubtype === 'sale' && business.loyaltyConfig?.enabled) {
      const rate = business.loyaltyConfig.pointsPer100Rupees || 1;
      pointsEarned = Math.floor((subtotal / 100) * rate);
    }

    const netTaxable = Math.max(0, subtotal - schemeDiscount);
    const grandTotal = Math.max(0, netTaxable + taxAmount + extraChargesSum);
    const totalUnits = formattedLines.reduce((acc, curr) => acc + curr.quantity, 0);

    return {
      subtotal,
      taxAmount,
      cgstTotal,
      sgstTotal,
      igstTotal,
      extraChargesSum,
      totalDiscountGiven: totalDiscountGiven + schemeDiscount,
      schemeDiscount,
      schemeTypeApplied,
      cashbackEarned,
      pointsEarned,
      grandTotal,
      itemCount: formattedLines.length,
      totalUnits,
      lines: formattedLines
    };
  }, [invoiceLines, items, activeParty, business, extraCharges, txSubtype]);

  // Monitor total changes to auto-update payment inputs
  useEffect(() => {
    if (!customPaidAmount) {
      if (paymentType === "unpaid") {
        setPaidAmt(0);
        setCashTendered(0);
      } else {
        const roundedTotal = parseFloat(computedInvoiceDetails.grandTotal.toFixed(2));
        setPaidAmt(roundedTotal);
        setCashTendered(roundedTotal);
      }
    }
  }, [computedInvoiceDetails.grandTotal, paymentType, customPaidAmount]);

  // Adjust remaining outstanding balance / change return
  const remainingDebt = useMemo(() => {
    const r = computedInvoiceDetails.grandTotal - paidAmt;
    return r > 0.01 ? parseFloat(r.toFixed(2)) : 0;
  }, [computedInvoiceDetails.grandTotal, paidAmt]);

  // Calculate change to return to customer when cash tendered is greater than total
  const changeToReturn = useMemo(() => {
    if (paymentType !== "cash") return 0;
    const diff = cashTendered - computedInvoiceDetails.grandTotal;
    return diff > 0.01 ? parseFloat(diff.toFixed(2)) : 0;
  }, [paymentType, cashTendered, computedInvoiceDetails.grandTotal]);

  // Add item row line
  const addLineRow = () => {
    setInvoiceLines(prev => [...prev, { itemId: "", quantity: 1, customPrice: 0, discount: 0, discountType: 'percent', gstRate: 0 }]);
  };

  // Remove row line
  const removeLineRow = (idx: number) => {
    setInvoiceLines(prev => prev.filter((_, i) => i !== idx));
    playPOSSound('beep');
  };

  // Select Item catalog row helper
  const handleLineItemChange = (idx: number, itemId: string) => {
    const selectedItem = items.find(i => i.id === itemId);
    if (!selectedItem) return;

    setInvoiceLines(prev => {
      const copy = [...prev];
      copy[idx] = {
        itemId,
        quantity: copy[idx].quantity || 1,
        customPrice: type === "sale" ? selectedItem.salePrice : selectedItem.purchasePrice,
        discount: copy[idx].discount || 0,
        discountType: copy[idx].discountType || 'percent',
        gstRate: getEffectiveItemGstRate(selectedItem.gstRate)
      };
      return copy;
    });
    playPOSSound('beep');
  };

  // Generic Row input change
  const handleLineValueChange = (idx: number, field: 'quantity' | 'customPrice' | 'gstRate' | 'discount', value: number) => {
    setInvoiceLines(prev => {
      const copy = [...prev];
      copy[idx] = {
        ...copy[idx],
        [field]: isNaN(value) ? 0 : Math.max(0, value)
      };
      return copy;
    });
  };

  // Stepper increment / decrement with fractional support for weight/volume units
  const handleStepQuantity = (idx: number, delta: number) => {
    setInvoiceLines(prev => {
      const copy = [...prev];
      const cur = copy[idx].quantity || 1;
      const lineItem = items.find(i => i.id === copy[idx]?.itemId);
      const unitUpper = (lineItem?.unit || "").toUpperCase();
      const isContinuousUnit = !isRestaurantMode && ["KGS", "KG", "GMS", "GM", "LTR", "L", "ML", "MTR", "M"].includes(unitUpper);

      let stepSize = delta > 0 ? 1 : -1;
      if (isContinuousUnit) {
        if (cur < 1 && delta > 0) stepSize = 0.25;
        else if (cur <= 1 && delta < 0) stepSize = -0.25;
        else if (cur < 5 && Math.abs(delta) === 1) stepSize = delta * 0.5;
      }

      const newQty = parseFloat(Math.max(0.001, cur + stepSize).toFixed(3));
      if (newQty <= 0) {
        return prev.filter((_, i) => i !== idx);
      }
      copy[idx] = { ...copy[idx], quantity: newQty };
      return copy;
    });
    playPOSSound('beep');
  };

  // Toggle discount unit (% vs ₹)
  const handleDiscountTypeToggle = (idx: number) => {
    setInvoiceLines(prev => {
      const copy = [...prev];
      const curType = copy[idx].discountType || 'percent';
      copy[idx] = {
        ...copy[idx],
        discountType: curType === 'percent' ? 'amount' : 'percent'
      };
      return copy;
    });
  };

  // Synchronized Party Autocomplete matches
  const matchedParties = useMemo(() => {
    if (!partySearchText.trim()) return relevantParties;
    const lower = partySearchText.toLowerCase();
    return (relevantParties || []).filter(p => 
      (p.name || "").toLowerCase().includes(lower) ||
      (p.gstin && p.gstin.toLowerCase().includes(lower)) ||
      (p.phone && p.phone.toLowerCase().includes(lower))
    );
  }, [relevantParties, partySearchText]);

  // Synchronized Quick Item Autocomplete calculations
  const parsedQuickTerminal = useMemo(() => {
    const trimmed = quickQuery.trim();
    if (!trimmed) {
      return { query: "", qty: 1 };
    }
    const parts = trimmed.split(/\s+/);
    if (parts.length > 1) {
      const lastToken = parts[parts.length - 1];
      if (/^\s*\d+\s*$/.test(lastToken)) {
        const qty = parseInt(lastToken) || 1;
        const query = parts.slice(0, -1).join(" ");
        return { query, qty };
      }
    }
    return { query: trimmed, qty: 1 };
  }, [quickQuery]);

  const terminalMatches = useMemo(() => {
    const { query } = parsedQuickTerminal;
    if (!query) return [];
    
    const queryWords = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (posAvailableItems || []).filter(item => {
      const allBarcodes = getItemAllBarcodes(item);
      const hasDirectBarcode = allBarcodes.some(b => (b || "").toLowerCase() === query.toLowerCase());
      if (hasDirectBarcode) return true;

      const nameLower = (item.name || "").toLowerCase();
      const hsnLower = (item.hsn || "").toLowerCase();
      const shortCodeLower = (item.shortCode || "").toLowerCase();
      const categoryLower = (item.category || "").toLowerCase();

      return queryWords.every(word =>
        nameLower.includes(word) ||
        shortCodeLower.includes(word) ||
        categoryLower.includes(word) ||
        hsnLower.includes(word) ||
        allBarcodes.some(b => (b || "").toLowerCase().includes(word))
      );
    });
  }, [posAvailableItems, parsedQuickTerminal]);

  // Add Item to cart helper
  const handleAddItemToCart = (item: Item, qty: number = 1, portionLabel?: 'Full' | 'Half') => {
    if (isRestaurantMode && type === "sale" && item.isAvailable === false) {
      playPOSSound('alert');
      setQuickNotification(`"${item.name}" is marked Sold Out on today's menu`);
      setTimeout(() => {
        setQuickNotification("");
      }, 2200);
      return;
    }

    const effectivePortion: 'Full' | 'Half' | undefined =
      portionLabel === 'Half' && item.halfPrice && item.halfPrice > 0
        ? 'Half'
        : (isRestaurantMode && item.halfPrice && item.halfPrice > 0 ? 'Full' : portionLabel);

    const effectivePrice =
      effectivePortion === 'Half' && item.halfPrice && item.halfPrice > 0
        ? item.halfPrice
        : (type === "sale" ? item.salePrice : item.purchasePrice);

    setInvoiceLines(prev => {
      const existingIdx = prev.findIndex(
        line => line.itemId === item.id && (line.portionLabel || 'Full') === (effectivePortion || 'Full')
      );

      if (existingIdx > -1) {
        const copy = [...prev];
        copy[existingIdx] = {
          ...copy[existingIdx],
          quantity: copy[existingIdx].quantity + qty
        };
        return copy;
      } else {
        const newRow: InvoiceLine = {
          itemId: item.id,
          quantity: qty,
          customPrice: effectivePrice,
          discount: 0,
          discountType: 'percent',
          gstRate: getEffectiveItemGstRate(item.gstRate),
          portionLabel: effectivePortion
        };
        // Clean up leading blank row if exists
        const cleaned = prev.filter(p => p.itemId);
        return [...cleaned, newRow];
      }
    });

    playPOSSound('beep');
    const portionTag = effectivePortion === 'Half' ? ' (Half)' : '';
    setQuickNotification(`Added ${qty}x ${item.name}${portionTag}`);
    setTimeout(() => {
      setQuickNotification("");
    }, 1800);
  };

  // Terminal submission action
  const handleAddFromTerminal = (item: Item, qty: number) => {
    handleAddItemToCart(item, qty);
    setQuickQuery("");
    if (quickInputRef.current) {
      quickInputRef.current.focus();
    }
  };

  // Filter items for quick-pick catalog tiles
  const filteredCatalogItems = useMemo(() => {
    return (posAvailableItems || []).filter(item => {
      if (!item) return false;
      // Search filter
      if (catalogSearch.trim()) {
        const q = catalogSearch.toLowerCase();
        const matchesName = (item.name || "").toLowerCase().includes(q);
        const matchesShortCode = (item.shortCode || "").toLowerCase().includes(q);
        const matchesCategory = (item.category || "").toLowerCase().includes(q);
        const matchesHsn = (item.hsn || "").toLowerCase().includes(q);
        const allBarcodes = getItemAllBarcodes(item);
        const matchesBarcode = allBarcodes.some(b => (b || "").toLowerCase().includes(q));
        if (!matchesName && !matchesShortCode && !matchesCategory && !matchesHsn && !matchesBarcode) return false;
      }

      if (isRestaurantMode && type === "sale") {
        const effDiet = item.dietaryType || inferDietaryType(item.name);
        if (catalogCategory === "veg_only") {
          return effDiet === "veg";
        }
        if (catalogCategory === "non_veg") {
          return effDiet === "non_veg";
        }
        if (catalogCategory === "egg") {
          return effDiet === "egg";
        }
        if (catalogCategory === "beverage") {
          return effDiet === "beverage";
        }
        if (catalogCategory === "available") {
          return item.isAvailable !== false;
        }
        if (catalogCategory !== "all") {
          return (item.category || "").toLowerCase() === (catalogCategory || "").toLowerCase();
        }
        return true;
      }

      // Standard retail category filter
      if (catalogCategory === "in_stock") {
        return (item.stockQuantity || 0) > 0;
      }
      if (catalogCategory === "low_stock") {
        return (item.stockQuantity || 0) <= (item.minStockAlert || 0);
      }
      if (catalogCategory !== "all") {
        return (item.unit || "").toLowerCase() === (catalogCategory || "").toLowerCase();
      }

      return true;
    });
  }, [posAvailableItems, catalogSearch, catalogCategory, isRestaurantMode, type]);

  // Unique units for retail filter chips
  const itemUnits = useMemo(() => {
    const set = new Set(posAvailableItems.map(i => i.unit));
    return Array.from(set);
  }, [posAvailableItems]);

  // Unique menu categories for restaurant POS filter chips
  const restaurantMenuCategories = useMemo(() => {
    const set = new Set<string>();
    posAvailableItems.forEach(i => {
      if (i.category && i.category.trim()) set.add(i.category.trim());
    });
    return Array.from(set);
  }, [posAvailableItems]);

  // Get quantity of an item currently in cart (across Full/Half variants)
  const getItemCartQuantity = (itemId: string) => {
    return invoiceLines
      .filter(l => l.itemId === itemId)
      .reduce((sum, l) => sum + (l.quantity || 0), 0);
  };

  // Park / Hold Current Bill
  const handleParkCurrentBill = () => {
    if (computedInvoiceDetails.lines.length === 0) {
      setErrorText("Cannot park an empty cart.");
      return;
    }

    const newParkedBill: ParkedBill = {
      id: "parked_" + Date.now(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      invoiceNumber,
      customerName: activeParty?.name || "Walk-in Customer",
      partyId: selectedPartyId,
      lines: [...invoiceLines],
      extraCharges: [...extraCharges],
      notes,
      paymentType,
      totalAmount: computedInvoiceDetails.grandTotal
    };

    setParkedBills(prev => [newParkedBill, ...prev]);
    playPOSSound('success');

    // Reset current active cart for next customer
    setInvoiceLines([]);
    setExtraCharges([]);
    setNotes("");
    setCashTendered(0);
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    setInvoiceNumber(`INV-2026-${randomSuffix}`);
    setQuickNotification("Bill held successfully! Ready for next customer.");
    setTimeout(() => setQuickNotification(""), 3000);
  };

  // Resume Parked Bill
  const handleResumeParkedBill = (bill: ParkedBill) => {
    setInvoiceLines(bill.lines);
    setSelectedPartyId(bill.partyId);
    const prt = parties.find(p => p.id === bill.partyId);
    if (prt) setPartySearchText(prt.name);
    else if (bill.partyId === "walkin_customer") setPartySearchText("Walk-in Customer (Cash Sale)");
    setInvoiceNumber(bill.invoiceNumber);
    setExtraCharges(bill.extraCharges);
    setNotes(bill.notes);
    setPaymentType(bill.paymentType);
    setParkedBills(prev => prev.filter(b => b.id !== bill.id));
    setIsParkedModalOpen(false);
    playPOSSound('beep');
  };

  // Clear Cart Helper
  const handleClearCart = () => {
    if (invoiceLines.length === 0) return;
    if (window.confirm("Are you sure you want to clear the current cart?")) {
      setInvoiceLines([]);
      setExtraCharges([]);
      setPaidAmt(0);
      setCashTendered(0);
      playPOSSound('beep');
    }
  };

  // Keyboard shortcuts listener
  useEffect(() => {
    const handleInvoicingShortcuts = (e: KeyboardEvent) => {
      // F2 -> Submit / Charge Sale & Print
      if (e.key === "F2") {
        e.preventDefault();
        const submitBtn = document.getElementById("pos-checkout-btn");
        if (submitBtn) submitBtn.click();
      }
      // F3 -> Park / Hold Bill
      if (e.key === "F3") {
        e.preventDefault();
        handleParkCurrentBill();
      }
      // F4 -> Focus party search
      if (e.key === "F4") {
        e.preventDefault();
        if (partyInputRef.current) {
          partyInputRef.current.focus();
          partyInputRef.current.select();
        }
      }
      // F5 -> Cash payment mode
      if (e.key === "F5") {
        e.preventDefault();
        setPaymentType("cash");
        setCustomPaidAmount(false);
      }
      // F6 -> UPI / Bank payment mode
      if (e.key === "F6") {
        e.preventDefault();
        setPaymentType("bank");
        setCustomPaidAmount(false);
      }
      // F7 -> Credit / Khata mode
      if (e.key === "F7") {
        e.preventDefault();
        setPaymentType("unpaid");
        setCustomPaidAmount(false);
      }
      // F8 -> Focus Quick Barcode / Item Scanner
      if (e.key === "F8") {
        e.preventDefault();
        if (quickInputRef.current) {
          quickInputRef.current.focus();
          quickInputRef.current.select();
        }
      }
      // F9 -> Add new empty row
      if (e.key === "F9") {
        e.preventDefault();
        addLineRow();
      }
    };

    window.addEventListener("keydown", handleInvoicingShortcuts);
    return () => window.removeEventListener("keydown", handleInvoicingShortcuts);
  }, [items, type, invoiceLines, extraCharges, invoiceNumber, activeParty, notes, paymentType, computedInvoiceDetails.grandTotal]);

  // Trigger invoice posting
  const handleInvoiceFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText("");

    // For Cash/Bank counter sales, default automatically to Walk-in Customer if not selected
    let effectivePartyId = selectedPartyId;
    if (!effectivePartyId) {
      if (paymentType === "cash" || paymentType === "bank") {
        effectivePartyId = "walkin_customer";
      } else {
        setErrorText("Please select or create a customer account for credit (Udhaari) sales.");
        return;
      }
    }

    const validLines = computedInvoiceDetails.lines;
    if (validLines.length === 0) {
      setErrorText("Please add at least one item to the cart.");
      return;
    }

    // Determine party details
    const defaultWalkinLabel = type === "purchase" ? "Walk-in Supplier (Cash Purchase)" : "Walk-in Customer (Cash Sale)";
    const savedTableDraft = isRestaurantMode ? selectedTableForPOS?.currentOrderDraft : undefined;
    const isSameSavedParty = Boolean(savedTableDraft && savedTableDraft.selectedPartyId === selectedPartyId && savedTableDraft.partySearchText === partySearchText);
    let resolvedPartyName = activeParty?.name || (isSameSavedParty ? savedTableDraft?.partyName : undefined) || partySearchText.trim() || defaultWalkinLabel;
    let resolvedPartyGstin = activeParty?.gstin || (isSameSavedParty ? savedTableDraft?.partyGstin : undefined) || "";
    let resolvedPartyId = effectivePartyId;

    if (effectivePartyId === "walkin_customer") {
      const existingCash = (relevantParties || []).find(p => (p.name || "").toLowerCase().includes("cash") || (p.name || "").toLowerCase().includes("walk-in") || (p.name || "").toLowerCase().includes("counter"));
      const typedRestaurantCustomer = isRestaurantMode && partySearchText.trim() && !/^(walk[\s-]?in|cash sale|counter sale)/i.test(partySearchText.trim());
      if (typedRestaurantCustomer) {
        resolvedPartyId = "walkin_customer";
        resolvedPartyName = partySearchText.trim();
        resolvedPartyGstin = isSameSavedParty ? (savedTableDraft?.partyGstin || "") : "";
      } else if (existingCash) {
        resolvedPartyId = existingCash.id;
        resolvedPartyName = existingCash.name;
        resolvedPartyGstin = existingCash.gstin || "";
      } else {
        resolvedPartyId = "walkin_customer";
        resolvedPartyName = partySearchText.trim() ? partySearchText.trim() : defaultWalkinLabel;
        resolvedPartyGstin = "";
      }
    }

    // For cash payment: paid amount is capped at grandTotal even if customer handed excess cash
    const finalPaidAmount = paymentType === "unpaid" ? 0 : Math.min(paidAmt, computedInvoiceDetails.grandTotal);
    const finalRemainingAmount = computedInvoiceDetails.grandTotal - finalPaidAmount;

    const processedInvoice: Invoice = {
      id: invoiceToEdit && invoiceToEdit.id ? invoiceToEdit.id : "",
      invoiceNumber,
      date: invoiceDate,
      partyId: resolvedPartyId,
      partyName: resolvedPartyName,
      partyGstin: resolvedPartyGstin,
      type: txSubtype,
      isNonGst: billingMode === "non_gst" || business?.defaultBillingMode === "non_gst" || business?.defaultGstSlab === 0,
      billingMode: billingMode,
      items: validLines,
      subtotal: computedInvoiceDetails.subtotal,
      taxAmount: billingMode === "non_gst" ? 0 : computedInvoiceDetails.taxAmount,
      cgstTotal: billingMode === "non_gst" ? 0 : computedInvoiceDetails.cgstTotal,
      sgstTotal: billingMode === "non_gst" ? 0 : computedInvoiceDetails.sgstTotal,
      igstTotal: billingMode === "non_gst" ? 0 : computedInvoiceDetails.igstTotal,
      extraCharges: extraCharges.filter(c => c.title.trim() && c.amount > 0),
      totalAmount: computedInvoiceDetails.grandTotal,
      schemeDiscount: computedInvoiceDetails.schemeDiscount,
      schemeTypeApplied: computedInvoiceDetails.schemeTypeApplied,
      cashbackEarned: computedInvoiceDetails.cashbackEarned,
      pointsEarned: computedInvoiceDetails.pointsEarned,
      paymentType,
      paidAmount: finalPaidAmount,
      remainingAmount: finalRemainingAmount > 0.01 ? finalRemainingAmount : 0,
      notes,
      originalInvoiceNumber: originalInvoiceNumber.trim() || undefined,
      sourceChallanId,
      sourceChallanNumber,
      sourceQuotationId,
      sourceQuotationNumber,
      tableId: selectedTableId || undefined,
      tableNumber: (tables.find(t => t.id === selectedTableId)?.tableNumber) || undefined,
      orderType: (business?.businessType === "restaurant" || selectedTableId) ? orderType : undefined,
      waiterName: (tables.find(t => t.id === selectedTableId)?.runningWaiterName) || sessionName || undefined,
      waiterUsername: (tables.find(t => t.id === selectedTableId)?.runningWaiterUsername) || sessionUsername || undefined
    };

    try {
      await onSaveInvoice(processedInvoice);
      playPOSSound('success');

      // If dining table was attached, mark table as Needs Cleaning and clear running order after settlement
      if (selectedTableId && onSaveTable) {
        const tbl = tables.find(t => t.id === selectedTableId);
        if (tbl) {
          await onSaveTable({
            ...tbl,
            status: "cleaning",
            currentOrderId: undefined,
            currentOrderInvoiceNumber: undefined,
            currentOrderDraft: undefined,
            currentOrderTotal: 0,
            runningItemsSummary: "Bill Settled - Ready for Cleaning",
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
        }
        setSelectedTableId("");
        if (onSelectTableForPOS) onSelectTableForPOS(null);
                         else if (onClearTableForPOS) onClearTableForPOS();
      }

      // If we were editing, return to previous view
      if (invoiceToEdit) {
        onNavigateTab("dashboard");
      } else {
        if (type === "purchase") {
          setSelectedPartyId("");
          setPartySearchText("");
          setInvoiceNumber("");
          setNotes("");
          setPaymentType("unpaid");
          setPaidAmt(0);
          setCashTendered(0);
          setCustomPaidAmount(false);
          setExtraCharges([]);
          setInvoiceLines([]);
          setQuickNotification("Purchase bill recorded successfully!");
          setTimeout(() => setQuickNotification(""), 3000);
        } else {
          // In POS mode, stay on sales and prepare for the next customer in queue!
          setInvoiceLines([]);
          setExtraCharges([]);
          setNotes("");
          setCustomPaidAmount(false);
          setSelectedTableId("");
          if (onClearTableForPOS) onClearTableForPOS();
          setSourceChallanId(undefined);
          setSourceChallanNumber(undefined);
          setSourceQuotationId(undefined);
          setSourceQuotationNumber(undefined);
          const randomSuffix = Math.floor(100 + Math.random() * 900);
          const prefix = txSubtype === "sale" ? "INV" : txSubtype === "sale_return" ? "CN" : txSubtype === "purchase" ? "PUR" : "DN";
          setInvoiceNumber(`${prefix}-2026-${randomSuffix}`);
          setQuickNotification("Sale completed successfully! Invoice ready for printing.");
          setTimeout(() => setQuickNotification(""), 3000);
        }
      }
    } catch (err: any) {
      setErrorText(err.message || "Failed to submit billing invoice transaction.");
    }
  };

  const buildRunningTablePayload = (tbl: RestaurantTable): RestaurantTable => {
    const runningInvoiceNumber = String(
      tbl.currentOrderInvoiceNumber ||
      tbl.currentOrderDraft?.invoiceNumber ||
      invoiceNumber ||
      `INV-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`
    ).trim();
    if (invoiceNumber !== runningInvoiceNumber) setInvoiceNumber(runningInvoiceNumber);

    const serializedRunningItems: TableRunningOrderItem[] = invoiceLines
      .filter(l => (l.itemId || l.itemName) && (l.quantity || 0) > 0)
      .map(l => {
        const it = items.find(i => i.id === l.itemId || (l.itemName && i.name.toLowerCase() === l.itemName.toLowerCase()));
        return {
          itemId: it?.id || l.itemId,
          itemName: l.itemName || it?.name || "Item",
          hsn: l.hsn || it?.hsn,
          unit: l.unit || it?.unit,
          quantity: Number(l.quantity) || 1,
          customPrice: l.customPrice !== undefined && !isNaN(l.customPrice) ? l.customPrice : (it?.salePrice || 0),
          discount: Number(l.discount) || 0,
          discountType: l.discountType || 'percent',
          gstRate: Number(l.gstRate ?? it?.gstRate ?? 0),
          portionLabel: l.portionLabel
        };
      });

    const summary = buildRunningItemsSummary(serializedRunningItems, items);

    return {
      ...tbl,
      status: "occupied",
      currentOrderId: tbl.currentOrderId || `kot_${tbl.id}_${Date.now()}`,
      currentOrderInvoiceNumber: runningInvoiceNumber,
      currentOrderDraft: {
        invoiceNumber: runningInvoiceNumber,
        invoiceDate,
        selectedPartyId,
        partySearchText,
        partyName: selectedPartyId === "walkin_customer" ? (partySearchText.trim() || activeParty?.name || "") : (activeParty?.name || partySearchText || ""),
        partyGstin: activeParty?.gstin || "",
        notes,
        paymentType,
        paidAmount: paidAmt,
        cashTendered,
        customPaidAmount,
        billingMode,
        transactionType: txSubtype,
        originalInvoiceNumber,
        sourceChallanId,
        sourceChallanNumber,
        sourceQuotationId,
        sourceQuotationNumber,
        orderType
      },
      currentOrderTotal: computedInvoiceDetails.grandTotal,
      runningItemsSummary: summary,
      runningItems: serializedRunningItems,
      runningExtraCharges: extraCharges.map(ec => ({ title: String(ec.title || ""), amount: Number(ec.amount) || 0 })),
      runningNotes: notes || "",
      runningBillingMode: billingMode,
      runningPartyId: selectedPartyId || "walkin_customer",
      runningPartyName: partySearchText || `Table ${tbl.tableNumber} (Dine-In)`,
      runningOrderUpdatedAt: new Date().toISOString(),
      runningWaiterName: sessionName || tbl.runningWaiterName,
      runningWaiterUsername: sessionUsername || tbl.runningWaiterUsername,
      sentKotItems: tbl.sentKotItems || [],
      kotHistory: tbl.kotHistory || []
    };
  };

  const handleOpenKOTModal = async () => {
    if (!isRestaurantMode) return;
    if (invoiceLines.length === 0) {
      setErrorText("Please add at least 1 food item to generate a Kitchen Order Ticket (KOT).");
      return;
    }
    setErrorText("");
    if (orderType === 'dine_in' && selectedTableId && onSaveTable) {
      const tbl = tables.find(t => t.id === selectedTableId);
      if (tbl) {
        try {
          await onSaveTable(buildRunningTablePayload(tbl));
        } catch (err: any) {
          setErrorText(err?.message || "The running table order could not be saved. Please retry before generating the KOT.");
          return;
        }
      }
    }
    setIsKotModalOpen(true);
  };

  const handleSaveRunningTableKOT = async () => {
    if (!isRestaurantMode) return;
    if (!selectedTableId) {
      setErrorText("Please select a dining table to attach this running kitchen order.");
      return;
    }
    if (invoiceLines.length === 0) {
      setErrorText("Please add items to save order to table.");
      return;
    }
    const tbl = tables.find(t => t.id === selectedTableId);
    if (!tbl || !onSaveTable) return;
    try {
      await onSaveTable(buildRunningTablePayload(tbl));
      playPOSSound('success');
      setQuickNotification(`Table ${tbl.tableNumber} is now marked Occupied with ₹${computedInvoiceDetails.grandTotal.toFixed(2)} running kitchen order!`);
      setTimeout(() => setQuickNotification(""), 3500);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to save the running table order. Please retry.");
    }
  };

  // Safe check if catalog registry is blank (parties can default to Walk-in Cash)
  if (items.length === 0) {
    return (
      <div id="invoice-setup-warning" className="bg-white rounded-xl border border-dashed border-slate-200 p-8 text-center max-w-lg mx-auto shadow-sm my-12">
        <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-4" />
        <h3 className="font-bold text-slate-800 text-lg">Prerequisites Missing</h3>
        <p className="text-xs text-slate-500 mt-2 leading-relaxed">
          Before creating GST compliant {type === "sale" ? "Sales Invoices" : "Purchases Bills"}, you must first register items in your inventory catalog.
        </p>
        <div className="mt-6 flex justify-center space-x-3">
          <button
            id="warn-nav-items-btn"
            onClick={() => onNavigateTab("items")}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-1.5 px-3 rounded-lg text-xs transition"
          >
            Add first Item
          </button>
        </div>
      </div>
    );
  }

  return (
    <div id="pos-terminal-root" className="space-y-4 font-sans text-slate-900 select-none">

      {/* POS Top Bar Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        
        {/* Left: Terminal Badge & Bill Status */}
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2 bg-emerald-50 text-emerald-800 border border-emerald-200/80 px-3 py-1.5 rounded-xl">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="text-xs font-bold tracking-tight uppercase">
              {type === "sale" ? "POS Terminal" : "Purchase Register"}
            </span>
          </div>

          {/* Mode Pill Toggle (Standard vs Return) */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs font-semibold">
            <button
              type="button"
              onClick={() => handleToggleSubtype(type)}
              className={`px-3 py-1 rounded-lg transition cursor-pointer select-none ${
                txSubtype === type
                  ? "bg-white text-slate-900 shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {type === "sale" ? "Sales Bill" : "Purchase Bill"}
            </button>
            <button
              type="button"
              onClick={() => handleToggleSubtype(type === "sale" ? "sale_return" : "purchase_return")}
              className={`px-2.5 py-1 rounded-lg transition flex items-center space-x-1 cursor-pointer select-none ${
                txSubtype.includes("return")
                  ? "bg-indigo-600 text-white shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <RotateCcw className="w-3 h-3" />
              <span>{type === "sale" ? "Credit Note" : "Debit Note"}</span>
            </button>
          </div>

          {/* Billing Mode (GST vs Non-GST 0% Tax) Toggle */}
          {type === "sale" && (
            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleToggleBillingMode('gst')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer select-none ${
                  billingMode === 'gst'
                    ? "bg-emerald-600 text-white shadow-xs font-bold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                title="GST Tax Invoice (CGST/SGST taxes applied)"
              >
                <span>GST Tax Bill</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleBillingMode('non_gst')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer select-none ${
                  billingMode === 'non_gst'
                    ? "bg-amber-600 text-white shadow-xs font-bold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
                title="Non-GST (Regular Receipt / 0% Tax - all line items billed at zero tax)"
              >
                <span>Non-GST (0% Tax)</span>
              </button>
            </div>
          )}

          {invoiceToEdit && (
            <span className="bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-1 rounded-lg text-xs font-bold uppercase">
              Editing #{invoiceToEdit.invoiceNumber}
            </span>
          )}
        </div>

        {/* Right: Scan Bill (Purchase Mode - ONLY if Gemini AI credits are available), Parked Bills & Shortcuts Bar */}
        <div className="flex items-center space-x-2">
          {isScanAvailable && (
            <button
              type="button"
              onClick={() => setIsScanModalOpen(true)}
              className="flex items-center space-x-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-xs px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border border-emerald-500/40"
              title={type === "purchase" ? "Smart Scan supplier purchase invoice" : "Smart Scan bill or receipt"}
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>Smart Scan</span>
            </button>
          )}

          {parkedBills.length > 0 && (
            <button
              type="button"
              onClick={() => setIsParkedModalOpen(true)}
              className="flex items-center space-x-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              <PauseCircle className="w-4 h-4 text-amber-600" />
              <span>Held Bills ({parkedBills.length})</span>
            </button>
          )}

          {/* Quick Keyboard shortcuts modal button */}
          <div className="hidden lg:flex items-center space-x-2 text-[11px] font-mono text-slate-500 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
            <Keyboard className="w-3.5 h-3.5 text-slate-400" />
            <span><kbd className="font-bold text-slate-700">F2</kbd> Pay</span>
            <span>•</span>
            <span><kbd className="font-bold text-slate-700">F3</kbd> Hold</span>
            <span>•</span>
            <span><kbd className="font-bold text-slate-700">F4</kbd> Party</span>
            <span>•</span>
            <span><kbd className="font-bold text-slate-700">F8</kbd> Scan</span>
          </div>

          {onCancelEdit && invoiceToEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>
      </div>

      {/* Scan Success Notification Banner */}
      {scanNotification && (
        <div className="p-3 bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-xl text-xs flex items-center justify-between shadow-2xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">{scanNotification}</span>
          </div>
          <button
            type="button"
            onClick={() => setScanNotification("")}
            className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Conversion Banners */}
      {sourceChallanNumber && (
        <div className="p-3 bg-blue-50 text-blue-900 border border-blue-200 rounded-xl text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Converting Delivery Challan: <strong className="font-mono">{sourceChallanNumber}</strong>. Stock was already deducted during dispatch.</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSourceChallanId(undefined);
              setSourceChallanNumber(undefined);
            }}
            className="text-[11px] text-blue-700 hover:underline font-bold"
          >
            Detach
          </button>
        </div>
      )}

      {sourceQuotationNumber && (
        <div className="p-3 bg-indigo-50 text-indigo-900 border border-indigo-200 rounded-xl text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>Converting Quotation: <strong className="font-mono">{sourceQuotationNumber}</strong>.</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSourceQuotationId(undefined);
              setSourceQuotationNumber(undefined);
            }}
            className="text-[11px] text-indigo-700 hover:underline font-bold"
          >
            Detach
          </button>
        </div>
      )}

      {errorText && (
        <div className="p-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
          <span>{errorText}</span>
        </div>
      )}

      {/* Main 2-Column POS Workstation */}
      <form onSubmit={handleInvoiceFormSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        
        {/* =========================================================================
            LEFT COLUMN (lg:col-span-8): POS Search, Quick Catalog & Cart Table
            ========================================================================= */}
        <div className="lg:col-span-8 space-y-4">
          
          {/* Restaurant Dining & Table Selector Bar */}
          {(business?.businessType === 'restaurant' || !!selectedTableId) && (
            <div className="bg-amber-50/80 border border-amber-200/90 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs shadow-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 font-bold text-amber-950">
                  <UtensilsCrossed className="w-4 h-4 text-amber-700" />
                  <span>Restaurant Dining Service:</span>
                </div>
                <div className="flex items-center bg-white border border-amber-300 rounded-xl p-0.5 font-bold text-[11px] shadow-2xs">
                  <button
                    id="pos-order-type-dine_in"
                    type="button"
                    onClick={() => handleOrderTypeChange('dine_in')}
                    className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                      orderType === 'dine_in'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-amber-900 hover:bg-amber-50'
                    }`}
                  >
                    🍽️ Dine-In
                  </button>
                  <button
                    id="pos-order-type-takeaway"
                    type="button"
                    onClick={() => handleOrderTypeChange('takeaway')}
                    className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                      orderType === 'takeaway'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-amber-900 hover:bg-amber-50'
                    }`}
                  >
                    🥡 Parcel / Takeaway
                  </button>
                  <button
                    id="pos-order-type-delivery"
                    type="button"
                    onClick={() => handleOrderTypeChange('delivery')}
                    className={`px-3 py-1 rounded-lg transition cursor-pointer ${
                      orderType === 'delivery'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-amber-900 hover:bg-amber-50'
                    }`}
                  >
                    🛵 Home Delivery
                  </button>
                </div>
              </div>

              {orderType === 'dine_in' && (
                <div className="flex items-center gap-2">
                  <label className="font-bold text-amber-950">Table:</label>
                  <select
                    id="pos-table-select"
                    value={selectedTableId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        setSelectedTableId("");
                        if (onClearTableForPOS) onClearTableForPOS();
                        return;
                      }
                      const found = tables.find(t => t.id === val);
                      if (found) {
                        const hasRunningOrder =
                          found.status === "occupied" ||
                          (Array.isArray(found.runningItems) && found.runningItems.length > 0) ||
                          Boolean(found.runningItemsSummary);
                        const isSwitchingTables = Boolean(selectedTableId && selectedTableId !== found.id);
                        if (hasRunningOrder || isSwitchingTables) {
                          const currentLines = invoiceLines.filter(line => Number(line.quantity) > 0);
                          const currentTable = tables.find(t => t.id === selectedTableId);
                          const currentHasSavedOrder = Boolean(currentTable && (currentTable.status === "occupied" || Number(currentTable.currentOrderTotal || 0) > 0 || (currentTable.runningItems?.length || currentTable.currentOrderItems?.length)));
                          if (isSwitchingTables && currentLines.length > 0 && !currentHasSavedOrder) {
                            setErrorText("Save the current cart before switching tables to avoid losing the order.");
                            return;
                          }
                          lastLoadedTablePosRef.current = found.id + "::" + tablePOSOpenKey;
                          loadTableOrderIntoPOS(found);
                          if (onSelectTableForPOS) onSelectTableForPOS(found);
                        } else {
                          setSelectedTableId(val);
                          lastLoadedTablePosRef.current = found.id + "::" + tablePOSOpenKey;
                          if (onSelectTableForPOS) onSelectTableForPOS(found);
                          setOrderType('dine_in');
                          setPartySearchText(`Table ${found.tableNumber} (Dine-In)`);
                          setSelectedPartyId("walkin_customer");
                        }
                      }
                    }}
                    className="bg-white border border-amber-300 rounded-xl px-3 py-1.5 font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-amber-500/20"
                  >
                    <option value="">-- Choose Table --</option>
                    {tables.map(t => (
                      <option key={t.id} value={t.id}>
                        {t.tableNumber} ({t.section || 'Main Dining'} - {t.capacity} Seats) {t.status === 'occupied' ? '🔴 Occupied' : t.status === 'cleaning' ? '🧹 Needs Cleaning' : t.status === 'reserved' ? '🟡 Reserved' : '🟢 Free'}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => onNavigateTab("tables")}
                    className="px-2.5 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl font-bold text-[11px] transition shadow-2xs cursor-pointer"
                    title="View visual table map"
                  >
                    View Tables
                  </button>
                </div>
              )}
              {orderType === 'dine_in' && tables.some(t => t.status === "occupied" || ((Array.isArray(t.runningItems) ? t.runningItems : t.currentOrderItems || []).some(line => Number(line.quantity ?? (line as any)?.qty) > 0)) || Number(t.currentOrderTotal || 0) > 0) && (
                <div id="pos-running-tables-bar" className="w-full flex flex-wrap items-center gap-1.5 pt-2 border-t border-amber-200/70">
                  <span className="text-[11px] font-bold text-amber-900 mr-1">Running Tables:</span>
                  {tables.filter(t => t.status === "occupied" || ((Array.isArray(t.runningItems) ? t.runningItems : t.currentOrderItems || []).some(line => Number(line.quantity ?? (line as any)?.qty) > 0)) || Number(t.currentOrderTotal || 0) > 0).map(rt => {
                    const isCurrent = selectedTableId === rt.id;
                    return (
                      <button key={rt.id} type="button" data-running-table-id={rt.id} onClick={() => {
                        const currentLines = invoiceLines.filter(line => Number(line.quantity) > 0);
                        const currentTable = tables.find(t => t.id === selectedTableId);
                        const currentHasSavedOrder = Boolean(currentTable && (currentTable.status === "occupied" || Number(currentTable.currentOrderTotal || 0) > 0 || (currentTable.runningItems?.length || currentTable.currentOrderItems?.length)));
                        if (selectedTableId && selectedTableId !== rt.id && currentLines.length > 0 && !currentHasSavedOrder) { setErrorText("Save the current cart before switching tables to avoid losing the order."); return; }
                        lastLoadedTablePosRef.current = rt.id + "::" + tablePOSOpenKey;
                        loadTableOrderIntoPOS(rt);
                        if (onSelectTableForPOS) onSelectTableForPOS(rt);
                      }} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer flex items-center gap-1.5 ${isCurrent ? "bg-amber-800 text-white border-amber-900 shadow-xs" : "bg-white hover:bg-amber-100 text-amber-950 border-amber-300"}`}>
                        <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
                        <span>{rt.tableNumber}</span>
                        <span>· ₹{(Number(rt.currentOrderTotal) || 0).toFixed(0)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Customer & Invoice Meta Control Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="flex items-center space-x-2">
                <User className="w-4 h-4 text-slate-500" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {txSubtype.includes("sale") ? "Customer Information" : "Supplier Information"}
                </span>
              </div>

              <div className="flex items-center space-x-2">
                {type === "sale" && (
                  <button
                    type="button"
                    onClick={handleSelectWalkInCustomer}
                    className={`text-xs font-bold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                      selectedPartyId === "walkin_customer" || (activeParty?.name || "").toLowerCase().includes("walk-in") || (activeParty?.name || "").toLowerCase().includes("cash")
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    ⚡ Walk-in Customer (Cash)
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              
              {/* Customer Autocomplete Dropdown Search */}
              <div className="sm:col-span-6 relative">
                <div className="relative">
                  <input
                    id="pos-party-search-input"
                    ref={partyInputRef}
                    type="text"
                    placeholder={txSubtype.includes("sale") ? "Search customer (F4)..." : "Search or Select Supplier (F4)..."}
                    value={partySearchText}
                    onChange={(e) => {
                      setPartySearchText(e.target.value);
                      setIsPartySearchOpen(true);
                      setPartyHighlightedIndex(0);
                      const matched = relevantParties.find(p => p.name === e.target.value);
                      if (matched) setSelectedPartyId(matched.id);
                    }}
                    onFocus={() => setIsPartySearchOpen(true)}
                    onBlur={() => {
                      setTimeout(() => setIsPartySearchOpen(false), 220);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setPartyHighlightedIndex(prev => (prev + 1) % Math.max(1, matchedParties.length));
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setPartyHighlightedIndex(prev => (prev - 1 + matchedParties.length) % Math.max(1, matchedParties.length));
                      } else if (e.key === "Enter") {
                        if (isPartySearchOpen && matchedParties[partyHighlightedIndex]) {
                          e.preventDefault();
                          const p = matchedParties[partyHighlightedIndex];
                          setSelectedPartyId(p.id);
                          setPartySearchText(p.name);
                          setIsPartySearchOpen(false);
                        }
                      } else if (e.key === "Escape") {
                        setIsPartySearchOpen(false);
                      }
                    }}
                    className="w-full pl-8 pr-3 py-2 border border-slate-200 focus:border-emerald-500 rounded-xl text-xs outline-none font-semibold bg-slate-50 focus:bg-white"
                  />
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                </div>

                {/* Floating party search list */}
                {isPartySearchOpen && matchedParties.length > 0 && (
                  <div className="absolute z-50 left-0 right-0 bg-white border border-slate-200 rounded-xl mt-1 shadow-xl max-h-52 overflow-y-auto text-xs">
                    {matchedParties.map((p, pIdx) => (
                      <div
                        key={p.id}
                        onMouseDown={() => {
                          setSelectedPartyId(p.id);
                          setPartySearchText(p.name);
                          setIsPartySearchOpen(false);
                        }}
                        className={`p-2.5 cursor-pointer flex justify-between items-center transition border-b border-slate-50 ${
                          pIdx === partyHighlightedIndex ? "bg-emerald-50 text-emerald-950 font-bold" : "hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <div>
                          <p className="font-semibold text-slate-800">{p.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            {p.phone || "No phone"} • GSTIN: {p.gstin || "Unregistered"}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                            p.currentBalance > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
                          }`}>
                            Balance: ₹{p.currentBalance.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Invoice Number */}
              <div className="sm:col-span-3">
                <div className="relative flex items-center">
                  <input
                    id="pos-invoice-number-input"
                    type="text"
                    required
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-200 focus:border-emerald-500 rounded-xl text-xs font-mono font-bold text-slate-800 outline-none"
                    placeholder={type === "purchase" ? "Supplier Bill # (e.g. 1042)" : "Invoice #"}
                  />
                  {type === "purchase" && !invoiceNumber && (
                    <button
                      type="button"
                      onClick={() => {
                        const randomSuffix = Math.floor(100 + Math.random() * 900);
                        setInvoiceNumber(`PUR-2026-${randomSuffix}`);
                      }}
                      className="absolute right-1 text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded font-mono font-bold cursor-pointer"
                      title="Auto-generate Purchase Bill Number"
                    >
                      Auto
                    </button>
                  )}
                </div>
              </div>

              {/* Invoice Date */}
              <div className="sm:col-span-3">
                <div className="relative">
                  <input
                    id="pos-invoice-date-input"
                    type="date"
                    required
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="w-full pl-2.5 pr-7 py-2 border border-slate-200 focus:border-emerald-500 rounded-xl text-xs font-mono outline-none"
                  />
                  <CalendarDays className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                </div>
              </div>

            </div>

            {/* Active Customer Status Strip */}
            {activeParty && selectedPartyId && (
              <div className="flex flex-wrap items-center justify-between text-[11px] bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-xl text-slate-600 gap-2">
                <div className="flex items-center space-x-2">
                  <span className="font-bold text-slate-800">{activeParty.name}</span>
                  {activeParty.gstin && (
                    <span className="font-mono text-slate-500">GSTIN: {activeParty.gstin}</span>
                  )}
                </div>
                <div className="flex items-center space-x-3 font-mono">
                  <span>
                    Tax: {activeParty.state === business.state ? (
                      <strong className="text-emerald-700">Local (CGST + SGST)</strong>
                    ) : (
                      <strong className="text-indigo-600">Interstate (IGST)</strong>
                    )}
                  </span>
                  {activeParty.id !== "walkin_customer" && (
                    <span>
                      Khata: <strong className={activeParty.currentBalance > 0 ? "text-amber-700" : "text-slate-700"}>
                        {formatINR(activeParty.currentBalance)}
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Barcode Scanner / Fast Item Terminal [F8] */}
          <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-sm relative">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center space-x-2">
                <Barcode className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-200 font-sans">
                  Quick Barcode Scanner & Search
                </span>
                <span className="bg-slate-800 text-emerald-400 text-[10px] font-mono px-2 py-0.5 rounded-md border border-slate-700">
                  F8
                </span>
              </div>
              <span className="text-[11px] text-slate-400 font-mono hidden sm:inline">
                Type item name, scan barcode, or e.g. "ItemName 5" to add quantity
              </span>
            </div>

            <div className="relative">
              <input
                id="pos-barcode-scanner-input"
                ref={quickInputRef}
                type="text"
                placeholder="Scan barcode or type item name then press Enter [F8]..."
                value={quickQuery}
                onFocus={() => setIsQuickTerminalFocused(true)}
                onBlur={() => {
                  setTimeout(() => setIsQuickTerminalFocused(false), 220);
                }}
                onChange={(e) => {
                  setQuickQuery(e.target.value);
                  setQuickHighlightedIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setQuickHighlightedIndex(prev => (prev + 1) % Math.max(1, terminalMatches.length));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setQuickHighlightedIndex(prev => (prev - 1 + terminalMatches.length) % Math.max(1, terminalMatches.length));
                  } else if (e.key === "Enter") {
                    if (terminalMatches.length > 0) {
                      e.preventDefault();
                      handleAddFromTerminal(terminalMatches[quickHighlightedIndex], parsedQuickTerminal.qty);
                    } else if (quickQuery.trim()) {
                      const trimmed = quickQuery.trim();
                      const match = matchItemByBarcode(trimmed, posAvailableItems);
                      if (match) {
                        e.preventDefault();
                        handleAddFromTerminal(match, parsedQuickTerminal.qty || 1);
                      }
                    }
                  } else if (e.key === "Escape") {
                    setQuickQuery("");
                  }
                }}
                className="w-full bg-slate-800 text-white pl-10 pr-4 py-2.5 border border-slate-700 focus:border-emerald-500 rounded-xl text-xs font-mono font-bold outline-none placeholder-slate-400"
              />
              <Search className="w-4 h-4 text-emerald-400 absolute left-3.5 top-3 pointer-events-none" />
            </div>

            {/* Scanner Live Dropdown */}
            {isQuickTerminalFocused && quickQuery.trim() && (
              <div className="absolute left-4 right-4 z-50 bg-white text-slate-800 border border-slate-200 rounded-xl mt-1.5 shadow-2xl max-h-64 overflow-y-auto font-mono text-xs">
                {terminalMatches.length === 0 ? (
                  <div className="p-3 text-slate-400 text-center italic font-sans">
                    No items found for "{parsedQuickTerminal.query}". Press Esc to clear.
                  </div>
                ) : (
                  <div>
                    <div className="bg-slate-50 px-3 py-1.5 text-[10px] text-slate-500 font-sans border-b border-slate-100 flex justify-between items-center">
                      <span>MATCHED ITEMS ({terminalMatches.length})</span>
                      <span>Adding Qty: <strong className="text-emerald-700 text-xs font-mono">{parsedQuickTerminal.qty}</strong></span>
                    </div>
                    {terminalMatches.map((item, mIdx) => (
                      <div
                        key={item.id}
                        onMouseDown={() => handleAddFromTerminal(item, parsedQuickTerminal.qty)}
                        className={`p-2.5 cursor-pointer flex justify-between items-center border-b border-slate-50 transition ${
                          mIdx === quickHighlightedIndex ? "bg-emerald-50 text-emerald-950 font-bold border-l-4 border-emerald-600" : "hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <div className="font-sans flex items-center gap-2">
                          {isRestaurantMode && <DietaryMark type={item.dietaryType || inferDietaryType(item.name)} />}
                          <div>
                            <p className="font-semibold text-slate-900">
                              {item.name}
                              {isRestaurantMode && item.shortCode ? (
                                <span className="ml-1.5 text-[10px] font-mono text-slate-400">[{item.shortCode}]</span>
                              ) : null}
                            </p>
                            <p className="text-[10px] text-slate-400 font-mono">
                              {isRestaurantMode
                                ? `${item.category || "Menu"}${item.kitchenStation ? ` · ${item.kitchenStation}` : ""}`
                                : `HSN: ${item.hsn} • Barcode: ${getItemAllBarcodes(item).join(", ") || "-"}`}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono">
                          <span className="text-xs font-bold text-slate-900 block">{formatINR(type === "purchase" ? item.purchasePrice : item.salePrice)}</span>
                          {isRestaurantMode && type === "sale" && item.trackStock !== true ? (
                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                              item.isAvailable === false ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"
                            }`}>
                              {item.isAvailable === false ? "Sold Out" : item.unit || "PLATE"}
                            </span>
                          ) : (
                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                              item.stockQuantity <= item.minStockAlert ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"
                            }`}>
                              Stock: {item.stockQuantity} {item.unit}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Instant notification pill */}
            {quickNotification && (
              <div className="mt-2 text-xs font-semibold text-emerald-300 bg-emerald-950/80 border border-emerald-700/60 px-3 py-1.5 rounded-lg flex items-center space-x-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>{quickNotification}</span>
              </div>
            )}
          </div>

          {/* Quick-Pick Touch Item Catalog Grid */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <Grid className="w-4 h-4 text-slate-600" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 font-sans">
                  {isRestaurantMode && type === "sale" ? "Quick-Pick Menu Board" : "Quick-Pick Catalog Tiles"}
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  ({filteredCatalogItems.length} {isRestaurantMode && type === "sale" ? "dishes" : "items"})
                </span>
              </div>

              <div className="flex items-center space-x-2">
                {/* Search in catalog */}
                <div className="relative">
                  <input
                    type="text"
                    placeholder={isRestaurantMode ? "Filter menu or code..." : "Filter catalog..."}
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    className="w-36 sm:w-48 pl-7 pr-2 py-1 text-xs border border-slate-200 rounded-lg outline-none bg-white focus:border-emerald-500"
                  />
                  <Search className="w-3 h-3 text-slate-400 absolute left-2 top-2 pointer-events-none" />
                </div>

                {/* Show/Hide Catalog Toggle */}
                <button
                  type="button"
                  onClick={() => setShowCatalog(!showCatalog)}
                  className="text-xs text-slate-600 hover:text-slate-900 font-semibold p-1 px-2 rounded-lg bg-white border border-slate-200 cursor-pointer"
                >
                  {showCatalog ? "Hide Tiles" : "Show Tiles"}
                </button>
              </div>
            </div>

            {/* Category Chips Bar */}
            {showCatalog && (
              <>
                {isRestaurantMode && type === "sale" ? (
                  <div className="px-3.5 py-2 border-b border-slate-100 flex flex-wrap items-center gap-1.5 text-xs">
                    <button
                      id="pos-cat-all-btn"
                      type="button"
                      onClick={() => setCatalogCategory("all")}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        catalogCategory === "all" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      All Menu
                    </button>
                    <button
                      id="pos-cat-veg-btn"
                      type="button"
                      onClick={() => setCatalogCategory("veg_only")}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer inline-flex items-center gap-1 ${
                        catalogCategory === "veg_only" ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      Veg Only
                    </button>
                    <button
                      id="pos-cat-nonveg-btn"
                      type="button"
                      onClick={() => setCatalogCategory("non_veg")}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        catalogCategory === "non_veg" ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      Non-Veg
                    </button>
                    <button
                      id="pos-cat-egg-btn"
                      type="button"
                      onClick={() => setCatalogCategory("egg")}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        catalogCategory === "egg" ? "bg-amber-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      Egg
                    </button>
                    <button
                      id="pos-cat-beverage-btn"
                      type="button"
                      onClick={() => setCatalogCategory("beverage")}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        catalogCategory === "beverage" ? "bg-sky-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      Drinks
                    </button>
                    {restaurantMenuCategories.map(cat => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCatalogCategory(cat)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          catalogCategory === cat ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="px-3.5 py-2 border-b border-slate-100 flex flex-wrap items-center gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setCatalogCategory("all")}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        catalogCategory === "all" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      All Items
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatalogCategory("in_stock")}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        catalogCategory === "in_stock" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      In Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatalogCategory("low_stock")}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        catalogCategory === "low_stock" ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      Low Stock
                    </button>
                    {itemUnits.map(unit => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => setCatalogCategory(unit)}
                        className={`px-2 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          catalogCategory === unit ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {unit}
                      </button>
                    ))}
                  </div>
                )}

                {/* Touch Item Tiles Grid */}
                <div className="p-3.5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-60 overflow-y-auto">
                  {filteredCatalogItems.map(item => {
                    const inCartCount = getItemCartQuantity(item.id);
                    const isLowStock = item.stockQuantity <= item.minStockAlert;
                    const isSoldOutMenu = isRestaurantMode && type === "sale" && item.isAvailable === false;
                    const hasHalfPrice = isRestaurantMode && type === "sale" && Boolean(item.halfPrice && item.halfPrice > 0);
                    return (
                      <div
                        key={item.id}
                        onClick={() => !isSoldOutMenu && handleAddItemToCart(item, 1, hasHalfPrice ? 'Full' : undefined)}
                        className={`p-2.5 rounded-xl border text-left transition relative group flex flex-col justify-between select-none ${
                          isSoldOutMenu
                            ? "border-slate-200 bg-slate-100/80 opacity-60 cursor-not-allowed"
                            : inCartCount > 0
                            ? "border-emerald-500 bg-emerald-50/40 shadow-xs cursor-pointer"
                            : "border-slate-200 hover:border-slate-300 hover:bg-slate-50 bg-white cursor-pointer"
                        }`}
                      >
                        {inCartCount > 0 && (
                          <span className="absolute -top-1.5 -right-1.5 bg-emerald-600 text-white text-[10px] font-bold font-mono px-1.5 py-0.5 rounded-full shadow-xs">
                            {inCartCount} in cart
                          </span>
                        )}

                        <div>
                          <div className="flex items-start gap-1.5">
                            {isRestaurantMode && (
                              <div className="mt-0.5">
                                <DietaryMark type={item.dietaryType || inferDietaryType(item.name)} />
                              </div>
                            )}
                            <p className="font-semibold text-xs text-slate-900 leading-tight line-clamp-2">
                              {item.name}
                            </p>
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono block mt-0.5">
                            {isRestaurantMode
                              ? [item.shortCode, item.category || "Menu"].filter(Boolean).join(" · ")
                              : `HSN: ${item.hsn}`}
                          </span>
                        </div>

                        {hasHalfPrice && !isSoldOutMenu ? (
                          <div className="mt-2 pt-1.5 border-t border-slate-100/80 flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddItemToCart(item, 1, 'Half');
                              }}
                              className="flex-1 py-1 px-1.5 rounded-md bg-slate-100 hover:bg-amber-100 text-slate-800 hover:text-amber-900 text-[10px] font-bold font-mono transition cursor-pointer text-center"
                            >
                              Half {formatINR(item.halfPrice || 0)}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddItemToCart(item, 1, 'Full');
                              }}
                              className="flex-1 py-1 px-1.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[10px] font-bold font-mono transition cursor-pointer text-center"
                            >
                              Full {formatINR(item.salePrice)}
                            </button>
                          </div>
                        ) : (
                          <div className="mt-2 pt-1 border-t border-slate-100/80 flex items-center justify-between">
                            <span className="font-bold text-xs text-emerald-800 font-mono">
                              {formatINR(type === "purchase" ? item.purchasePrice : item.salePrice)}
                            </span>
                            {isRestaurantMode && type === "sale" ? (
                              isSoldOutMenu ? (
                                <span className="text-[9.5px] px-1.5 py-0.5 rounded font-semibold bg-rose-100 text-rose-700">
                                  Sold Out
                                </span>
                              ) : item.trackStock === true ? (
                                <span className={`text-[9.5px] px-1.5 py-0.2 rounded font-mono font-semibold ${
                                  isLowStock ? "text-rose-700 bg-rose-50" : "text-slate-500 bg-slate-100"
                                }`}>
                                  {item.stockQuantity} {item.unit}
                                </span>
                              ) : (
                                <span className="text-[9.5px] text-slate-400 font-mono">
                                  {item.unit || "PLATE"}
                                </span>
                              )
                            ) : (
                              <span className={`text-[9.5px] px-1.5 py-0.2 rounded font-mono font-semibold ${
                                isLowStock ? "text-rose-700 bg-rose-50" : "text-slate-500 bg-slate-100"
                              }`}>
                                {item.stockQuantity} {item.unit}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* POS Cart Table Container */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Receipt className="w-4 h-4 text-slate-700" />
                <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800 font-sans">
                  Active Cart Items ({computedInvoiceDetails.itemCount} items • {computedInvoiceDetails.totalUnits} units)
                </h3>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  id="pos-add-line-btn"
                  type="button"
                  onClick={addLineRow}
                  className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-3 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Custom Item (F9)</span>
                </button>

                {invoiceLines.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearCart}
                    className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 p-1 px-2 rounded-lg text-xs font-semibold transition cursor-pointer"
                    title="Clear active cart"
                  >
                    Clear Cart
                  </button>
                )}
              </div>
            </div>

            {/* Table */}
            {invoiceLines.length === 0 ? (
              <div className="p-10 text-center text-slate-400 space-y-2">
                <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-xs font-medium">Your cart is currently empty.</p>
                <p className="text-[11px] text-slate-400">
                  Scan a barcode (F8), tap any product card from the catalog above, or press F9 to add an item.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse font-sans">
                  <thead>
                    <tr className="bg-slate-100/60 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                      <th className="py-2.5 px-3 w-8">#</th>
                      <th className="py-2.5 px-2">Item Name & Details</th>
                      <th className="py-2.5 px-2 text-center w-32">Quantity</th>
                      <th className="py-2.5 px-2 text-right w-28">Rate (₹)</th>
                      <th className="py-2.5 px-2 text-right w-28">Discount</th>
                      <th className="py-2.5 px-2 text-center w-24">GST %</th>
                      <th className="py-2.5 px-3 text-right w-28">Total</th>
                      <th className="py-2.5 px-2 text-center w-10"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceLines.map((line, idx) => {
                      const selectedItem = items.find(i => i.id === line.itemId);
                      const rate = line.customPrice || 0;
                      const qty = line.quantity || 0;
                      const gross = qty * rate;
                      const rawDisc = typeof line.discount === 'number' && !isNaN(line.discount) ? Math.max(0, line.discount) : 0;
                      const rowDisc = line.discountType === 'amount' ? Math.min(gross, rawDisc) : (gross * Math.min(100, rawDisc)) / 100;
                      const lineTotalExclGst = Math.max(0, gross - rowDisc);
                      const effectiveLineGstRate = (type === "sale" && (billingMode === 'non_gst' || business?.defaultBillingMode === 'non_gst' || business?.defaultGstSlab === 0)) ? 0 : (line.gstRate ?? 0);
                      const lineTax = lineTotalExclGst * (effectiveLineGstRate / 100);
                      const lineTotalInclGst = lineTotalExclGst + lineTax;

                      return (
                        <tr key={idx} className="border-b border-slate-100 font-sans hover:bg-slate-50/70 transition">
                          
                          {/* Row Number */}
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400">
                            {idx + 1}
                          </td>

                          {/* Item Selector */}
                          <td className="py-2.5 px-2">
                            {line.itemId ? (
                              <div>
                                <p className="font-bold text-slate-800 text-xs">
                                  {selectedItem?.name || line.itemName || "Item"}
                                  {line.portionLabel === 'Half' ? ' (Half)' : ''}
                                </p>
                                <span className="text-[10px] font-mono text-slate-400">
                                  {isRestaurantMode && selectedItem?.trackStock !== true
                                    ? [
                                        selectedItem?.category || "Menu",
                                        selectedItem?.kitchenStation,
                                        line.portionLabel
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")
                                    : `HSN: ${selectedItem?.hsn || "-"} • Stock: ${selectedItem?.stockQuantity} ${selectedItem?.unit}`}
                                </span>
                              </div>
                            ) : (
                              <select
                                value={line.itemId}
                                onChange={(e) => handleLineItemChange(idx, e.target.value)}
                                className="w-full px-2 py-1.5 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none bg-white font-medium"
                              >
                                <option value="">-- Choose Item --</option>
                                {posAvailableItems.map(item => (
                                  <option key={item.id} value={item.id}>
                                    {item.name} ({formatINR(type === "purchase" ? item.purchasePrice : item.salePrice)})
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>

                          {/* Quantity with Stepper */}
                          <td className="py-2.5 px-2">
                            <div className="flex items-center justify-center space-x-1">
                              <button
                                type="button"
                                onClick={() => handleStepQuantity(idx, -1)}
                                className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs transition cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                min="0.001"
                                step="any"
                                required
                                value={line.quantity || ""}
                                onChange={(e) => handleLineValueChange(idx, 'quantity', parseFloat(e.target.value) || 0)}
                                className="w-16 text-center py-1 border border-slate-200 rounded-md text-xs font-bold font-mono outline-none focus:border-emerald-500"
                              />
                              <button
                                type="button"
                                onClick={() => handleStepQuantity(idx, 1)}
                                className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs transition cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                              <span className="text-[10px] text-slate-400 font-mono ml-0.5">
                                {selectedItem?.unit || "PCS"}
                              </span>
                            </div>
                          </td>

                          {/* Unit Price (Editable) */}
                          <td className="py-2.5 px-2 text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              required
                              value={line.customPrice || ""}
                              onChange={(e) => handleLineValueChange(idx, 'customPrice', parseFloat(e.target.value) || 0)}
                              className="w-full text-right px-2 py-1 border border-slate-200 rounded-md text-xs font-mono font-bold outline-none focus:border-emerald-500"
                            />
                          </td>

                          {/* Discount with % / ₹ toggle */}
                          <td className="py-2.5 px-2">
                            <div className="flex items-center space-x-1">
                              <input
                                type="number"
                                min="0"
                                max={line.discountType === 'amount' ? undefined : 100}
                                step="0.01"
                                placeholder="0"
                                value={line.discount === 0 || !line.discount ? "" : line.discount}
                                onChange={(e) => {
                                  const val = e.target.value === "" ? 0 : parseFloat(e.target.value);
                                  handleLineValueChange(idx, 'discount', isNaN(val) ? 0 : val);
                                }}
                                className="w-full text-right px-1.5 py-1 border border-slate-200 rounded-md text-xs font-mono font-semibold text-rose-600 outline-none focus:border-rose-400"
                              />
                              <button
                                type="button"
                                onClick={() => handleDiscountTypeToggle(idx)}
                                className="px-1.5 py-1 text-[10px] font-bold rounded bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 shrink-0 cursor-pointer"
                              >
                                {line.discountType === 'amount' ? '₹' : '%'}
                              </button>
                            </div>
                          </td>

                          {/* GST Rate */}
                          <td className="py-2.5 px-2 text-center">
                            {billingMode === 'non_gst' || (type === "sale" && (business?.defaultBillingMode === 'non_gst' || business?.defaultGstSlab === 0)) ? (
                              <span className="inline-block px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-mono font-bold text-[10px] select-none whitespace-nowrap">
                                0% (Non-GST)
                              </span>
                            ) : (
                              <select
                                value={line.gstRate}
                                onChange={(e) => handleLineValueChange(idx, 'gstRate', parseInt(e.target.value) || 0)}
                                className="px-1.5 py-1 border border-slate-200 rounded-md text-[11px] font-mono outline-none bg-white font-semibold"
                              >
                                <option value="0">0%</option>
                                <option value="5">5%</option>
                                <option value="12">12%</option>
                                <option value="18">18%</option>
                                <option value="28">28%</option>
                              </select>
                            )}
                          </td>

                          {/* Line Total */}
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                            {formatINR(lineTotalInclGst)}
                          </td>

                          {/* Delete Row Button */}
                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeLineRow(idx)}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>

                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>

        {/* =========================================================================
            RIGHT COLUMN (lg:col-span-4): THE PURE POS SIDE REGISTER CONTAINER
            Side container displaying all calculated amounts, taxes, and payment summary
            ========================================================================= */}
        <div className="lg:col-span-4 sticky top-20 space-y-4">
          
          <div id="pos-amounts-register-container" className="bg-white border-2 border-slate-300/80 rounded-2xl shadow-lg p-5 space-y-4 font-sans">
            
            {/* Register Container Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                  ₹
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 leading-tight">POS Register Summary</h3>
                  <span className="text-[10px] text-slate-400 font-mono">Bill #{invoiceNumber}</span>
                </div>
              </div>

              <span className="text-xs bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full font-bold font-mono">
                {computedInvoiceDetails.itemCount} Items
              </span>
            </div>

            {/* Active Customer Badge */}
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 text-xs flex justify-between items-center">
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">Customer</p>
                <p className="font-bold text-slate-800 truncate max-w-[170px]">{activeParty?.name || "Walk-in Customer"}</p>
              </div>
              <div className="text-right font-mono">
                <p className="text-[10px] font-bold text-slate-400 uppercase">Khata Balance</p>
                <p className={`font-bold ${activeParty && activeParty.currentBalance > 0 ? "text-amber-700" : "text-slate-700"}`}>
                  {formatINR(activeParty?.currentBalance || 0)}
                </p>
              </div>
            </div>

            {/* ALL AMOUNTS ITEMIZATION (The User's Core Request!) */}
            <div className="space-y-2.5 text-xs font-mono text-slate-700 pt-1">
              
              {/* Subtotal (Taxable Value) */}
              <div className="flex justify-between items-center text-slate-600">
                <span className="font-sans">Taxable Subtotal:</span>
                <span className="font-bold text-slate-800">{formatINR(computedInvoiceDetails.subtotal)}</span>
              </div>

              {/* Scheme / Slab / Instant Discount Display */}
              {computedInvoiceDetails.schemeDiscount > 0 && (
                <div className="flex justify-between items-center text-amber-800 bg-amber-50 px-2 py-1 rounded border border-amber-200">
                  <span className="font-sans font-bold flex items-center space-x-1">
                    <Gift className="w-3.5 h-3.5 text-amber-600" />
                    <span>Store Scheme Discount ({computedInvoiceDetails.schemeTypeApplied === 'slab_discount' ? 'Slab Tier' : 'Instant Off'}):</span>
                  </span>
                  <span className="font-bold">- {formatINR(computedInvoiceDetails.schemeDiscount)}</span>
                </div>
              )}

              {/* Total Discount (if any) */}
              {computedInvoiceDetails.totalDiscountGiven > 0 && (
                <div className="flex justify-between items-center text-rose-600">
                  <span className="font-sans flex items-center space-x-1">
                    <Percent className="w-3 h-3" />
                    <span>Total Discount Savings:</span>
                  </span>
                  <span className="font-bold">- {formatINR(computedInvoiceDetails.totalDiscountGiven)}</span>
                </div>
              )}

              {/* Customer Khata Cashback Incentive */}
              {computedInvoiceDetails.cashbackEarned > 0 && (
                <div className="flex justify-between items-center text-purple-800 bg-purple-50 px-2 py-1 rounded border border-purple-200 text-[11px]">
                  <span className="font-sans font-semibold flex items-center space-x-1">
                    <Wallet className="w-3.5 h-3.5 text-purple-600" />
                    <span>Khata Cashback:</span>
                  </span>
                  <span className="font-bold text-purple-700">+{formatINR(computedInvoiceDetails.cashbackEarned)}</span>
                </div>
              )}

              {/* Loyalty Points Earned Incentive */}
              {computedInvoiceDetails.pointsEarned > 0 && (
                <div className="flex justify-between items-center text-amber-800 bg-amber-50/70 px-2 py-1 rounded text-[11px]">
                  <span className="font-sans flex items-center space-x-1">
                    <Coins className="w-3.5 h-3.5 text-amber-600" />
                    <span>Points to Award:</span>
                  </span>
                  <span className="font-bold text-amber-700">+{computedInvoiceDetails.pointsEarned} Pts</span>
                </div>
              )}

              {/* GST Breakdown (CGST + SGST vs IGST) */}
              {activeParty && activeParty.state === business.state ? (
                <>
                  <div className="flex justify-between items-center text-[11px] text-slate-500 pl-2 border-l-2 border-slate-200">
                    <span>CGST (Central):</span>
                    <span>{formatINR(computedInvoiceDetails.cgstTotal)}</span>
                  </div>
                  <div className="flex justify-between items-center text-[11px] text-slate-500 pl-2 border-l-2 border-slate-200">
                    <span>SGST (State):</span>
                    <span>{formatINR(computedInvoiceDetails.sgstTotal)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between items-center text-[11px] text-slate-500 pl-2 border-l-2 border-slate-200">
                  <span>IGST (Integrated):</span>
                  <span>{formatINR(computedInvoiceDetails.igstTotal)}</span>
                </div>
              )}

              <div className="flex justify-between items-center text-slate-600 border-b border-slate-100 pb-2">
                <span className="font-sans">Total GST Tax:</span>
                <span className="font-bold text-slate-800">{formatINR(computedInvoiceDetails.taxAmount)}</span>
              </div>

              {/* Extra Charges Section (Delivery, Shipping, Hamali) */}
              <div className="space-y-1.5 pt-0.5">
                <div className="flex justify-between items-center">
                  <button
                    type="button"
                    onClick={() => setShowExtraChargesSection(!showExtraChargesSection)}
                    className="text-[11px] font-sans font-bold text-indigo-700 hover:text-indigo-900 flex items-center space-x-1 cursor-pointer"
                  >
                    <span>Additional Charges ({extraCharges.length})</span>
                    {showExtraChargesSection ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                  <span className="font-bold text-slate-800">{formatINR(computedInvoiceDetails.extraChargesSum)}</span>
                </div>

                {(showExtraChargesSection || extraCharges.length > 0) && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-2 mt-1">
                    {extraCharges.map((charge, cIdx) => (
                      <div key={cIdx} className="flex items-center space-x-1.5">
                        <input
                          id={`extra-charge-title-${cIdx}`}
                          type="text"
                          placeholder="e.g. Delivery"
                          value={charge.title}
                          onChange={(e) => {
                            const copy = [...extraCharges];
                            copy[cIdx].title = e.target.value;
                            setExtraCharges(copy);
                          }}
                          className="w-1/2 px-2 py-1 border border-slate-200 rounded text-xs bg-white"
                        />
                        <input
                          id={`extra-charge-amount-${cIdx}`}
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="₹"
                          value={charge.amount ?? 0}
                          onChange={(e) => {
                            const copy = [...extraCharges];
                            copy[cIdx].amount = parseFloat(e.target.value) || 0;
                            setExtraCharges(copy);
                          }}
                          className="w-1/3 px-2 py-1 border border-slate-200 rounded text-xs text-right font-mono font-bold bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => setExtraCharges(prev => prev.filter((_, i) => i !== cIdx))}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}

                    <button
                      type="button"
                      onClick={() => setExtraCharges(prev => [...prev, { title: "", amount: 0 }])}
                      className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center space-x-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Extra Charge</span>
                    </button>
                  </div>
                )}
              </div>

            </div>

            {/* GRAND TOTAL HERO DISPLAY */}
            <div className="bg-slate-900 text-white rounded-xl p-4 shadow-md text-center space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-sans block">
                Total Payable Amount
              </span>
              <div id="pos-grand-total-amount" className="text-3xl font-black font-mono tracking-tight text-emerald-400">
                {formatINR(computedInvoiceDetails.grandTotal)}
              </div>
            </div>

            {/* Payment Method Fast Buttons */}
            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
                Payment Method
              </label>
              
              <div className="grid grid-cols-3 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentType("cash");
                    setCustomPaidAmount(false);
                    playPOSSound('beep');
                  }}
                  className={`py-2 px-1 rounded-xl border flex flex-col items-center justify-center space-y-1 font-bold transition cursor-pointer ${
                    paymentType === "cash"
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Banknote className="w-4 h-4" />
                  <span>Cash [F5]</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPaymentType("bank");
                    setCustomPaidAmount(false);
                    playPOSSound('beep');
                  }}
                  className={`py-2 px-1 rounded-xl border flex flex-col items-center justify-center space-y-1 font-bold transition cursor-pointer ${
                    paymentType === "bank"
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                  <span>UPI/Bank [F6]</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPaymentType("unpaid");
                    setCustomPaidAmount(false);
                    playPOSSound('beep');
                  }}
                  className={`py-2 px-1 rounded-xl border flex flex-col items-center justify-center space-y-1 font-bold transition cursor-pointer ${
                    paymentType === "unpaid"
                      ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Wallet className="w-4 h-4" />
                  <span>Khata [F7]</span>
                </button>
              </div>
            </div>

            {/* Cash Tender & Change Return Calculator */}
            {paymentType === "cash" && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-700 uppercase">Cash Tendered (₹):</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashTendered || ""}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value) || 0;
                      setCashTendered(val);
                      setPaidAmt(val);
                      setCustomPaidAmount(true);
                    }}
                    className="w-28 text-right px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold outline-none focus:border-emerald-500"
                  />
                </div>

                {/* Fast Cash Chips */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      const exact = parseFloat(computedInvoiceDetails.grandTotal.toFixed(2));
                      setCashTendered(exact);
                      setPaidAmt(exact);
                      setCustomPaidAmount(false);
                    }}
                    className="text-[10px] font-bold px-2 py-1 rounded bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    Exact
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next100 = Math.ceil(computedInvoiceDetails.grandTotal / 100) * 100;
                      setCashTendered(next100);
                      setPaidAmt(next100);
                      setCustomPaidAmount(true);
                    }}
                    className="text-[10px] font-bold px-2 py-1 rounded bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    Round ₹100
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next500 = Math.ceil(computedInvoiceDetails.grandTotal / 500) * 500;
                      setCashTendered(next500);
                      setPaidAmt(next500);
                      setCustomPaidAmount(true);
                    }}
                    className="text-[10px] font-bold px-2 py-1 rounded bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    Round ₹500
                  </button>
                </div>

                {/* Change Return Display */}
                {changeToReturn > 0 ? (
                  <div className="bg-emerald-100 border border-emerald-300 rounded-lg p-2.5 text-emerald-900 flex items-center justify-between font-mono">
                    <span className="font-sans font-bold text-xs uppercase">Change Due to Customer:</span>
                    <span className="text-base font-black text-emerald-800">{formatINR(changeToReturn)}</span>
                  </div>
                ) : remainingDebt > 0 ? (
                  <div className="bg-amber-100 border border-amber-300 rounded-lg p-2 text-amber-900 flex items-center justify-between font-mono text-xs">
                    <span className="font-sans font-semibold">Balance Due (To Khata):</span>
                    <span className="font-bold text-amber-900">{formatINR(remainingDebt)}</span>
                  </div>
                ) : (
                  <div className="text-[11px] text-emerald-700 text-center font-semibold">
                    ✓ Exact payment amount received
                  </div>
                )}
              </div>
            )}

            {paymentType === "bank" && (
              <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-3 text-xs text-indigo-900 flex items-center justify-between font-mono">
                <span className="font-sans font-semibold">Payment Received via UPI / Bank:</span>
                <span className="font-bold text-indigo-950">{formatINR(computedInvoiceDetails.grandTotal)}</span>
              </div>
            )}

            {paymentType === "unpaid" && (
              <div className="bg-amber-50 border border-amber-100 rounded-xl p-3 text-xs text-amber-900 space-y-1">
                <div className="flex justify-between font-mono font-bold">
                  <span>Full Khata Credit:</span>
                  <span>{formatINR(computedInvoiceDetails.grandTotal)}</span>
                </div>
                <p className="text-[11px] text-amber-700">
                  This entire amount will be added to {activeParty?.name || "customer"}'s pending account balance.
                </p>
              </div>
            )}

            {/* Notes accordion */}
            <div>
              <button
                type="button"
                onClick={() => setShowNotes(!showNotes)}
                className="text-[11px] font-bold text-slate-500 hover:text-slate-800 flex items-center space-x-1 cursor-pointer"
              >
                <span>{showNotes ? "Hide Remarks" : "+ Add Bill Remarks / Notes"}</span>
              </button>

              {showNotes && (
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Delivery terms, transport details, PO reference..."
                  className="w-full mt-1.5 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:border-emerald-500"
                />
              )}
            </div>

            {/* PRIMARY CHECKOUT ACTION BUTTON (F2) - Hidden for restricted Waiter role */}
            <div className="pt-2 space-y-2">
              {isWaiterMode ? (
                <div
                  id="waiter-pos-restriction-banner"
                  className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 font-semibold"
                >
                  Waiter Mode: Save dishes to the Table and send Kitchen KOTs below. Final payment settlement is handled at the Billing Counter.
                </div>
              ) : (
                <button
                  id="pos-checkout-btn"
                  type="submit"
                  className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm tracking-wide shadow-md hover:shadow-lg transition flex items-center justify-center space-x-2 cursor-pointer select-none"
                >
                  <Printer className="w-4 h-4" />
                  <span>
                    {invoiceToEdit
                      ? "UPDATE SALE & PRINT [F2]"
                      : txSubtype.includes("return")
                      ? "SAVE & PRINT RETURN NOTE [F2]"
                      : "CHARGE & PRINT BILL [F2]"}
                  </span>
                </button>
              )}

              {/* Quick Secondary Action Buttons */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleParkCurrentBill}
                  className="py-2 px-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition flex items-center justify-center space-x-1.5 cursor-pointer"
                >
                  <PauseCircle className="w-3.5 h-3.5 text-slate-500" />
                  <span>Hold Bill (F3)</span>
                </button>

                <button
                  type="button"
                  onClick={handleClearCart}
                  className="py-2 px-2 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 font-bold rounded-xl transition flex items-center justify-center space-x-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Cart</span>
                </button>
              </div>

              {/* Restaurant Quick KOT & Running Order Action Buttons */}
              {(business?.businessType === 'restaurant' || selectedTableId) && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    id="pos-print-kot-btn"
                    type="button"
                    onClick={handleOpenKOTModal}
                    className="py-2.5 px-3 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl transition flex items-center justify-center space-x-1.5 cursor-pointer shadow-xs text-xs"
                    title="Print Kitchen Order Ticket for chef"
                  >
                    <Utensils className="w-3.5 h-3.5" />
                    <span>Print KOT</span>
                  </button>

                  <button
                    id="pos-save-table-btn"
                    type="button"
                    onClick={handleSaveRunningTableKOT}
                    className="py-2.5 px-3 bg-amber-800 hover:bg-amber-900 text-white font-bold rounded-xl transition flex items-center justify-center space-x-1.5 cursor-pointer shadow-xs text-xs"
                    title="Save running order to dining table"
                  >
                    <UtensilsCrossed className="w-3.5 h-3.5" />
                    <span>Save to Table</span>
                  </button>
                </div>
              )}

              {/* Secondary Actions Grid */}
              <div className="grid grid-cols-2 gap-2">
                {/* E-Way Bill & E-Invoice Generator Button */}
                <button
                  type="button"
                  onClick={() => {
                    const activeInv: Invoice = {
                      id: invoiceToEdit?.id || "draft_ewb_" + Date.now(),
                      invoiceNumber: invoiceNumber || "INV-DRAFT",
                      date: invoiceDate,
                      partyId: selectedPartyId,
                      partyName: activeParty?.name || partySearchText || "Customer",
                      partyGstin: activeParty?.gstin || "",
                      type: txSubtype,
                      items: computedInvoiceDetails.lines,
                      subtotal: computedInvoiceDetails.subtotal,
                      taxAmount: computedInvoiceDetails.taxAmount,
                      cgstTotal: computedInvoiceDetails.cgstTotal,
                      sgstTotal: computedInvoiceDetails.sgstTotal,
                      igstTotal: computedInvoiceDetails.igstTotal,
                      extraCharges,
                      totalAmount: computedInvoiceDetails.grandTotal,
                      paymentType,
                      paidAmount: paidAmt,
                      remainingAmount: Math.max(0, computedInvoiceDetails.grandTotal - paidAmt),
                      notes
                    };
                    setEwayBillModalInvoice(activeInv);
                  }}
                  className="py-2.5 px-2 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-bold rounded-xl text-xs transition flex items-center justify-center space-x-1 cursor-pointer shadow-2xs"
                >
                  <Truck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>E-Way / E-Inv</span>
                </button>

                {/* Custom Thermal Designer Button */}
                <button
                  type="button"
                  onClick={() => setIsThermalDesignerOpen(true)}
                  className="py-2.5 px-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold rounded-xl text-xs transition flex items-center justify-center space-x-1 cursor-pointer shadow-2xs"
                  title="Customize 58mm/80mm Thermal Receipt Layout & QR"
                >
                  <Sliders className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>Thermal Designer</span>
                </button>
              </div>
            </div>

          </div>

        </div>

      </form>

      {/* Parked / Held Bills Slide-over Modal */}
      {isParkedModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <PauseCircle className="w-5 h-5 text-amber-600" />
                <h3 className="font-bold text-sm text-slate-800">Held / Parked Bills ({parkedBills.length})</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsParkedModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 max-h-80 overflow-y-auto space-y-2.5">
              {parkedBills.map((pb) => (
                <div
                  key={pb.id}
                  className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl flex items-center justify-between transition"
                >
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-xs text-slate-900">{pb.invoiceNumber}</span>
                      <span className="text-[10px] text-slate-400">{pb.timestamp}</span>
                    </div>
                    <p className="text-xs font-semibold text-slate-700 mt-0.5">{pb.customerName}</p>
                    <span className="text-[10px] text-slate-500 font-mono">
                      {pb.lines.length} items • {formatINR(pb.totalAmount)}
                    </span>
                  </div>

                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      onClick={() => handleResumeParkedBill(pb)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs transition cursor-pointer"
                    >
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={() => setParkedBills(prev => prev.filter(b => b.id !== pb.id))}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 text-right">
              <button
                type="button"
                onClick={() => setIsParkedModalOpen(false)}
                className="text-xs font-bold text-slate-600 px-3 py-1 rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Supplier Invoice Upload & Extraction Modal */}
      <InvoiceUploadModal
        isOpen={isScanModalOpen}
        onClose={() => setIsScanModalOpen(false)}
        onInvoiceParsed={handleInvoiceParsed}
        onQuotaExceeded={() => setIsScanAvailable(false)}
        existingParties={parties}
        existingItems={items}
        businessType={business?.businessType}
        txType={type}
      />

      {/* Official Government NIC E-Way Bill & E-Invoice Generator Modal */}
      <EWayBillModal
        isOpen={Boolean(ewayBillModalInvoice)}
        onClose={() => setEwayBillModalInvoice(null)}
        invoice={ewayBillModalInvoice}
        business={business}
        parties={parties}
      />

      {/* Phase 6: Custom Thermal Bill Designer Modal */}
      {isThermalDesignerOpen && (
        <ThermalDesignerModal
          isOpen={isThermalDesignerOpen}
          onClose={() => setIsThermalDesignerOpen(false)}
          business={business}
          sampleInvoice={{
            id: invoiceToEdit?.id || "draft_sample",
            invoiceNumber: invoiceNumber || "INV-SAMPLE",
            date: invoiceDate,
            partyId: selectedPartyId,
            partyName: activeParty?.name || partySearchText || "Customer",
            partyGstin: activeParty?.gstin || "",
            type: txSubtype,
            items: computedInvoiceDetails.lines.length > 0 ? computedInvoiceDetails.lines : undefined as any,
            subtotal: computedInvoiceDetails.subtotal,
            taxAmount: computedInvoiceDetails.taxAmount,
            cgstTotal: computedInvoiceDetails.cgstTotal,
            sgstTotal: computedInvoiceDetails.sgstTotal,
            igstTotal: computedInvoiceDetails.igstTotal,
            extraCharges,
            totalAmount: computedInvoiceDetails.grandTotal,
            paymentType,
            paidAmount: paidAmt,
            remainingAmount: Math.max(0, computedInvoiceDetails.grandTotal - paidAmt),
            notes
          }}
          onSaveConfig={async (updatedConfig) => {
            await fetch("/api/business", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...business, thermalConfig: updatedConfig })
            });
          }}
        />
      )}
      {/* Kitchen Order Ticket (KOT) Thermal Slip Modal */}
      {isKotModalOpen && (
        <KOTPrintModal
          isOpen={isKotModalOpen}
          onClose={() => setIsKotModalOpen(false)}
          business={business}
          tableNumber={(tables.find(t => t.id === selectedTableId)?.tableNumber) || (orderType === "takeaway" ? "Takeaway" : "Dine-In")}
          orderType={orderType}
          items={invoiceLines.map(l => {
            const it = items.find(i => i.id === l.itemId);
            const baseName = it?.name || l.itemName || "Item";
            return {
              itemId: l.itemId || baseName,
              name: l.portionLabel === 'Half' && !baseName.toLowerCase().includes("(half)") ? `${baseName} (Half)` : baseName,
              quantity: l.quantity,
              unit: it?.unit || l.unit || "PCS",
              kitchenStation: it?.kitchenStation || "Main Kitchen",
              portionLabel: l.portionLabel
            };
          })}
          notes={notes}
          waiterName={(tables.find(t => t.id === selectedTableId)?.runningWaiterName) || sessionName}
          sentKotItems={tables.find(t => t.id === selectedTableId)?.sentKotItems || []}
          onKotDispatched={async (fullSnapshot, logEntries) => {
            if (!selectedTableId || !onSaveTable) return;
            const tbl = tables.find(t => t.id === selectedTableId);
            if (!tbl) return;
            const payload = buildRunningTablePayload(tbl);
            await onSaveTable({
              ...payload,
              sentKotItems: fullSnapshot,
              kotHistory: [...(tbl.kotHistory || []), ...logEntries]
            });
          }}
        />
      )}

    </div>
  );
}
