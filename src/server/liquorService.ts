/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DatabaseState,
  LiquorAuditLog,
  LiquorClosingProductSnapshot,
  LiquorCounterSale,
  LiquorCounterSaleItem,
  LiquorDailyClosing,
  LiquorPayment,
  LiquorProduct,
  LiquorPurchase,
  LiquorPurchaseItem,
  LiquorRateCard,
  LiquorRateOverrideLog,
  LiquorReturn,
  LiquorSettings,
  LiquorTaxRule,
  LiquorShopState,
  LiquorStockMovement,
  LiquorSupplier,
  LiquorWholesaleParty,
  LiquorWholesaleSale,
  LiquorWholesaleSaleItem
} from "../types.js";

export function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function todayIsoDate(): string {
  return new Date().toISOString().split("T")[0];
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatSizeLabel(sizeMl: number): string {
  if (!sizeMl || sizeMl <= 0) return "0 ml";
  return `${sizeMl} ml`;
}

export function formatCasesAndBottles(totalBottles: number, bottlesPerCase: number): string {
  const bpc = Math.max(1, Math.floor(bottlesPerCase || 1));
  const sign = totalBottles < 0 ? "-" : "";
  const abs = Math.abs(Math.round(totalBottles));
  const cases = Math.floor(abs / bpc);
  const loose = abs % bpc;
  if (cases === 0) return `${sign}${loose} Btl`;
  if (loose === 0) return `${sign}${cases} Cs (0 Btl)`;
  return `${sign}${cases} Cs + ${loose} Btl`;
}

export function createDefaultLiquorSettings(exciseLicenseNo = ""): LiquorSettings {
  return {
    exciseLicenseNo,
    taxRules: ([
      ["tax_vat", "VAT", "vat"],
      ["tax_gst", "GST", "gst"],
      ["tax_tcs", "TCS", "tcs"],
      ["tax_excise", "Excise Duty", "excise"],
      ["tax_other", "Other Tax", "other"]
    ] as const).map(([id, name, kind]) => ({
      id, name, kind, ratePercent: kind === "tcs" ? 2 : 0, productTypes: [],
      appliesTo: ["purchase", "wholesale_sale", "counter_sale"] as LiquorTaxRule["appliesTo"],
      effectiveFrom: kind === "tcs" ? "2026-04-01" : "1900-01-01",
      enabled: kind === "tcs", priceInclusive: false, collectFromBuyer: true
    })),
    defaultClosingTime: "22:00",
    expenseAllocationBasis: "quantity",
    tcsIncludedInLandedCost: false,
    allowNegativeCounterStock: false,
    allowNegativeWholesaleStock: false,
    defaultPurchaseUnit: "case",
    defaultSalesUnit: "bottle",
    requireReasonForRateOverride: true,
    requireReasonForClosingReopen: true
  };
}

export function createEmptyLiquorShopState(exciseLicenseNo = ""): LiquorShopState {
  return {
    settings: createDefaultLiquorSettings(exciseLicenseNo),
    products: [],
    suppliers: [],
    purchases: [],
    wholesaleParties: [],
    rateCards: [],
    rateOverrides: [],
    wholesaleSales: [],
    counterSales: [],
    stockMovements: [],
    returns: [],
    payments: [],
    dailyClosings: [],
    auditLogs: []
  };
}

export function normalizeLiquorShopState(raw: any, fallbackExciseLicense = ""): LiquorShopState {
  if (!raw || typeof raw !== "object") {
    return createEmptyLiquorShopState(fallbackExciseLicense);
  }
  const defaults = createDefaultLiquorSettings(fallbackExciseLicense);
  const s = raw.settings || {};
  const settings: LiquorSettings = {
    exciseLicenseNo: String(s.exciseLicenseNo ?? defaults.exciseLicenseNo ?? ""),
    taxRules: Array.isArray(s.taxRules) && s.taxRules.length > 0 ? s.taxRules
      .filter((r: any) => r && typeof r === "object" && typeof r.id === "string" && typeof r.name === "string")
      .map((r: any) => ({
        id: String(r.id),
        name: String(r.name).slice(0, 100),
        kind: ["vat", "gst", "tcs", "excise", "other"].includes(r.kind) ? r.kind : "other",
        ratePercent: Number.isFinite(Number(r.ratePercent)) ? Math.max(0, Math.min(1000, Number(r.ratePercent))) : 0,
        productTypes: Array.isArray(r.productTypes) ? r.productTypes.filter((v: unknown) => typeof v === "string").map((v: string) => v.trim()).filter(Boolean).slice(0, 30) : [],
        appliesTo: Array.isArray(r.appliesTo) ? r.appliesTo.filter((v: unknown): v is "purchase" | "wholesale_sale" | "counter_sale" => ["purchase", "wholesale_sale", "counter_sale"].includes(String(v))) : [],
        effectiveFrom: /^\d{4}-\d{2}-\d{2}$/.test(String(r.effectiveFrom || "")) ? String(r.effectiveFrom) : "1900-01-01",
        ...( /^\d{4}-\d{2}-\d{2}$/.test(String(r.effectiveTo || "")) ? { effectiveTo: String(r.effectiveTo) } : {}),
        enabled: r.enabled === true,
        priceInclusive: r.priceInclusive === true,
        collectFromBuyer: r.collectFromBuyer === true
      })) : defaults.taxRules,
    defaultClosingTime: /^\d{2}:\d{2}$/.test(String(s.defaultClosingTime || "")) ? String(s.defaultClosingTime) : "22:00",
    expenseAllocationBasis: ["quantity", "value", "equal"].includes(s.expenseAllocationBasis) ? s.expenseAllocationBasis : "quantity",
    tcsIncludedInLandedCost: Boolean(s.tcsIncludedInLandedCost),
    allowNegativeCounterStock: Boolean(s.allowNegativeCounterStock),
    allowNegativeWholesaleStock: Boolean(s.allowNegativeWholesaleStock),
    defaultPurchaseUnit: s.defaultPurchaseUnit === "bottle" ? "bottle" : "case",
    defaultSalesUnit: s.defaultSalesUnit === "case" ? "case" : "bottle",
    requireReasonForRateOverride: s.requireReasonForRateOverride !== false,
    requireReasonForClosingReopen: s.requireReasonForClosingReopen !== false
  };

  const products: LiquorProduct[] = Array.isArray(raw.products)
    ? raw.products.map((p: any, idx: number) => {
        const sizeMl = Math.max(1, Math.round(Number(p?.sizeMl) || 750));
        const bottlesPerCase = Math.max(1, Math.round(Number(p?.bottlesPerCase) || 12));
        return {
          id: String(p?.id || `lq_prod_${idx + 1}`),
          brandName: String(p?.brandName || "").trim(),
          productName: String(p?.productName || "Liquor SKU").trim(),
          category: String(p?.category || "Whisky").trim(),
          productType: String(p?.productType || "IMFL").trim(),
          sizeMl,
          sizeLabel: String(p?.sizeLabel || formatSizeLabel(sizeMl)),
          bottlesPerCase,
          purchaseUnit: p?.purchaseUnit === "bottle" ? "bottle" : "case",
          salesUnit: p?.salesUnit === "case" ? "case" : "bottle",
          bottleBarcode: p?.bottleBarcode ? String(p.bottleBarcode).trim() : "",
          caseBarcode: p?.caseBarcode ? String(p.caseBarcode).trim() : "",
          openingStockBottles: Number(p?.openingStockBottles) || 0,
          stockBottles: Number(p?.stockBottles) || 0,
          minStockAlertBottles: Number(p?.minStockAlertBottles) || 0,
          purchasePricePerBottle: round2(Number(p?.purchasePricePerBottle) || 0),
          landedCostPerBottle: round2(Number(p?.landedCostPerBottle) || Number(p?.purchasePricePerBottle) || 0),
          mrp: round2(Number(p?.mrp) || 0),
          wholesaleRatePerBottle: round2(Number(p?.wholesaleRatePerBottle) || 0),
          wholesaleRatePerCase: round2(Number(p?.wholesaleRatePerCase) || (Number(p?.wholesaleRatePerBottle) || 0) * bottlesPerCase),
          counterRatePerBottle: round2(Number(p?.counterRatePerBottle) || Number(p?.mrp) || 0),
          hsnCode: String(p?.hsnCode || "2208"),
          gstRate: Number(p?.gstRate) || 0,
          isActive: p?.isActive !== false,
          hasTransactions: Boolean(p?.hasTransactions),
          createdAt: String(p?.createdAt || nowIso()),
          updatedAt: String(p?.updatedAt || nowIso())
        };
      })
    : [];

  return {
    settings,
    products,
    suppliers: Array.isArray(raw.suppliers) ? raw.suppliers : [],
    purchases: Array.isArray(raw.purchases) ? raw.purchases : [],
    wholesaleParties: Array.isArray(raw.wholesaleParties) ? raw.wholesaleParties : [],
    rateCards: Array.isArray(raw.rateCards) ? raw.rateCards : [],
    rateOverrides: Array.isArray(raw.rateOverrides) ? raw.rateOverrides : [],
    wholesaleSales: Array.isArray(raw.wholesaleSales) ? raw.wholesaleSales : [],
    counterSales: Array.isArray(raw.counterSales) ? raw.counterSales : [],
    stockMovements: Array.isArray(raw.stockMovements) ? raw.stockMovements : [],
    returns: Array.isArray(raw.returns) ? raw.returns : [],
    payments: Array.isArray(raw.payments) ? raw.payments : [],
    dailyClosings: Array.isArray(raw.dailyClosings) ? raw.dailyClosings : [],
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs : []
  };
}

export function generateLiquorShopTemplateData(users: any[]): DatabaseState {
  const createdAt = nowIso();
  const today = todayIsoDate();

  const products: LiquorProduct[] = [
    {
      id: "lq_prod_1",
      brandName: "Royal Stag",
      productName: "Royal Stag Deluxe Whisky",
      category: "Whisky",
      productType: "IMFL",
      sizeMl: 750,
      sizeLabel: "750 ml",
      bottlesPerCase: 12,
      purchaseUnit: "case",
      salesUnit: "bottle",
      bottleBarcode: "8901522000751",
      caseBarcode: "CS-8901522000751",
      openingStockBottles: 48,
      stockBottles: 48,
      minStockAlertBottles: 24,
      purchasePricePerBottle: 540,
      landedCostPerBottle: 545,
      mrp: 720,
      wholesaleRatePerBottle: 635,
      wholesaleRatePerCase: 7620,
      counterRatePerBottle: 720,
      hsnCode: "2208",
      gstRate: 0,
      isActive: true,
      hasTransactions: false,
      createdAt,
      updatedAt: createdAt
    },
    {
      id: "lq_prod_2",
      brandName: "Royal Stag",
      productName: "Royal Stag Deluxe Whisky",
      category: "Whisky",
      productType: "IMFL",
      sizeMl: 180,
      sizeLabel: "180 ml",
      bottlesPerCase: 48,
      purchaseUnit: "case",
      salesUnit: "bottle",
      bottleBarcode: "8901522000181",
      caseBarcode: "CS-8901522000181",
      openingStockBottles: 96,
      stockBottles: 96,
      minStockAlertBottles: 48,
      purchasePricePerBottle: 138,
      landedCostPerBottle: 140,
      mrp: 190,
      wholesaleRatePerBottle: 165,
      wholesaleRatePerCase: 7920,
      counterRatePerBottle: 190,
      hsnCode: "2208",
      gstRate: 0,
      isActive: true,
      hasTransactions: false,
      createdAt,
      updatedAt: createdAt
    },
    {
      id: "lq_prod_3",
      brandName: "Kingfisher",
      productName: "Kingfisher Ultra Lager Beer",
      category: "Beer",
      productType: "Beer",
      sizeMl: 650,
      sizeLabel: "650 ml",
      bottlesPerCase: 12,
      purchaseUnit: "case",
      salesUnit: "bottle",
      bottleBarcode: "8905002006501",
      caseBarcode: "CS-8905002006501",
      openingStockBottles: 60,
      stockBottles: 60,
      minStockAlertBottles: 24,
      purchasePricePerBottle: 130,
      landedCostPerBottle: 134,
      mrp: 185,
      wholesaleRatePerBottle: 158,
      wholesaleRatePerCase: 1896,
      counterRatePerBottle: 185,
      hsnCode: "2203",
      gstRate: 0,
      isActive: true,
      hasTransactions: false,
      createdAt,
      updatedAt: createdAt
    },
    {
      id: "lq_prod_4",
      brandName: "Sula",
      productName: "Sula Shiraz Cabernet Red Wine",
      category: "Wine",
      productType: "Wine",
      sizeMl: 750,
      sizeLabel: "750 ml",
      bottlesPerCase: 12,
      purchaseUnit: "case",
      salesUnit: "bottle",
      bottleBarcode: "8906008007501",
      caseBarcode: "CS-8906008007501",
      openingStockBottles: 24,
      stockBottles: 24,
      minStockAlertBottles: 12,
      purchasePricePerBottle: 640,
      landedCostPerBottle: 648,
      mrp: 895,
      wholesaleRatePerBottle: 780,
      wholesaleRatePerCase: 9360,
      counterRatePerBottle: 895,
      hsnCode: "2204",
      gstRate: 0,
      isActive: true,
      hasTransactions: false,
      createdAt,
      updatedAt: createdAt
    },
    {
      id: "lq_prod_5",
      brandName: "Old Monk",
      productName: "Old Monk XXX Rum",
      category: "Rum",
      productType: "IMFL",
      sizeMl: 375,
      sizeLabel: "375 ml",
      bottlesPerCase: 24,
      purchaseUnit: "case",
      salesUnit: "bottle",
      bottleBarcode: "8901231003751",
      caseBarcode: "CS-8901231003751",
      openingStockBottles: 48,
      stockBottles: 48,
      minStockAlertBottles: 24,
      purchasePricePerBottle: 225,
      landedCostPerBottle: 230,
      mrp: 310,
      wholesaleRatePerBottle: 268,
      wholesaleRatePerCase: 6432,
      counterRatePerBottle: 310,
      hsnCode: "2208",
      gstRate: 0,
      isActive: true,
      hasTransactions: false,
      createdAt,
      updatedAt: createdAt
    }
  ];

  const suppliers: LiquorSupplier[] = [
    {
      id: "lq_sup_1",
      supplierCode: "SUP-001",
      name: "Deccan Spirits & Beverages Wholesale Depot",
      contactPerson: "Rajesh Kulkarni",
      mobile: "+91 98230 11990",
      address: "Plot 14, MIDC Wagle Estate, Thane",
      state: "Maharashtra",
      gstin: "27AAADB3344H1Z2",
      openingBalance: 28000,
      currentBalance: 28000,
      paymentTerms: "7 Days Credit",
      notes: "Primary IMFL & Wine distributor",
      isActive: true,
      createdAt,
      updatedAt: createdAt
    },
    {
      id: "lq_sup_2",
      supplierCode: "SUP-002",
      name: "Sahyadri Breweries & Malt Agencies",
      contactPerson: "Mahesh Shinde",
      mobile: "+91 97654 22119",
      address: "Godown 8, Chakan Beverage Park, Pune",
      state: "Maharashtra",
      gstin: "",
      openingBalance: 0,
      currentBalance: 0,
      paymentTerms: "On Delivery / NEFT",
      notes: "Beer & RTD supplier",
      isActive: true,
      createdAt,
      updatedAt: createdAt
    }
  ];

  const wholesaleParties: LiquorWholesaleParty[] = [
    {
      id: "lq_wp_1",
      partyCode: "WP-001",
      name: "Grand Horizon Permit Room & Bar",
      contactPerson: "Vikram Malhotra",
      mobile: "+91 98201 44556",
      address: "Highway Square, Navi Mumbai",
      state: "Maharashtra",
      gstin: "27AABCG5512D1Z8",
      licenseNo: "FL-III-NM-2026-104",
      openingBalance: 15000,
      currentBalance: 15000,
      creditLimit: 250000,
      creditDays: 15,
      notes: "Regular bar permit buyer",
      isActive: true,
      createdAt,
      updatedAt: createdAt
    },
    {
      id: "lq_wp_2",
      partyCode: "WP-002",
      name: "Emerald Lounge & Restaurant",
      contactPerson: "Sandeep Rao",
      mobile: "+91 98212 77880",
      address: "Station Road, Thane West",
      state: "Maharashtra",
      gstin: "",
      licenseNo: "FL-III-THN-2026-288",
      openingBalance: 0,
      currentBalance: 0,
      creditLimit: 100000,
      creditDays: 7,
      notes: "Weekly bulk case buyer",
      isActive: true,
      createdAt,
      updatedAt: createdAt
    }
  ];

  const rateCards: LiquorRateCard[] = [
    {
      id: "lq_rc_1",
      wholesalePartyId: "lq_wp_1",
      wholesalePartyName: "Grand Horizon Permit Room & Bar",
      productId: "lq_prod_1",
      brandName: "Royal Stag",
      productName: "Royal Stag Deluxe Whisky",
      sizeMl: 750,
      bottlesPerCase: 12,
      bottleRate: 625,
      caseRate: 7500,
      minQtyBottles: 12,
      effectiveFrom: today,
      notes: "Contracted FL-III bar case rate",
      updatedBy: "admin",
      updatedAt: createdAt
    }
  ];

  const stockMovements: LiquorStockMovement[] = products.map((p, idx) => ({
    id: `lq_mov_open_${idx + 1}`,
    movementDate: today,
    productId: p.id,
    brandName: p.brandName,
    productName: p.productName,
    sizeMl: p.sizeMl,
    bottlesPerCase: p.bottlesPerCase,
    movementType: "opening",
    quantityDeltaBottles: p.openingStockBottles,
    balanceAfterBottles: p.stockBottles,
    unitCostPerBottle: p.landedCostPerBottle,
    referenceType: "opening_stock",
    referenceId: p.id,
    referenceNumber: "OPENING",
    partyName: "Opening Inventory",
    reason: "Sample initial stock",
    createdBy: "admin",
    createdAt
  }));

  const liquorShop: LiquorShopState = {
    settings: createDefaultLiquorSettings("FL-II-MUM-2026-808"),
    products,
    suppliers,
    purchases: [],
    wholesaleParties,
    rateCards,
    rateOverrides: [],
    wholesaleSales: [],
    counterSales: [],
    stockMovements,
    returns: [],
    payments: [],
    dailyClosings: [],
    auditLogs: []
  };

  return {
    users,
    business: {
      name: "Crown Cellars & Spirits Mart",
      gstin: "27CCSMR2211E1Z4",
      address: "Shop 1 & 2, Heritage Arcade, Station Road, Thane West",
      state: "Maharashtra",
      phone: "+91 98204 77889",
      email: "accounts@crowncellars.in",
      signatureText: "For Crown Cellars & Spirits Mart",
      exciseLicenseNo: "FL-II-MUM-2026-808",
      businessType: "liquor_shop",
      operationMode: "both",
      defaultBillingMode: "non_gst",
      defaultGstSlab: 0
    },
    items: [],
    parties: [],
    invoices: [],
    challans: [],
    quotations: [],
    offers: [],
    transactions: [],
    tables: [],
    kitchenConsumptions: [],
    serviceJobs: [],
    liquorShop
  };
}

export class LiquorValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function assertDayNotClosed(state: LiquorShopState, date: string) {
  const closed = state.dailyClosings.find(c => c.closingDate === date && c.status === "finalized");
  if (closed) {
    throw new LiquorValidationError(
      `Date ${date} is already finalized under Daily Closing (${closed.closingNumber}). Reopen the day with authorization before posting or modifying transactions.`,
      409
    );
  }
}

export function appendAuditLog(
  state: LiquorShopState,
  entry: Omit<LiquorAuditLog, "id" | "createdAt">
) {
  state.auditLogs.unshift({
    id: uid("lq_aud"),
    ...entry,
    createdAt: nowIso()
  });
}

export function nextDocNumber(prefix: string, existingNumbers: string[]): string {
  const year = new Date().getFullYear();
  let maxSeq = 0;
  const rx = new RegExp(`^${prefix}-${year}-(\d+)$`);
  for (const num of existingNumbers) {
    const m = rx.exec(String(num || ""));
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(4, "0")}`;
}

export interface PurchaseLineInput {
  productId: string;
  cases: number;
  looseBottles: number;
  rateUnit: "case" | "bottle";
  purchaseRate: number;
  discountAmount?: number;
  taxPercent?: number;
  taxCreditable?: boolean;
  taxComponents?: Array<{ ruleId: string; ratePercent?: number; taxCreditable?: boolean }>;
}

export interface ComputedPurchasePayload {
  items: LiquorPurchaseItem[];
  totalBottles: number;
  totalCasesEquivalent: number;
  basicAmount: number;
  discountTotal: number;
  taxTotal: number;
  tcsAmount: number;
  freightAmount: number;
  hamaliAmount: number;
  otherExpenses: number;
  additionalCharges: number;
  allocationBasis: "quantity" | "value" | "equal";
  tcsIncludedInLandedCost: boolean;
  totalPurchaseAmount: number;
}

export function computePurchaseTotals(
  state: LiquorShopState,
  rawLines: PurchaseLineInput[],
  charges: {
    tcsAmount?: number;
    freightAmount?: number;
    hamaliAmount?: number;
    otherExpenses?: number;
    additionalCharges?: number;
    allocationBasis?: "quantity" | "value" | "equal";
    tcsIncludedInLandedCost?: boolean;
    purchaseDate?: string;
  }
): ComputedPurchasePayload {
  if (!Array.isArray(rawLines) || rawLines.length === 0) {
    throw new LiquorValidationError("At least one product line is required in purchase entry.");
  }

  const allocationBasis: "quantity" | "value" | "equal" = ["quantity", "value", "equal"].includes(String(charges.allocationBasis))
    ? (charges.allocationBasis as any)
    : state.settings.expenseAllocationBasis;

  const tcsIncludedInLandedCost =
    charges.tcsIncludedInLandedCost !== undefined
      ? Boolean(charges.tcsIncludedInLandedCost)
      : Boolean(state.settings.tcsIncludedInLandedCost);

  const manualTcsAmount = round2(Math.max(0, Number(charges.tcsAmount) || 0));
  const freightAmount = round2(Math.max(0, Number(charges.freightAmount) || 0));
  const hamaliAmount = round2(Math.max(0, Number(charges.hamaliAmount) || 0));
  const otherExpenses = round2(Math.max(0, Number(charges.otherExpenses) || 0));
  const additionalCharges = round2(Math.max(0, Number(charges.additionalCharges) || 0));
  const totalAllocableExpense = round2(freightAmount + hamaliAmount + otherExpenses + additionalCharges);

  const preliminary = rawLines.map((line, index) => {
    const product = state.products.find(p => p.id === line.productId);
    if (!product) {
      throw new LiquorValidationError(`Selected product on row ${index + 1} was not found.`);
    }
    const cases = Math.max(0, Math.floor(Number(line.cases) || 0));
    const looseBottles = Math.max(0, Math.floor(Number(line.looseBottles) || 0));
    const totalBottles = cases * product.bottlesPerCase + looseBottles;
    if (totalBottles <= 0) {
      throw new LiquorValidationError(`Quantity must be greater than zero for ${product.brandName} ${product.productName} (${product.sizeLabel}).`);
    }
    const rateUnit: "case" | "bottle" = line.rateUnit === "bottle" ? "bottle" : "case";
    const purchaseRate = round2(Math.max(0, Number(line.purchaseRate) || 0));
    if (purchaseRate <= 0) {
      throw new LiquorValidationError(`Purchase rate must be greater than zero for ${product.productName} (${product.sizeLabel}).`);
    }
    const effectiveBottleRate = rateUnit === "case"
      ? round2(purchaseRate / product.bottlesPerCase)
      : purchaseRate;
    const grossBasic = round2(
      rateUnit === "case"
        ? (cases * purchaseRate) + (looseBottles * (purchaseRate / product.bottlesPerCase))
        : totalBottles * purchaseRate
    );
    const discountAmount = round2(Math.max(0, Math.min(grossBasic, Number(line.discountAmount) || 0)));
    const basicAmount = round2(Math.max(0, grossBasic - discountAmount));
    const selectedComponents = Array.isArray(line.taxComponents) ? line.taxComponents : [];
    const taxComponents = selectedComponents.map((selection, componentIndex) => {
      const rule = state.settings.taxRules.find(candidate => candidate.id === selection.ruleId);
      if (!rule) throw new LiquorValidationError(`Tax component ${componentIndex + 1} on row ${index + 1} is no longer available. Refresh the purchase form and select it again.`);
      if (!rule.appliesTo.includes("purchase")) throw new LiquorValidationError(`Tax rule '${rule.name}' is not configured for purchases.`);
      if (rule.productTypes.length && !rule.productTypes.some(type => type.trim().toLowerCase() === product.productType.trim().toLowerCase())) throw new LiquorValidationError(`Tax rule '${rule.name}' does not apply to product type '${product.productType}'.`);
      const taxDate = String(charges.purchaseDate || todayIsoDate());
      if (taxDate < rule.effectiveFrom || (rule.effectiveTo && taxDate > rule.effectiveTo)) throw new LiquorValidationError(`Tax rule '${rule.name}' is not effective on ${taxDate}.`);
      const ratePercent = selection.ratePercent === undefined ? rule.ratePercent : Number(selection.ratePercent);
      if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 1000) throw new LiquorValidationError(`Tax rate for '${rule.name}' must be between 0 and 1000%.`);
      const amount = round2(rule.priceInclusive ? basicAmount * ratePercent / (100 + ratePercent || 1) : basicAmount * ratePercent / 100);
      const taxableBase = round2(rule.priceInclusive ? basicAmount - amount : basicAmount);
      return {
        ruleId: rule.id, name: rule.name, kind: rule.kind, ratePercent,
        taxableBase, amount,
        taxCreditable: selection.taxCreditable === true,
        priceInclusive: rule.priceInclusive,
        collectFromBuyer: rule.collectFromBuyer
      };
    });
    const legacyTaxPercent = selectedComponents.length ? 0 : Math.max(0, Number(line.taxPercent) || 0);
    const legacyTaxAmount = round2((basicAmount * legacyTaxPercent) / 100);
    const reportableTaxComponents = taxComponents.filter(component => component.kind !== "tcs");
    const taxAmount = round2(reportableTaxComponents.reduce((sum, component) => sum + component.amount, 0) + legacyTaxAmount);
    const taxPercent = round2(reportableTaxComponents.reduce((sum, component) => sum + component.ratePercent, 0) + legacyTaxPercent);
    const separatelyCollectedTaxAmount = round2(
      taxComponents.filter(component => component.collectFromBuyer && !component.priceInclusive).reduce((sum, component) => sum + component.amount, 0) + legacyTaxAmount
    );
    const nonCreditableTaxAmount = round2(
      taxComponents.filter(component => component.kind !== "tcs" && !component.taxCreditable && !component.priceInclusive).reduce((sum, component) => sum + component.amount, 0) +
      (selectedComponents.length === 0 && !line.taxCreditable ? legacyTaxAmount : 0)
    );
    const taxCreditable = taxComponents.length > 0 ? taxComponents.every(component => component.taxCreditable) : Boolean(line.taxCreditable);
    const nonCreditableBase = round2(basicAmount + nonCreditableTaxAmount);

    return {
      product,
      cases,
      looseBottles,
      totalBottles,
      rateUnit,
      purchaseRate,
      effectiveBottleRate,
      discountAmount,
      taxPercent,
      taxAmount,
      taxCreditable,
      taxComponents,
      separatelyCollectedTaxAmount,
      basicAmount,
      nonCreditableBase
    };
  });

  const weights = preliminary.map(item => {
    if (allocationBasis === "value") return item.basicAmount > 0 ? item.basicAmount : item.totalBottles;
    if (allocationBasis === "equal") return 1;
    return item.totalBottles;
  });
  const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;

  const componentTcsAmount = round2(preliminary.reduce((sum, row) => sum + row.taxComponents.filter((component: any) => component.kind === "tcs").reduce((part: number, component: any) => part + component.amount, 0), 0));
  const tcsAmount = round2(manualTcsAmount + componentTcsAmount);
  let expenseAllocatedSoFar = 0;
  let tcsAllocatedSoFar = 0;

  const items: LiquorPurchaseItem[] = preliminary.map((row, idx) => {
    const isLast = idx === preliminary.length - 1;
    const allocatedExpense = isLast
      ? round2(totalAllocableExpense - expenseAllocatedSoFar)
      : round2((totalAllocableExpense * weights[idx]) / totalWeight);
    expenseAllocatedSoFar = round2(expenseAllocatedSoFar + allocatedExpense);

    const allocatedTcs = isLast
      ? round2(tcsAmount - tcsAllocatedSoFar)
      : round2((tcsAmount * weights[idx]) / totalWeight);
    tcsAllocatedSoFar = round2(tcsAllocatedSoFar + allocatedTcs);

    const landedCostTotal = round2(
      row.nonCreditableBase +
      allocatedExpense +
      (tcsIncludedInLandedCost ? allocatedTcs : 0)
    );
    const landedCostPerBottle = round2(landedCostTotal / row.totalBottles);
    const lineTotal = round2(row.basicAmount + row.separatelyCollectedTaxAmount);

    return {
      productId: row.product.id,
      brandName: row.product.brandName,
      productName: row.product.productName,
      sizeMl: row.product.sizeMl,
      sizeLabel: row.product.sizeLabel,
      bottlesPerCase: row.product.bottlesPerCase,
      cases: row.cases,
      looseBottles: row.looseBottles,
      totalBottles: row.totalBottles,
      rateUnit: row.rateUnit,
      purchaseRate: row.purchaseRate,
      effectiveBottleRate: row.effectiveBottleRate,
      discountAmount: row.discountAmount,
      taxPercent: row.taxPercent,
      taxAmount: row.taxAmount,
      taxCreditable: row.taxCreditable,
      taxComponents: row.taxComponents,
      basicAmount: row.basicAmount,
      allocatedExpense,
      allocatedTcs,
      landedCostTotal,
      landedCostPerBottle,
      lineTotal
    };
  });

  const totalBottles = items.reduce((s, i) => s + i.totalBottles, 0);
  const totalCasesEquivalent = round2(items.reduce((s, i) => s + i.totalBottles / i.bottlesPerCase, 0));
  const basicAmount = round2(items.reduce((s, i) => s + i.basicAmount, 0));
  const discountTotal = round2(items.reduce((s, i) => s + i.discountAmount, 0));
  const taxTotal = round2(items.reduce((s, i) => s + i.taxAmount, 0));
  const separatelyCollectedTaxTotal = round2(preliminary.reduce((sum, row) => sum + row.separatelyCollectedTaxAmount, 0));
  const totalPurchaseAmount = round2(basicAmount + separatelyCollectedTaxTotal + manualTcsAmount + totalAllocableExpense);

  return {
    items,
    totalBottles,
    totalCasesEquivalent,
    basicAmount,
    discountTotal,
    taxTotal,
    tcsAmount,
    freightAmount,
    hamaliAmount,
    otherExpenses,
    additionalCharges,
    allocationBasis,
    tcsIncludedInLandedCost,
    totalPurchaseAmount
  };
}

export function resolveWholesaleProductRate(
  state: LiquorShopState,
  wholesalePartyId: string,
  product: LiquorProduct
): {
  source: "party_rate_card" | "master_wholesale_rate";
  bottleRate: number;
  caseRate: number;
  minQtyBottles: number;
} {
  const card = state.rateCards.find(
    rc => rc.wholesalePartyId === wholesalePartyId && rc.productId === product.id
  );
  if (card) {
    return {
      source: "party_rate_card",
      bottleRate: round2(card.bottleRate),
      caseRate: round2(card.caseRate || card.bottleRate * product.bottlesPerCase),
      minQtyBottles: Math.max(1, card.minQtyBottles || 1)
    };
  }
  const masterBottle = round2(product.wholesaleRatePerBottle || product.counterRatePerBottle || product.mrp || 0);
  const masterCase = round2(product.wholesaleRatePerCase || masterBottle * product.bottlesPerCase);
  return {
    source: "master_wholesale_rate",
    bottleRate: masterBottle,
    caseRate: masterCase,
    minQtyBottles: 1
  };
}

export function calculateClosingPreview(
  db: DatabaseState,
  state: LiquorShopState,
  closingDate: string,
  physicalCounts?: Record<string, number>
): LiquorDailyClosing {
  const activeProducts = state.products.slice().sort((a, b) =>
    `${a.brandName} ${a.productName}`.localeCompare(`${b.brandName} ${b.productName}`) || a.sizeMl - b.sizeMl
  );

  const productSnapshots: LiquorClosingProductSnapshot[] = activeProducts.map(product => {
    const movementsForProd = state.stockMovements.filter(m => m.productId === product.id);
    const movementsAfterDate = movementsForProd
      .filter(m => m.movementDate > closingDate)
      .reduce((s, m) => s + m.quantityDeltaBottles, 0);

    const calculatedClosingBottles = Math.round(product.stockBottles - movementsAfterDate);

    const movementsOnDate = movementsForProd.filter(m => m.movementDate === closingDate);
    let openingAddedOnDate = 0;
    let purchaseBottles = 0;
    let saleReturnBottles = 0;
    let wholesaleBottles = 0;
    let counterBottles = 0;
    let purchaseReturnBottles = 0;
    let adjustmentBottles = 0;

    for (const m of movementsOnDate) {
      switch (m.movementType) {
        case "opening":
          openingAddedOnDate += m.quantityDeltaBottles;
          break;
        case "purchase":
        case "purchase_edit":
        case "purchase_cancel":
          purchaseBottles += m.quantityDeltaBottles;
          break;
        case "sale_return":
          saleReturnBottles += m.quantityDeltaBottles;
          break;
        case "wholesale_sale":
        case "wholesale_cancel":
          wholesaleBottles -= m.quantityDeltaBottles; // sales are negative deltas, cancels are positive
          break;
        case "counter_sale":
        case "counter_cancel":
          counterBottles -= m.quantityDeltaBottles;
          break;
        case "purchase_return":
          purchaseReturnBottles -= m.quantityDeltaBottles;
          break;
        case "adjustment":
        case "breakage":
          adjustmentBottles += m.quantityDeltaBottles;
          break;
      }
    }

    const netNonOpeningOnDate =
      purchaseBottles +
      saleReturnBottles -
      wholesaleBottles -
      counterBottles -
      purchaseReturnBottles +
      adjustmentBottles;

    const openingBottles = Math.round(calculatedClosingBottles - netNonOpeningOnDate);
    const physicalClosingBottles =
      physicalCounts && physicalCounts[product.id] !== undefined
        ? Math.max(0, Math.round(Number(physicalCounts[product.id]) || 0))
        : calculatedClosingBottles;
    const varianceBottles = physicalClosingBottles - calculatedClosingBottles;
    const cost = round2(product.landedCostPerBottle || product.purchasePricePerBottle || 0);

    return {
      productId: product.id,
      brandName: product.brandName,
      productName: product.productName,
      sizeMl: product.sizeMl,
      sizeLabel: product.sizeLabel,
      bottlesPerCase: product.bottlesPerCase,
      openingBottles,
      purchaseBottles,
      saleReturnBottles,
      wholesaleBottles,
      counterBottles,
      purchaseReturnBottles,
      adjustmentBottles,
      calculatedClosingBottles,
      physicalClosingBottles,
      varianceBottles,
      landedCostPerBottle: cost,
      stockValue: round2(calculatedClosingBottles * cost),
      varianceValue: round2(varianceBottles * cost)
    };
  });

  const dayPurchases = state.purchases.filter(p => p.purchaseDate === closingDate && p.status === "posted");
  const dayWholesale = state.wholesaleSales.filter(s => s.saleDate === closingDate && s.status === "posted");
  const dayCounter = state.counterSales.filter(s => s.saleDate === closingDate && s.status === "posted");
  const dayReturns = state.returns.filter(r => r.returnDate === closingDate);
  const dayMiscExpenses = (db.transactions || []).filter(t => t.date === closingDate && t.type === "expense");

  let cashTotal = 0;
  let upiTotal = 0;
  let bankTotal = 0;
  let cardTotal = 0;
  let creditSalesTotal = 0;
  let cogsTotal = 0;

  for (const c of dayCounter) {
    cashTotal += c.cashAmount || 0;
    upiTotal += c.upiAmount || 0;
    bankTotal += c.bankAmount || 0;
    cardTotal += c.cardAmount || 0;
    for (const item of c.items) {
      cogsTotal += item.quantityBottles * (item.costPerBottleSnapshot || 0);
    }
  }

  for (const w of dayWholesale) {
    const paid = w.paidAmount || 0;
    if (w.paymentMode === "cash") cashTotal += paid;
    else if (w.paymentMode === "upi") upiTotal += paid;
    else if (w.paymentMode === "bank") bankTotal += paid;
    else if (w.paymentMode === "card") cardTotal += paid;
    creditSalesTotal += w.outstandingAmount || 0;
    for (const item of w.items) {
      cogsTotal += item.totalBottles * (item.costPerBottleSnapshot || 0);
    }
  }

  // Payments received today against prior wholesale credit bills also count in Cash/UPI/Bank collections
  const dayReceipts = state.payments.filter(p => p.paymentDate === closingDate && p.direction === "receive_wholesale");
  for (const pay of dayReceipts) {
    if (pay.paymentMode === "cash") cashTotal += pay.amount;
    else if (pay.paymentMode === "upi") upiTotal += pay.amount;
    else if (pay.paymentMode === "bank") bankTotal += pay.amount;
    else if (pay.paymentMode === "card") cardTotal += pay.amount;
  }

  const wholesaleSalesTotal = round2(dayWholesale.reduce((s, w) => s + w.totalAmount, 0));
  const counterSalesTotal = round2(dayCounter.reduce((s, c) => s + c.totalAmount, 0));
  const saleReturnsTotal = round2(dayReturns.filter(r => r.returnType === "sale_return").reduce((s, r) => s + r.totalAmount, 0));
  const totalSales = round2(wholesaleSalesTotal + counterSalesTotal - saleReturnsTotal);

  const purchaseTotal = round2(dayPurchases.reduce((s, p) => s + p.totalPurchaseAmount, 0));
  const tcsTotal = round2(dayPurchases.reduce((s, p) => s + p.tcsAmount, 0));
  const purchaseExpensesTotal = round2(
    dayPurchases.reduce((s, p) => s + p.freightAmount + p.hamaliAmount + p.otherExpenses + p.additionalCharges, 0)
  );
  const operatingExpensesTotal = round2(dayMiscExpenses.reduce((s, tx) => s + (Number(tx.amount) || 0), 0));

  const receivablesTotal = round2(state.wholesaleParties.reduce((s, p) => s + Math.max(0, p.currentBalance), 0));
  const payablesTotal = round2(state.suppliers.reduce((s, p) => s + Math.max(0, p.currentBalance), 0));

  const openingStockBottles = productSnapshots.reduce((s, p) => s + p.openingBottles, 0);
  const purchaseBottles = productSnapshots.reduce((s, p) => s + p.purchaseBottles, 0);
  const wholesaleBottles = productSnapshots.reduce((s, p) => s + p.wholesaleBottles, 0);
  const counterBottles = productSnapshots.reduce((s, p) => s + p.counterBottles, 0);
  const returnsNetBottles = productSnapshots.reduce((s, p) => s + p.saleReturnBottles - p.purchaseReturnBottles, 0);
  const adjustmentsBottles = productSnapshots.reduce((s, p) => s + p.adjustmentBottles, 0);
  const calculatedClosingBottles = productSnapshots.reduce((s, p) => s + p.calculatedClosingBottles, 0);
  const physicalClosingBottles = productSnapshots.reduce((s, p) => s + p.physicalClosingBottles, 0);
  const varianceBottles = physicalClosingBottles - calculatedClosingBottles;
  const varianceValue = round2(productSnapshots.reduce((s, p) => s + p.varianceValue, 0));
  const stockValuationClosing = round2(productSnapshots.reduce((s, p) => s + p.stockValue, 0));

  cogsTotal = round2(cogsTotal);
  const grossProfit = round2(totalSales - cogsTotal);
  const netProfit = round2(grossProfit - operatingExpensesTotal + varianceValue);

  return {
    id: `preview_${closingDate}`,
    closingNumber: nextDocNumber("CLS", state.dailyClosings.map(c => c.closingNumber)),
    closingDate,
    cutoffTime: state.settings.defaultClosingTime || "22:00",
    status: "finalized",
    productSnapshots,
    openingStockBottles,
    purchaseBottles,
    wholesaleBottles,
    counterBottles,
    returnsNetBottles,
    adjustmentsBottles,
    calculatedClosingBottles,
    physicalClosingBottles,
    varianceBottles,
    varianceValue,
    stockValuationClosing,
    wholesaleSalesTotal,
    counterSalesTotal,
    totalSales,
    cashTotal: round2(cashTotal),
    upiTotal: round2(upiTotal),
    bankTotal: round2(bankTotal),
    cardTotal: round2(cardTotal),
    creditSalesTotal: round2(creditSalesTotal),
    purchaseTotal,
    tcsTotal,
    purchaseExpensesTotal,
    operatingExpensesTotal,
    receivablesTotal,
    payablesTotal,
    cogsTotal,
    grossProfit,
    netProfit,
    notes: "",
    closedBy: "",
    closedAt: nowIso()
  };
}

export interface LiquorReportQuery {
  from?: string;
  to?: string;
  supplierId?: string;
  partyId?: string;
  category?: string;
  brandName?: string;
  sizeMl?: number;
  productId?: string;
  deadStockDays?: number;
}

export interface LiquorReportResult {
  reportKey: string;
  title: string;
  subtitle: string;
  columns: { key: string; label: string; align?: "left" | "right" | "center" }[];
  rows: Record<string, any>[];
  summary: Record<string, any>;
}

export const LIQUOR_REPORT_CATALOG: Array<{ key: string; title: string; group: string; description: string }> = [
  { key: "daily_closing_summary", title: "1. Daily Closing Summary Report", group: "Closing & Cash", description: "Stock, sales, payment modes, expenses, variance & profit by closing date." },
  { key: "daily_counter_sales", title: "2. Daily Counter Sales Summary", group: "Sales", description: "Date & shift-wise counter bottle quantities with Cash/UPI/Bank/Card split." },
  { key: "wholesale_sales", title: "3. Wholesale Sales Report", group: "Wholesale", description: "Wholesale invoices with party, cases+bottles, paid & outstanding balance." },
  { key: "brand_wise_sales", title: "4. Brand-wise Sales Report", group: "Sales Analytics", description: "Aggregated bottle quantities, revenue, COGS & margin per brand." },
  { key: "size_wise_sales", title: "5. Size-wise Sales Report (90ml/180ml/375ml/750ml)", group: "Sales Analytics", description: "Bottle volume breakdown across counter and wholesale channels." },
  { key: "category_wise_sales", title: "6. Category-wise Sales Report", group: "Sales Analytics", description: "Whisky, Beer, Wine, Rum, Vodka, Country Liquor sales & share." },
  { key: "purchase_summary", title: "7. Purchase Summary Report", group: "Purchase", description: "Period summary of purchases, basic cost, TCS, freight, hamali & totals." },
  { key: "purchase_bill_register", title: "8. Purchase Bill Register", group: "Purchase", description: "Detailed register of every purchase invoice with status and payables." },
  { key: "supplier_wise_purchase", title: "9. Supplier-wise Purchase Report", group: "Suppliers", description: "Total bottles, cases, billed value, paid & balance grouped by supplier." },
  { key: "supplier_outstanding", title: "10. Supplier Outstanding / Payable Report", group: "Suppliers", description: "Current payable balances, opening balance & payment terms per supplier." },
  { key: "tcs_report", title: "11. TCS Report (Purchase TCS)", group: "Tax & Expenses", description: "Bill-wise Tax Collected at Source register with treatment classification." },
  { key: "purchase_expense_report", title: "12. Purchase Expense Report (Freight/Hamali/Other)", group: "Tax & Expenses", description: "Freight, hamali, loading/unloading & additional charges by bill & allocation basis." },
  { key: "stock_valuation", title: "13. Current Stock Valuation Report", group: "Inventory", description: "On-hand bottles & cases valued at landed cost vs MRP & counter value." },
  { key: "stock_movement", title: "14. Stock Movement / Ledger Report", group: "Inventory", description: "Complete chronological inward, outward, return & adjustment movement log." },
  { key: "low_stock", title: "15. Low Stock / Reorder Report", group: "Inventory", description: "Active SKUs at or below minimum stock alert threshold with suggested case reorder." },
  { key: "dead_stock", title: "16. Slow Moving / Dead Stock Report", group: "Inventory", description: "SKUs with stock on hand but zero or low sales velocity in selected period." },
  { key: "wholesale_outstanding", title: "17. Wholesale Customer Outstanding / Receivable Report", group: "Wholesale", description: "Current receivable balances, credit limits, and overdue status per buyer." },
  { key: "rate_override_audit", title: "18. Rate Override Audit Report", group: "Compliance & Audit", description: "Every authorized wholesale rate override showing standard rate, applied rate, user & reason." },
  { key: "profit_margin", title: "19. Profit & Margin Report", group: "Financials", description: "Product and channel revenue vs landed COGS, gross margin %, and net profit." }
];

function inDateRange(d: string, from?: string, to?: string): boolean {
  if (!d) return false;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

export function buildLiquorReport(
  db: DatabaseState,
  state: LiquorShopState,
  reportKey: string,
  q: LiquorReportQuery = {}
): LiquorReportResult {
  const from = q.from || "0000-01-01";
  const to = q.to || "9999-12-31";
  const prodMap = new Map(state.products.map(p => [p.id, p]));

  const filterProd = (productId: string, brandName?: string, category?: string, sizeMl?: number) => {
    const prod = prodMap.get(productId);
    const b = brandName || prod?.brandName || "";
    const c = category || prod?.category || "";
    const s = sizeMl || prod?.sizeMl || 0;
    if (q.productId && productId !== q.productId) return false;
    if (q.brandName && b.toLowerCase() !== q.brandName.toLowerCase()) return false;
    if (q.category && c.toLowerCase() !== q.category.toLowerCase()) return false;
    if (q.sizeMl && Number(s) !== Number(q.sizeMl)) return false;
    return true;
  };

  switch (reportKey) {
    case "daily_closing_summary": {
      const rows = state.dailyClosings
        .filter(c => inDateRange(c.closingDate, from, to))
        .sort((a, b) => b.closingDate.localeCompare(a.closingDate))
        .map(c => ({
          closingNumber: c.closingNumber,
          closingDate: c.closingDate,
          cutoffTime: c.cutoffTime,
          status: c.status,
          openingBottles: c.openingStockBottles,
          purchaseBottles: c.purchaseBottles,
          wholesaleBottles: c.wholesaleBottles,
          counterBottles: c.counterBottles,
          calculatedClosingBottles: c.calculatedClosingBottles,
          physicalClosingBottles: c.physicalClosingBottles,
          varianceBottles: c.varianceBottles,
          totalSales: round2(c.totalSales),
          cashTotal: round2(c.cashTotal),
          upiTotal: round2(c.upiTotal),
          bankCardTotal: round2(c.bankTotal + c.cardTotal),
          grossProfit: round2(c.grossProfit),
          netProfit: round2(c.netProfit),
          closedBy: c.closedBy
        }));
      return {
        reportKey,
        title: "Daily Closing Summary Report",
        subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
        columns: [
          { key: "closingNumber", label: "Closing #" },
          { key: "closingDate", label: "Date" },
          { key: "cutoffTime", label: "Cutoff" },
          { key: "status", label: "Status" },
          { key: "openingBottles", label: "Opening (Btl)", align: "right" },
          { key: "purchaseBottles", label: "Inward (Btl)", align: "right" },
          { key: "wholesaleBottles", label: "Wholesale (Btl)", align: "right" },
          { key: "counterBottles", label: "Counter (Btl)", align: "right" },
          { key: "calculatedClosingBottles", label: "Calc Close (Btl)", align: "right" },
          { key: "physicalClosingBottles", label: "Physical (Btl)", align: "right" },
          { key: "varianceBottles", label: "Variance", align: "right" },
          { key: "totalSales", label: "Total Sales (₹)", align: "right" },
          { key: "cashTotal", label: "Cash (₹)", align: "right" },
          { key: "upiTotal", label: "UPI (₹)", align: "right" },
          { key: "grossProfit", label: "Gross Profit (₹)", align: "right" },
          { key: "netProfit", label: "Net Profit (₹)", align: "right" },
          { key: "closedBy", label: "Closed By" }
        ],
        rows,
        summary: {
          closingCount: rows.length,
          finalizedCount: rows.filter(r => r.status === "finalized").length,
          totalSales: round2(rows.filter(r => r.status === "finalized").reduce((s, r) => s + r.totalSales, 0)),
          netProfit: round2(rows.filter(r => r.status === "finalized").reduce((s, r) => s + r.netProfit, 0))
        }
      };
    }

    case "daily_counter_sales": {
      const sales = state.counterSales
        .filter(s => s.status === "posted" && inDateRange(s.saleDate, from, to))
        .sort((a, b) => b.saleDate.localeCompare(a.saleDate));
      const rows = sales.map(s => {
        const filteredItems = s.items.filter(it => filterProd(it.productId, it.brandName, undefined, it.sizeMl));
        const qty = filteredItems.reduce((sum, i) => sum + i.quantityBottles, 0);
        const amt = round2(filteredItems.reduce((sum, i) => sum + i.lineTotal, 0));
        return {
          receiptNumber: s.receiptNumber,
          saleDate: s.saleDate,
          shiftLabel: s.shiftLabel || "Main Shift",
          entryType: s.entryType === "formal_bill" ? "Formal Bill" : "Daily Aggregate",
          customerName: s.customerName || "Counter Walk-in",
          totalBottles: qty,
          cashAmount: round2(s.cashAmount),
          upiAmount: round2(s.upiAmount),
          bankAmount: round2(s.bankAmount),
          cardAmount: round2(s.cardAmount),
          totalAmount: amt,
          createdBy: s.createdBy
        };
      }).filter(r => r.totalBottles > 0);
      return {
        reportKey,
        title: "Daily Counter Sales Summary",
        subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
        columns: [
          { key: "receiptNumber", label: "Receipt #" },
          { key: "saleDate", label: "Date" },
          { key: "shiftLabel", label: "Shift" },
          { key: "entryType", label: "Entry Type" },
          { key: "customerName", label: "Customer" },
          { key: "totalBottles", label: "Bottles", align: "right" },
          { key: "cashAmount", label: "Cash (₹)", align: "right" },
          { key: "upiAmount", label: "UPI (₹)", align: "right" },
          { key: "bankAmount", label: "Bank (₹)", align: "right" },
          { key: "cardAmount", label: "Card (₹)", align: "right" },
          { key: "totalAmount", label: "Total (₹)", align: "right" },
          { key: "createdBy", label: "Entered By" }
        ],
        rows,
        summary: {
          entries: rows.length,
          totalBottles: rows.reduce((s, r) => s + r.totalBottles, 0),
          cashTotal: round2(rows.reduce((s, r) => s + r.cashAmount, 0)),
          upiTotal: round2(rows.reduce((s, r) => s + r.upiAmount, 0)),
          totalSales: round2(rows.reduce((s, r) => s + r.totalAmount, 0))
        }
      };
    }

    case "wholesale_sales": {
      const rows = state.wholesaleSales
        .filter(s => s.status === "posted" && inDateRange(s.saleDate, from, to) && (!q.partyId || s.wholesalePartyId === q.partyId))
        .sort((a, b) => b.saleDate.localeCompare(a.saleDate))
        .map(s => {
          const filtered = s.items.filter(it => filterProd(it.productId, it.brandName, undefined, it.sizeMl));
          const bottles = filtered.reduce((sum, i) => sum + i.totalBottles, 0);
          return {
            billNumber: s.billNumber,
            saleDate: s.saleDate,
            partyName: s.wholesalePartyName,
            totalBottles: bottles,
            subtotal: round2(s.subtotal),
            discountTotal: round2(s.discountTotal),
            taxTotal: round2(s.taxTotal),
            totalAmount: round2(s.totalAmount),
            paidAmount: round2(s.paidAmount),
            outstandingAmount: round2(s.outstandingAmount),
            paymentStatus: s.paymentStatus.toUpperCase(),
            overriddenLines: s.items.filter(i => i.rateOverridden).length
          };
        }).filter(r => r.totalBottles > 0);
      return {
        reportKey,
        title: "Wholesale Sales Report",
        subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
        columns: [
          { key: "billNumber", label: "Bill #" },
          { key: "saleDate", label: "Date" },
          { key: "partyName", label: "Wholesale Party" },
          { key: "totalBottles", label: "Bottles", align: "right" },
          { key: "subtotal", label: "Subtotal (₹)", align: "right" },
          { key: "discountTotal", label: "Discount (₹)", align: "right" },
          { key: "totalAmount", label: "Bill Total (₹)", align: "right" },
          { key: "paidAmount", label: "Paid (₹)", align: "right" },
          { key: "outstandingAmount", label: "Balance (₹)", align: "right" },
          { key: "paymentStatus", label: "Status" }
        ],
        rows,
        summary: {
          billCount: rows.length,
          totalBottles: rows.reduce((s, r) => s + r.totalBottles, 0),
          totalAmount: round2(rows.reduce((s, r) => s + r.totalAmount, 0)),
          paidAmount: round2(rows.reduce((s, r) => s + r.paidAmount, 0)),
          outstandingAmount: round2(rows.reduce((s, r) => s + r.outstandingAmount, 0))
        }
      };
    }

    case "brand_wise_sales":
    case "size_wise_sales":
    case "category_wise_sales": {
      const bucketMap = new Map<string, {
        groupKey: string;
        counterBottles: number;
        wholesaleBottles: number;
        totalBottles: number;
        revenue: number;
        cogs: number;
        grossProfit: number;
      }>();

      const addLine = (
        productId: string,
        brandName: string,
        sizeMl: number,
        channel: "counter" | "wholesale",
        bottles: number,
        revenue: number,
        costSnapshot: number
      ) => {
        const prod = prodMap.get(productId);
        const brand = brandName || prod?.brandName || "Unknown Brand";
        const category = prod?.category || "Other";
        const ml = sizeMl || prod?.sizeMl || 0;
        if (!filterProd(productId, brand, category, ml)) return;

        const key =
          reportKey === "brand_wise_sales"
            ? brand
            : reportKey === "size_wise_sales"
              ? formatSizeLabel(ml)
              : category;

        const cur = bucketMap.get(key) || {
          groupKey: key,
          counterBottles: 0,
          wholesaleBottles: 0,
          totalBottles: 0,
          revenue: 0,
          cogs: 0,
          grossProfit: 0
        };
        if (channel === "counter") cur.counterBottles += bottles;
        else cur.wholesaleBottles += bottles;
        cur.totalBottles += bottles;
        cur.revenue = round2(cur.revenue + revenue);
        cur.cogs = round2(cur.cogs + bottles * costSnapshot);
        cur.grossProfit = round2(cur.revenue - cur.cogs);
        bucketMap.set(key, cur);
      };

      for (const c of state.counterSales) {
        if (c.status !== "posted" || !inDateRange(c.saleDate, from, to)) continue;
        for (const it of c.items) {
          addLine(it.productId, it.brandName, it.sizeMl, "counter", it.quantityBottles, it.lineTotal, it.costPerBottleSnapshot);
        }
      }
      for (const w of state.wholesaleSales) {
        if (w.status !== "posted" || !inDateRange(w.saleDate, from, to)) continue;
        for (const it of w.items) {
          addLine(it.productId, it.brandName, it.sizeMl, "wholesale", it.totalBottles, it.lineTotal, it.costPerBottleSnapshot);
        }
      }

      const rows = Array.from(bucketMap.values())
        .map(r => ({
          ...r,
          marginPercent: r.revenue > 0 ? round2((r.grossProfit / r.revenue) * 100) : 0
        }))
        .sort((a, b) => b.revenue - a.revenue);

      const groupLabel =
        reportKey === "brand_wise_sales" ? "Brand Name" : reportKey === "size_wise_sales" ? "Bottle Size" : "Category";
      const title =
        reportKey === "brand_wise_sales"
          ? "Brand-wise Sales Report"
          : reportKey === "size_wise_sales"
            ? "Size-wise Sales Report"
            : "Category-wise Sales Report";

      return {
        reportKey,
        title,
        subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
        columns: [
          { key: "groupKey", label: groupLabel },
          { key: "counterBottles", label: "Counter (Btl)", align: "right" },
          { key: "wholesaleBottles", label: "Wholesale (Btl)", align: "right" },
          { key: "totalBottles", label: "Total (Btl)", align: "right" },
          { key: "revenue", label: "Sales Value (₹)", align: "right" },
          { key: "cogs", label: "Landed COGS (₹)", align: "right" },
          { key: "grossProfit", label: "Gross Margin (₹)", align: "right" },
          { key: "marginPercent", label: "Margin %", align: "right" }
        ],
        rows,
        summary: {
          groups: rows.length,
          totalBottles: rows.reduce((s, r) => s + r.totalBottles, 0),
          totalRevenue: round2(rows.reduce((s, r) => s + r.revenue, 0)),
          totalProfit: round2(rows.reduce((s, r) => s + r.grossProfit, 0))
        }
      };
    }

    case "purchase_summary":
    case "purchase_bill_register": {
      const purchases = state.purchases
        .filter(p => p.status === "posted" && inDateRange(p.purchaseDate, from, to) && (!q.supplierId || p.supplierId === q.supplierId))
        .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));

      if (reportKey === "purchase_summary") {
        const byMonth = new Map<string, any>();
        for (const p of purchases) {
          const m = p.purchaseDate.slice(0, 7);
          const cur = byMonth.get(m) || {
            period: m,
            billCount: 0,
            totalBottles: 0,
            basicAmount: 0,
            taxTotal: 0,
            tcsAmount: 0,
            expensesTotal: 0,
            totalPurchaseAmount: 0,
            paidAmount: 0,
            outstandingAmount: 0
          };
          cur.billCount += 1;
          cur.totalBottles += p.totalBottles;
          cur.basicAmount = round2(cur.basicAmount + p.basicAmount);
          cur.taxTotal = round2(cur.taxTotal + p.taxTotal);
          cur.tcsAmount = round2(cur.tcsAmount + p.tcsAmount);
          cur.expensesTotal = round2(cur.expensesTotal + p.freightAmount + p.hamaliAmount + p.otherExpenses + p.additionalCharges);
          cur.totalPurchaseAmount = round2(cur.totalPurchaseAmount + p.totalPurchaseAmount);
          cur.paidAmount = round2(cur.paidAmount + p.paidAmount);
          cur.outstandingAmount = round2(cur.outstandingAmount + p.outstandingAmount);
          byMonth.set(m, cur);
        }
        const rows = Array.from(byMonth.values()).sort((a, b) => b.period.localeCompare(a.period));
        return {
          reportKey,
          title: "Purchase Summary Report",
          subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
          columns: [
            { key: "period", label: "Month" },
            { key: "billCount", label: "Bills", align: "right" },
            { key: "totalBottles", label: "Bottles", align: "right" },
            { key: "basicAmount", label: "Basic (₹)", align: "right" },
            { key: "taxTotal", label: "Tax (₹)", align: "right" },
            { key: "tcsAmount", label: "TCS (₹)", align: "right" },
            { key: "expensesTotal", label: "Freight/Hamali (₹)", align: "right" },
            { key: "totalPurchaseAmount", label: "Final Purchase (₹)", align: "right" },
            { key: "outstandingAmount", label: "Payable (₹)", align: "right" }
          ],
          rows,
          summary: {
            totalBills: purchases.length,
            totalBottles: rows.reduce((s, r) => s + r.totalBottles, 0),
            totalPurchaseAmount: round2(rows.reduce((s, r) => s + r.totalPurchaseAmount, 0)),
            tcsTotal: round2(rows.reduce((s, r) => s + r.tcsAmount, 0))
          }
        };
      }

      const rows = purchases.map(p => ({
        purchaseNumber: p.purchaseNumber,
        supplierInvoiceNo: p.supplierInvoiceNo,
        invoiceDate: p.supplierInvoiceDate,
        purchaseDate: p.purchaseDate,
        supplierName: p.supplierName,
        totalBottles: p.totalBottles,
        basicAmount: round2(p.basicAmount),
        tcsAmount: round2(p.tcsAmount),
        otherExpenses: round2(p.freightAmount + p.hamaliAmount + p.otherExpenses + p.additionalCharges),
        totalPurchaseAmount: round2(p.totalPurchaseAmount),
        paidAmount: round2(p.paidAmount),
        outstandingAmount: round2(p.outstandingAmount),
        paymentStatus: p.paymentStatus.toUpperCase()
      }));
      return {
        reportKey,
        title: "Purchase Bill Register",
        subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
        columns: [
          { key: "purchaseNumber", label: "Entry #" },
          { key: "supplierInvoiceNo", label: "Supplier Inv #" },
          { key: "purchaseDate", label: "Purchase Date" },
          { key: "supplierName", label: "Supplier" },
          { key: "totalBottles", label: "Bottles", align: "right" },
          { key: "basicAmount", label: "Basic (₹)", align: "right" },
          { key: "tcsAmount", label: "TCS (₹)", align: "right" },
          { key: "otherExpenses", label: "Expenses (₹)", align: "right" },
          { key: "totalPurchaseAmount", label: "Final Amount (₹)", align: "right" },
          { key: "paidAmount", label: "Paid (₹)", align: "right" },
          { key: "outstandingAmount", label: "Outstanding (₹)", align: "right" },
          { key: "paymentStatus", label: "Status" }
        ],
        rows,
        summary: {
          billCount: rows.length,
          totalBottles: rows.reduce((s, r) => s + r.totalBottles, 0),
          totalPurchaseAmount: round2(rows.reduce((s, r) => s + r.totalPurchaseAmount, 0)),
          outstandingAmount: round2(rows.reduce((s, r) => s + r.outstandingAmount, 0))
        }
      };
    }

    case "supplier_wise_purchase": {
      const map = new Map<string, any>();
      for (const p of state.purchases) {
        if (p.status !== "posted" || !inDateRange(p.purchaseDate, from, to)) continue;
        if (q.supplierId && p.supplierId !== q.supplierId) continue;
        const cur = map.get(p.supplierId) || {
          supplierName: p.supplierName,
          billCount: 0,
          totalBottles: 0,
          basicAmount: 0,
          tcsAmount: 0,
          expenses: 0,
          totalPurchaseAmount: 0,
          paidAmount: 0,
          outstandingAmount: 0
        };
        cur.billCount += 1;
        cur.totalBottles += p.totalBottles;
        cur.basicAmount = round2(cur.basicAmount + p.basicAmount);
        cur.tcsAmount = round2(cur.tcsAmount + p.tcsAmount);
        cur.expenses = round2(cur.expenses + p.freightAmount + p.hamaliAmount + p.otherExpenses + p.additionalCharges);
        cur.totalPurchaseAmount = round2(cur.totalPurchaseAmount + p.totalPurchaseAmount);
        cur.paidAmount = round2(cur.paidAmount + p.paidAmount);
        cur.outstandingAmount = round2(cur.outstandingAmount + p.outstandingAmount);
        map.set(p.supplierId, cur);
      }
      const rows = Array.from(map.values()).sort((a, b) => b.totalPurchaseAmount - a.totalPurchaseAmount);
      return {
        reportKey,
        title: "Supplier-wise Purchase Report",
        subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
        columns: [
          { key: "supplierName", label: "Supplier Name" },
          { key: "billCount", label: "Bills", align: "right" },
          { key: "totalBottles", label: "Bottles", align: "right" },
          { key: "basicAmount", label: "Basic (₹)", align: "right" },
          { key: "tcsAmount", label: "TCS (₹)", align: "right" },
          { key: "expenses", label: "Expenses (₹)", align: "right" },
          { key: "totalPurchaseAmount", label: "Total Purchase (₹)", align: "right" },
          { key: "paidAmount", label: "Paid on Bills (₹)", align: "right" },
          { key: "outstandingAmount", label: "Bill Balance (₹)", align: "right" }
        ],
        rows,
        summary: {
          supplierCount: rows.length,
          totalPurchaseAmount: round2(rows.reduce((s, r) => s + r.totalPurchaseAmount, 0))
        }
      };
    }

    case "supplier_outstanding": {
      const rows = state.suppliers
        .filter(s => !q.supplierId || s.id === q.supplierId)
        .map(sup => {
          const totalPurchased = round2(state.purchases.filter(p => p.supplierId === sup.id && p.status === "posted").reduce((s, p) => s + p.totalPurchaseAmount, 0));
          const totalPayments = round2(state.payments.filter(pay => pay.partyId === sup.id && pay.direction === "pay_supplier").reduce((s, pay) => s + pay.amount, 0));
          return {
            supplierCode: sup.supplierCode,
            name: sup.name,
            mobile: sup.mobile,
            gstin: sup.gstin || "Unregistered",
            paymentTerms: sup.paymentTerms || "-",
            openingBalance: round2(sup.openingBalance),
            totalPurchased,
            totalPayments,
            currentPayable: round2(sup.currentBalance),
            status: sup.isActive ? "Active" : "Inactive"
          };
        })
        .sort((a, b) => b.currentPayable - a.currentPayable);
      return {
        reportKey,
        title: "Supplier Outstanding / Payable Report",
        subtitle: "Current supplier ledger payable snapshot",
        columns: [
          { key: "supplierCode", label: "Code" },
          { key: "name", label: "Supplier Name" },
          { key: "mobile", label: "Mobile" },
          { key: "paymentTerms", label: "Payment Terms" },
          { key: "openingBalance", label: "Opening (₹)", align: "right" },
          { key: "totalPurchased", label: "Billed (₹)", align: "right" },
          { key: "totalPayments", label: "Payments (₹)", align: "right" },
          { key: "currentPayable", label: "Payable Balance (₹)", align: "right" }
        ],
        rows,
        summary: {
          suppliers: rows.length,
          totalPayable: round2(rows.reduce((s, r) => s + Math.max(0, r.currentPayable), 0))
        }
      };
    }

    case "tcs_report": {
      const rows = state.purchases
        .filter(p => p.status === "posted" && inDateRange(p.purchaseDate, from, to) && (p.tcsAmount > 0))
        .sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate))
        .map(p => ({
          purchaseNumber: p.purchaseNumber,
          purchaseDate: p.purchaseDate,
          supplierName: p.supplierName,
          supplierInvoiceNo: p.supplierInvoiceNo,
          basicAmount: round2(p.basicAmount),
          taxTotal: round2(p.taxTotal),
          tcsAmount: round2(p.tcsAmount),
          tcsTreatment: p.tcsIncludedInLandedCost ? "Included in Landed Cost" : "Excluded (Tax Credit / Receivable)",
          totalPurchaseAmount: round2(p.totalPurchaseAmount)
        }));
      return {
        reportKey,
        title: "TCS Report (Purchase TCS)",
        subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
        columns: [
          { key: "purchaseNumber", label: "Entry #" },
          { key: "purchaseDate", label: "Date" },
          { key: "supplierName", label: "Supplier" },
          { key: "supplierInvoiceNo", label: "Invoice #" },
          { key: "basicAmount", label: "Taxable/Basic (₹)", align: "right" },
          { key: "tcsAmount", label: "TCS Amount (₹)", align: "right" },
          { key: "tcsTreatment", label: "Costing Treatment" },
          { key: "totalPurchaseAmount", label: "Bill Total (₹)", align: "right" }
        ],
        rows,
        summary: {
          billCount: rows.length,
          totalTcsAmount: round2(rows.reduce((s, r) => s + r.tcsAmount, 0))
        }
      };
    }

    case "purchase_expense_report": {
      const rows = state.purchases
        .filter(p => p.status === "posted" && inDateRange(p.purchaseDate, from, to))
        .map(p => {
          const totalExpense = round2(p.freightAmount + p.hamaliAmount + p.otherExpenses + p.additionalCharges);
          return {
            purchaseNumber: p.purchaseNumber,
            purchaseDate: p.purchaseDate,
            supplierName: p.supplierName,
            allocationBasis: p.allocationBasis.toUpperCase(),
            freightAmount: round2(p.freightAmount),
            hamaliAmount: round2(p.hamaliAmount),
            otherExpenses: round2(p.otherExpenses),
            additionalCharges: round2(p.additionalCharges),
            totalExpense
          };
        })
        .filter(r => r.totalExpense > 0);
      return {
        reportKey,
        title: "Purchase Expense Report (Freight / Hamali / Loading / Other)",
        subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
        columns: [
          { key: "purchaseNumber", label: "Entry #" },
          { key: "purchaseDate", label: "Date" },
          { key: "supplierName", label: "Supplier" },
          { key: "allocationBasis", label: "Allocation Basis" },
          { key: "freightAmount", label: "Freight (₹)", align: "right" },
          { key: "hamaliAmount", label: "Hamali/Loading (₹)", align: "right" },
          { key: "otherExpenses", label: "Other Exp (₹)", align: "right" },
          { key: "additionalCharges", label: "Additional (₹)", align: "right" },
          { key: "totalExpense", label: "Total Expenses (₹)", align: "right" }
        ],
        rows,
        summary: {
          billCount: rows.length,
          freightTotal: round2(rows.reduce((s, r) => s + r.freightAmount, 0)),
          hamaliTotal: round2(rows.reduce((s, r) => s + r.hamaliAmount, 0)),
          totalExpenses: round2(rows.reduce((s, r) => s + r.totalExpense, 0))
        }
      };
    }

    case "stock_valuation": {
      const rows = state.products
        .filter(p => filterProd(p.id, p.brandName, p.category, p.sizeMl))
        .map(p => {
          const landedVal = round2(p.stockBottles * p.landedCostPerBottle);
          const counterVal = round2(p.stockBottles * p.counterRatePerBottle);
          return {
            brandName: p.brandName,
            productName: p.productName,
            category: p.category,
            sizeLabel: p.sizeLabel,
            bottlesPerCase: p.bottlesPerCase,
            stockFormatted: formatCasesAndBottles(p.stockBottles, p.bottlesPerCase),
            stockBottles: p.stockBottles,
            landedCostPerBottle: round2(p.landedCostPerBottle),
            landedValue: landedVal,
            counterRatePerBottle: round2(p.counterRatePerBottle),
            retailValue: counterVal,
            mrp: round2(p.mrp)
          };
        });
      return {
        reportKey,
        title: "Current Stock Valuation Report",
        subtitle: "Inventory valued at Landed Cost vs Counter Selling Value",
        columns: [
          { key: "brandName", label: "Brand" },
          { key: "productName", label: "Product" },
          { key: "category", label: "Category" },
          { key: "sizeLabel", label: "Size" },
          { key: "stockFormatted", label: "Stock (Cases + Btl)" },
          { key: "stockBottles", label: "Base Qty (Btl)", align: "right" },
          { key: "landedCostPerBottle", label: "Landed Cost/Btl (₹)", align: "right" },
          { key: "landedValue", label: "Landed Value (₹)", align: "right" },
          { key: "retailValue", label: "Retail Value (₹)", align: "right" }
        ],
        rows,
        summary: {
          skuCount: rows.length,
          totalBottles: rows.reduce((s, r) => s + r.stockBottles, 0),
          totalLandedValuation: round2(rows.reduce((s, r) => s + r.landedValue, 0)),
          totalRetailValuation: round2(rows.reduce((s, r) => s + r.retailValue, 0))
        }
      };
    }

    case "stock_movement": {
      const rows = state.stockMovements
        .filter(m => inDateRange(m.movementDate, from, to) && filterProd(m.productId, m.brandName, undefined, m.sizeMl))
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(m => ({
          movementDate: m.movementDate,
          productLabel: `${m.brandName} ${m.productName} (${formatSizeLabel(m.sizeMl)})`,
          movementType: m.movementType.replace(/_/g, " ").toUpperCase(),
          referenceNumber: m.referenceNumber,
          partyName: m.partyName || "-",
          quantityDeltaBottles: m.quantityDeltaBottles,
          balanceAfterBottles: m.balanceAfterBottles,
          unitCostPerBottle: round2(m.unitCostPerBottle),
          reason: m.reason || "-",
          createdBy: m.createdBy
        }));
      return {
        reportKey,
        title: "Stock Movement / Ledger Report",
        subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
        columns: [
          { key: "movementDate", label: "Date" },
          { key: "productLabel", label: "Brand / Product / Size" },
          { key: "movementType", label: "Movement Type" },
          { key: "referenceNumber", label: "Ref #" },
          { key: "partyName", label: "Party / Source" },
          { key: "quantityDeltaBottles", label: "Delta (Btl)", align: "right" },
          { key: "balanceAfterBottles", label: "Closing Bal (Btl)", align: "right" },
          { key: "reason", label: "Reason / Notes" },
          { key: "createdBy", label: "User" }
        ],
        rows,
        summary: {
          movementCount: rows.length,
          netDeltaBottles: rows.reduce((s, r) => s + r.quantityDeltaBottles, 0)
        }
      };
    }

    case "low_stock": {
      const rows = state.products
        .filter(p => p.isActive && p.stockBottles <= p.minStockAlertBottles && filterProd(p.id, p.brandName, p.category, p.sizeMl))
        .map(p => {
          const deficit = Math.max(0, p.minStockAlertBottles - p.stockBottles);
          const suggestedCases = Math.max(1, Math.ceil((deficit + p.bottlesPerCase) / p.bottlesPerCase));
          return {
            brandName: p.brandName,
            productName: p.productName,
            sizeLabel: p.sizeLabel,
            stockBottles: p.stockBottles,
            minStockAlertBottles: p.minStockAlertBottles,
            deficitBottles: deficit,
            suggestedOrderCases: suggestedCases,
            estReorderCost: round2(suggestedCases * p.bottlesPerCase * p.landedCostPerBottle)
          };
        })
        .sort((a, b) => a.stockBottles - b.stockBottles);
      return {
        reportKey,
        title: "Low Stock / Reorder Report",
        subtitle: "Products at or below minimum stock alert threshold",
        columns: [
          { key: "brandName", label: "Brand" },
          { key: "productName", label: "Product" },
          { key: "sizeLabel", label: "Size" },
          { key: "stockBottles", label: "Current (Btl)", align: "right" },
          { key: "minStockAlertBottles", label: "Min Alert (Btl)", align: "right" },
          { key: "deficitBottles", label: "Shortfall", align: "right" },
          { key: "suggestedOrderCases", label: "Suggest Cases", align: "right" },
          { key: "estReorderCost", label: "Est. Cost (₹)", align: "right" }
        ],
        rows,
        summary: {
          lowStockSkuCount: rows.length,
          totalSuggestedCases: rows.reduce((s, r) => s + r.suggestedOrderCases, 0),
          totalEstimatedCost: round2(rows.reduce((s, r) => s + r.estReorderCost, 0))
        }
      };
    }

    case "dead_stock": {
      const salesQtyMap = new Map<string, number>();
      const lastSoldMap = new Map<string, string>();
      for (const c of state.counterSales) {
        if (c.status !== "posted" || !inDateRange(c.saleDate, from, to)) continue;
        for (const it of c.items) {
          salesQtyMap.set(it.productId, (salesQtyMap.get(it.productId) || 0) + it.quantityBottles);
          const prev = lastSoldMap.get(it.productId) || "";
          if (c.saleDate > prev) lastSoldMap.set(it.productId, c.saleDate);
        }
      }
      for (const w of state.wholesaleSales) {
        if (w.status !== "posted" || !inDateRange(w.saleDate, from, to)) continue;
        for (const it of w.items) {
          salesQtyMap.set(it.productId, (salesQtyMap.get(it.productId) || 0) + it.totalBottles);
          const prev = lastSoldMap.get(it.productId) || "";
          if (w.saleDate > prev) lastSoldMap.set(it.productId, w.saleDate);
        }
      }

      const rows = state.products
        .filter(p => p.stockBottles > 0 && filterProd(p.id, p.brandName, p.category, p.sizeMl))
        .map(p => {
          const soldBottles = salesQtyMap.get(p.id) || 0;
          return {
            brandName: p.brandName,
            productName: p.productName,
            sizeLabel: p.sizeLabel,
            stockBottles: p.stockBottles,
            soldBottles,
            lastSoldDate: lastSoldMap.get(p.id) || "No Sales",
            tiedUpCapital: round2(p.stockBottles * p.landedCostPerBottle),
            velocityStatus: soldBottles === 0 ? "Dead Stock (0 Sold)" : soldBottles <= 5 ? "Slow Moving" : "Active"
          };
        })
        .filter(r => r.soldBottles <= 5)
        .sort((a, b) => a.soldBottles - b.soldBottles || b.tiedUpCapital - a.tiedUpCapital);

      return {
        reportKey,
        title: "Slow Moving / Dead Stock Report",
        subtitle: `Products with stock on hand and <= 5 bottles sold (${q.from || "All Time"} to ${q.to || "Today"})`,
        columns: [
          { key: "brandName", label: "Brand" },
          { key: "productName", label: "Product" },
          { key: "sizeLabel", label: "Size" },
          { key: "stockBottles", label: "On Hand (Btl)", align: "right" },
          { key: "soldBottles", label: "Sold (Btl)", align: "right" },
          { key: "lastSoldDate", label: "Last Sold" },
          { key: "tiedUpCapital", label: "Stock Capital (₹)", align: "right" },
          { key: "velocityStatus", label: "Classification" }
        ],
        rows,
        summary: {
          slowDeadSkuCount: rows.length,
          totalTiedUpCapital: round2(rows.reduce((s, r) => s + r.tiedUpCapital, 0))
        }
      };
    }

    case "wholesale_outstanding": {
      const rows = state.wholesaleParties
        .filter(wp => !q.partyId || wp.id === q.partyId)
        .map(wp => {
          const totalBilled = round2(state.wholesaleSales.filter(s => s.wholesalePartyId === wp.id && s.status === "posted").reduce((s, b) => s + b.totalAmount, 0));
          const totalPaid = round2(
            state.wholesaleSales.filter(s => s.wholesalePartyId === wp.id && s.status === "posted").reduce((s, b) => s + b.paidAmount, 0) +
            state.payments.filter(pay => pay.partyId === wp.id && pay.direction === "receive_wholesale").reduce((s, p) => s + p.amount, 0)
          );
          return {
            partyCode: wp.partyCode,
            name: wp.name,
            mobile: wp.mobile,
            creditLimit: round2(wp.creditLimit),
            creditDays: wp.creditDays,
            openingBalance: round2(wp.openingBalance),
            totalBilled,
            totalPaid,
            currentReceivable: round2(wp.currentBalance),
            overLimit: wp.creditLimit > 0 && wp.currentBalance > wp.creditLimit ? "OVER LIMIT" : "OK"
          };
        })
        .sort((a, b) => b.currentReceivable - a.currentReceivable);
      return {
        reportKey,
        title: "Wholesale Customer Outstanding / Receivable Report",
        subtitle: "Current wholesale debtor balances and credit limits",
        columns: [
          { key: "partyCode", label: "Code" },
          { key: "name", label: "Wholesale Party" },
          { key: "mobile", label: "Mobile" },
          { key: "creditLimit", label: "Credit Limit (₹)", align: "right" },
          { key: "openingBalance", label: "Opening (₹)", align: "right" },
          { key: "totalBilled", label: "Total Billed (₹)", align: "right" },
          { key: "currentReceivable", label: "Receivable (₹)", align: "right" },
          { key: "overLimit", label: "Credit Status" }
        ],
        rows,
        summary: {
          partyCount: rows.length,
          totalReceivable: round2(rows.reduce((s, r) => s + Math.max(0, r.currentReceivable), 0))
        }
      };
    }

    case "rate_override_audit": {
      const rows = state.rateOverrides
        .filter(ro => inDateRange(ro.saleDate, from, to) && (!q.partyId || ro.wholesalePartyId === q.partyId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(ro => ({
          billNumber: ro.billNumber,
          saleDate: ro.saleDate,
          wholesalePartyName: ro.wholesalePartyName,
          productLabel: ro.productLabel,
          expectedRatePerBottle: round2(ro.expectedRatePerBottle),
          appliedRatePerBottle: round2(ro.appliedRatePerBottle),
          diffPerBottle: round2(ro.appliedRatePerBottle - ro.expectedRatePerBottle),
          overrideSource: ro.overrideSource === "party_rate_card" ? "Party Rate Card" : "Master Rate",
          reason: ro.reason,
          authorizedBy: ro.authorizedBy
        }));
      return {
        reportKey,
        title: "Rate Override Audit Report",
        subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
        columns: [
          { key: "billNumber", label: "Bill #" },
          { key: "saleDate", label: "Date" },
          { key: "wholesalePartyName", label: "Wholesale Party" },
          { key: "productLabel", label: "Product / Size" },
          { key: "expectedRatePerBottle", label: "Expected/Btl (₹)", align: "right" },
          { key: "appliedRatePerBottle", label: "Applied/Btl (₹)", align: "right" },
          { key: "diffPerBottle", label: "Variance/Btl (₹)", align: "right" },
          { key: "reason", label: "Override Reason" },
          { key: "authorizedBy", label: "Authorized By" }
        ],
        rows,
        summary: {
          overrideCount: rows.length
        }
      };
    }

    case "profit_margin": {
      const skuMap = new Map<string, any>();
      const addMarginLine = (productId: string, brandName: string, productName: string, sizeMl: number, bottles: number, salesValue: number, costPerBottle: number) => {
        if (!filterProd(productId, brandName, undefined, sizeMl)) return;
        const cur = skuMap.get(productId) || {
          productLabel: `${brandName} ${productName} (${formatSizeLabel(sizeMl)})`,
          soldBottles: 0,
          salesValue: 0,
          cogsTotal: 0,
          grossProfit: 0
        };
        cur.soldBottles += bottles;
        cur.salesValue = round2(cur.salesValue + salesValue);
        cur.cogsTotal = round2(cur.cogsTotal + bottles * costPerBottle);
        cur.grossProfit = round2(cur.salesValue - cur.cogsTotal);
        skuMap.set(productId, cur);
      };

      for (const c of state.counterSales) {
        if (c.status !== "posted" || !inDateRange(c.saleDate, from, to)) continue;
        for (const it of c.items) {
          addMarginLine(it.productId, it.brandName, it.productName, it.sizeMl, it.quantityBottles, it.lineTotal, it.costPerBottleSnapshot);
        }
      }
      for (const w of state.wholesaleSales) {
        if (w.status !== "posted" || !inDateRange(w.saleDate, from, to)) continue;
        for (const it of w.items) {
          addMarginLine(it.productId, it.brandName, it.productName, it.sizeMl, it.totalBottles, it.lineTotal, it.costPerBottleSnapshot);
        }
      }

      const opExpenses = round2(
        (db.transactions || [])
          .filter(t => t.type === "expense" && inDateRange(t.date, from, to))
          .reduce((s, t) => s + (Number(t.amount) || 0), 0)
      );
      const rows = Array.from(skuMap.values())
        .map(r => ({
          ...r,
          marginPercent: r.salesValue > 0 ? round2((r.grossProfit / r.salesValue) * 100) : 0
        }))
        .sort((a, b) => b.grossProfit - a.grossProfit);

      const totalSales = round2(rows.reduce((s, r) => s + r.salesValue, 0));
      const totalCogs = round2(rows.reduce((s, r) => s + r.cogsTotal, 0));
      const grossProfit = round2(totalSales - totalCogs);
      const netProfit = round2(grossProfit - opExpenses);

      return {
        reportKey,
        title: "Profit & Margin Report",
        subtitle: `Period: ${q.from || "Start"} to ${q.to || "Latest"}`,
        columns: [
          { key: "productLabel", label: "Product / Size" },
          { key: "soldBottles", label: "Sold (Btl)", align: "right" },
          { key: "salesValue", label: "Sales Revenue (₹)", align: "right" },
          { key: "cogsTotal", label: "Landed COGS (₹)", align: "right" },
          { key: "grossProfit", label: "Gross Profit (₹)", align: "right" },
          { key: "marginPercent", label: "Margin %", align: "right" }
        ],
        rows,
        summary: {
          totalSales,
          totalCogs,
          grossProfit,
          operatingExpenses: opExpenses,
          netProfit,
          overallMarginPercent: totalSales > 0 ? round2((grossProfit / totalSales) * 100) : 0
        }
      };
    }

    default:
      throw new LiquorValidationError(`Unsupported report key: ${reportKey}`, 400);
  }
}

export function reportToCsv(report: LiquorReportResult): string {
  const esc = (val: unknown) => {
    const s = String(val ?? "");
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const header = report.columns.map(c => esc(c.label)).join(",");
  const body = report.rows.map(r => report.columns.map(c => esc(r[c.key])).join(",")).join("\n");
  return `${header}\n${body}\n`;
}
