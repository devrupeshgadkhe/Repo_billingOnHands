/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface ThermalPrintConfig {
  paperWidth: '58mm' | '80mm';
  templatePreset: 'retail_standard' | 'supermarket_compact' | 'medical_batch' | 'restaurant_kot' | 'minimal';
  fontFamily: 'monospace' | 'sans-serif';
  fontSize: 'small' | 'medium' | 'large';
  language: 'mr' | 'en' | 'bilingual';
  
  // Header Section
  showLogo: boolean;
  logoHeight: number; // 40, 60, 80 px
  headerGreeting: string; // e.g. "WELCOME" or "THANK YOU FOR SHOPPING WITH US"
  showBusinessName: boolean;
  businessNameSize: 'normal' | 'large' | 'huge';
  showAddress: boolean;
  showPhone: boolean;
  showEmail: boolean;
  showGstin: boolean;
  showFssai: boolean;
  showDrugLicense: boolean;
  customHeaderNote?: string;

  // Invoice & Customer Info
  showBillNo: boolean;
  showDate: boolean;
  showTime: boolean;
  showCashierName: boolean;
  showCustomerName: boolean;
  showCustomerPhone: boolean;
  showCustomerAddress: boolean;
  showCustomerGstin: boolean;
  showPreviousBalance: boolean;
  showTotalBalance: boolean;

  // Item Table
  showItemIndex: boolean;
  showHsn: boolean;
  showBatch: boolean;
  showExpiry: boolean;
  showRate: boolean;
  showDiscount: boolean;
  showGstPercent: boolean;
  wrapItemName: boolean;
  itemSpacing: 'compact' | 'comfortable';

  // Totals & Tax Section
  showTaxBreakdown: boolean;
  showSavingsBanner: boolean;
  showPaymentMode: boolean;
  showCashTendered: boolean;
  showChangeReturned: boolean;

  // Footer & Payment Section
  showUpiQrCode: boolean;
  upiId?: string;
  upiMerchantName?: string;
  showBankDetails: boolean;
  bankName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  bankBranch?: string;
  showTerms: boolean;
  termsAndConditions: string;
  footerNote: string;
  showBarcode: boolean;
  showLoyaltyPoints?: boolean;
  cutterFeedLines: number;
}

export interface LoyaltyConfig {
  enabled: boolean;
  pointsPer100Rupees: number; // e.g. 1 point earned per ₹100 spent
  redemptionRate: number; // Value of 1 point in ₹ (e.g. ₹1)
  minPointsToRedeem: number; // Minimum balance needed to redeem (e.g. 10 or 50)
  maxRedemptionPercentage: number; // Max percentage of invoice that can be covered by points (e.g. 50%)
  expiryDays?: number; // Validity period in days (e.g. 365, 0/undefined = no expiry)
}

export type SchemeType = 'loyalty_points' | 'instant_discount' | 'cashback' | 'bogo' | 'slab_discount' | 'all_active' | 'none';

export interface InstantDiscountScheme {
  enabled: boolean;
  discountType: 'percentage' | 'flat';
  discountValue: number;
  minBillAmount: number;
  maxDiscountAmount?: number;
  autoApply: boolean;
}

export interface CashbackScheme {
  enabled: boolean;
  cashbackPercent: number;
  minBillAmount: number;
  maxCashbackPerBill: number;
  autoCreditToKhata: boolean;
}

export interface BogoScheme {
  enabled: boolean;
  defaultBuyQty: number;
  defaultFreeQty: number;
  appliesToAllItems: boolean;
  targetCategory?: string;
}

export interface SlabDiscountRule {
  minAmount: number;
  discountType: 'percentage' | 'flat';
  discountValue: number;
}

export interface SlabDiscountScheme {
  enabled: boolean;
  slabs: SlabDiscountRule[];
}

export interface StoreSchemeConfig {
  activeSchemeType: SchemeType;
  enabled: boolean;
  loyalty: LoyaltyConfig;
  instantDiscount: InstantDiscountScheme;
  cashback: CashbackScheme;
  bogo: BogoScheme;
  slabDiscount: SlabDiscountScheme;
}

export interface ScheduledEmailConfig {
  enabled: boolean;
  recipientEmail: string; // Primary store owner email
  ccEmails?: string; // Comma-separated CC emails
  senderName?: string; // e.g. "Billing On Hand Store Reports"
  scheduledTime: string; // e.g. "21:00" for 9:00 PM
  reportSections: {
    salesSummary: boolean;
    paymentModes: boolean;
    profitAndMargins: boolean;
    taxSummary: boolean;
    topSellingItems: boolean;
    lowStockAlerts: boolean;
    nearExpiryAlerts: boolean;
    customerKhata: boolean;
    loyaltySummary: boolean;
  };
  smtpConfig?: {
    service?: string; // 'gmail' | 'outlook' | 'custom'
    host?: string;
    port?: number;
    secure?: boolean;
    user?: string;
    pass?: string;
  };
  lastSentDate?: string; // YYYY-MM-DD
  lastSentAt?: string; // Timestamp
  lastSendStatus?: 'success' | 'failed' | 'idle';
  lastSendError?: string;
}

export interface BusinessProfile {
  name: string;
  gstin: string;
  address: string;
  state: string;
  phone: string;
  email: string;
  city?: string;
  pincode?: string;
  signatureText: string;
  businessType?: 'kirana' | 'krishi_seva' | 'garment' | 'medical' | 'wine_shop' | 'liquor_shop' | 'restaurant' | 'electronics' | 'mall' | 'service_center' | 'general';
  operationMode?: 'retail' | 'wholesale' | 'both';
  drugLicenseNo?: string;
  fertilizerLicenseNo?: string;
  seedLicenseNo?: string;
  pesticideLicenseNo?: string;
  fssaiNo?: string;
  exciseLicenseNo?: string;
  logoUrl?: string; // base64 or source url of local store logo
  bankName?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  bankBranch?: string;
  upiId?: string;
  upiMerchantName?: string;
  showUpiQrCode?: boolean;
  showBankDetails?: boolean;
  thermalConfig?: ThermalPrintConfig;
  loyaltyConfig?: LoyaltyConfig;
  schemeConfig?: StoreSchemeConfig;
  scheduledEmailConfig?: ScheduledEmailConfig;
  defaultBillingMode?: 'gst' | 'non_gst';
  defaultGstSlab?: number; // 0 for Non-GST / Exempt, or standard GST percentage (5, 12, 18, 28)
  kitchenStationsConfig?: KitchenStationConfig[];
  allowLanWaiterAccess?: boolean;
  restaurantServiceChargePercent?: number;
  restaurantPackagingCharge?: number;
  restaurantDeliveryCharge?: number;
}

export interface KitchenStationConfig {
  id: string;
  name: string;
  printerName?: string;
  paperWidth?: '58mm' | '80mm';
  enabled?: boolean;
}

export type ItemRole = 'menu_dish' | 'purchase_item' | 'direct_sell';

export interface ItemBatch {
  id: string;
  batchNumber: string;
  expiryDate: string; // YYYY-MM or YYYY-MM-DD
  mfgDate?: string; // YYYY-MM or YYYY-MM-DD
  purchasePrice?: number;
  salePrice?: number;
  mrp?: number;
  quantity: number;
}

export interface Item {
  id: string;
  name: string;
  hsn: string;
  purchasePrice: number;
  salePrice: number; // Retail Sale Price
  mrp?: number; // Maximum Retail Price
  wholesalePrice?: number; // Wholesale / Trade Price
  minWholesaleQty?: number; // Minimum Quantity for Wholesale (MOQ)
  boxPackingRatio?: number; // e.g. 1 Box/Bag = X PCS/KGS/LTR
  boxUnit?: string; // "BOX", "BAG", "CASE", "CARTON"
  category?: string;
  brand?: string;
  stockQuantity: number;
  minStockAlert: number;
  gstRate: number; // e.g., 0, 0.25, 3, 5, 12, 18, 28, or custom decimal
  unit: string; // "PCS", "KGS", "BOX", "LIR", "MTR", etc.
  barcodes?: string[];
  barcodeEntries?: BarcodeEntry[];
  batchNumber?: string; // Active/Default batch number (e.g. "B-2026/09")
  expiryDate?: string; // Active/Default expiry date (YYYY-MM-DD or YYYY-MM)
  mfgDate?: string; // Manufacturing date
  batches?: ItemBatch[]; // Multi-batch inventory tracking
  godownStock?: Record<string, number>; // Godown-wise stock breakdown (godownId -> qty)
  // Optional Restaurant & Cafe Menu Fields (reusing existing items table)
  dietaryType?: 'veg' | 'non_veg' | 'egg' | 'beverage';
  halfPrice?: number;
  kitchenStation?: string;
  shortCode?: string;
  isAvailable?: boolean;
  trackStock?: boolean;
  itemRole?: ItemRole;
}

export interface LoyaltyLedgerEntry {
  id: string;
  date: string; // YYYY-MM-DD
  invoiceId?: string;
  invoiceNumber?: string;
  type: 'EARNED' | 'REDEEMED' | 'ADJUSTMENT' | 'EXPIRED';
  points: number; // positive or negative
  balanceAfter: number;
  description: string;
}

export interface Party {
  id: string;
  name: string;
  type: 'customer' | 'supplier';
  phone: string;
  email: string;
  address: string;
  state: string;
  gstin: string;
  initialBalance: number; // positive = we receive/pay, negative = other way
  currentBalance: number;
  creditLimit?: number; // Maximum Credit Limit in ₹
  creditDays?: number; // Payment terms in days (e.g. 15, 30 days)
  loyaltyPoints?: number; // Current active points balance
  totalPointsEarned?: number; // Lifetime earned
  totalPointsRedeemed?: number; // Lifetime redeemed
  loyaltyLedger?: LoyaltyLedgerEntry[];
}

export interface OfferScheme {
  id: string;
  title: string;
  type: 'buy_x_get_y' | 'percentage_discount' | 'flat_discount' | 'bill_slab_discount' | 'cashback';
  targetType: 'all' | 'category' | 'brand' | 'item';
  targetValue?: string; // Brand name, Category name, or Item Name/ID
  buyQuantity?: number;
  freeQuantity?: number;
  freeItemId?: string;
  freeItemName?: string;
  discountPercent?: number;
  discountAmount?: number;
  cashbackPercent?: number;
  cashbackAmount?: number;
  maxCashbackAmount?: number;
  minBillAmount?: number;
  minItemQty?: number;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  isActive: boolean;
  notes?: string;
}

export interface InvoiceItem {
  itemId: string;
  itemName: string;
  hsn: string;
  quantity: number;
  unit?: string;
  price: number;
  discount?: number; // Flat discount amount for this line item
  batchNumber?: string; // Batch number for pharmaceutical/FMCG compliance
  expiryDate?: string; // Expiry date (YYYY-MM-DD or YYYY-MM)
  mfgDate?: string;
  gstRate: number;
  amountBeforeTax: number;
  taxAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  portionLabel?: 'Full' | 'Half';
  trackStock?: boolean;
  itemRole?: ItemRole;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  date: string; // YYYY-MM-DD
  partyId: string;
  partyName: string;
  partyGstin: string;
  type: 'sale' | 'purchase' | 'sale_return' | 'purchase_return';
  items: InvoiceItem[];
  subtotal: number;
  taxAmount: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  extraCharges?: { title: string; amount: number }[]; // Custom multiple extra charges
  totalAmount: number;
  paymentType: 'cash' | 'bank' | 'unpaid';
  paidAmount: number;
  remainingAmount: number;
  pointsRedeemed?: number; // Number of loyalty points redeemed
  pointsDiscount?: number; // Discount in ₹ given for redeemed points
  pointsEarned?: number; // Loyalty points awarded for this invoice
  schemeDiscount?: number; // Instant or slab discount applied in ₹
  schemeTypeApplied?: string; // e.g. 'instant_discount' | 'slab_discount' | 'bogo' | 'loyalty'
  cashbackEarned?: number; // Cashback in ₹ credited to customer ledger/wallet
  bogoFreeItems?: Array<{ itemName: string; quantity: number }>; // Free promotional items awarded
  notes: string;
  originalInvoiceNumber?: string;
  sourceChallanId?: string;
  sourceChallanNumber?: string;
  sourceQuotationId?: string;
  sourceQuotationNumber?: string;
  isNonGst?: boolean; // True if created in Non-GST / Cash Memo / Bill of Supply mode
  billingMode?: 'gst' | 'non_gst';
  tableId?: string;
  tableNumber?: string;
  orderType?: 'dine_in' | 'takeaway' | 'delivery';
  waiterName?: string;
  waiterUsername?: string;
}

export type QuotationStatus = 'draft' | 'sent' | 'accepted' | 'converted' | 'rejected' | 'expired';

export interface QuotationItem {
  itemId: string;
  itemName: string;
  hsn: string;
  quantity: number;
  unit: string;
  price: number;
  discount?: number;
  gstRate: number;
  amountBeforeTax: number;
  taxAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
}

export interface Quotation {
  id: string;
  quotationNumber: string;
  date: string; // YYYY-MM-DD
  validUntil: string; // YYYY-MM-DD
  partyId: string;
  partyName: string;
  partyGstin: string;
  partyPhone?: string;
  partyEmail?: string;
  partyAddress?: string;
  partyState?: string;
  items: QuotationItem[];
  subtotal: number;
  taxAmount: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  extraCharges?: { title: string; amount: number }[];
  discountAmount?: number;
  totalAmount: number;
  status: QuotationStatus;
  convertedInvoiceId?: string;
  convertedInvoiceNumber?: string;
  termsAndConditions?: string;
  notes?: string;
}

export type ChallanPurpose =
  | 'dispatch'
  | 'approval'
  | 'job_work'
  | 'branch_transfer'
  | 'exhibition'
  | 'other';

export interface DeliveryChallanItem {
  itemId: string;
  itemName: string;
  hsn: string;
  quantity: number;
  unit: string;
  price: number;
  gstRate: number;
  amountBeforeTax: number;
  taxAmount: number;
  totalAmount: number;
}

export interface DeliveryChallan {
  id: string;
  challanNumber: string;
  date: string; // YYYY-MM-DD
  partyId: string;
  partyName: string;
  partyGstin: string;
  purpose: ChallanPurpose;
  items: DeliveryChallanItem[];

  // Weights & Packaging
  grossWeight?: number;
  netWeight?: number;
  weightUnit?: string; // "KGS", "TON", "QUINTAL", etc.
  weightSlipNo?: string;
  packageCount?: string; // e.g. "10 Bags", "4 Boxes"

  // Transport & Vehicle details
  vehicleNumber?: string;
  transporterName?: string;
  driverName?: string;
  driverPhone?: string;
  lrNumber?: string; // Lorry Receipt / Bilty No
  ewayBillNumber?: string;
  dispatchFrom?: string;
  shipTo?: string;

  // Hamali (Labour/Loading) & Freight Charges
  hamaliCharge?: number;
  hamaliStatus?: 'paid_by_us' | 'to_pay_by_party' | 'not_applicable';
  freightCharge?: number;
  freightStatus?: 'paid_by_us' | 'to_pay_by_party' | 'not_applicable';

  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  status: 'pending' | 'converted' | 'cancelled';
  convertedInvoiceId?: string;
  convertedInvoiceNumber?: string;
  notes?: string;
}

export interface ModulePermissions {
  view: boolean;
  create: boolean;
  update: boolean;
  delete: boolean;
}

export interface Godown {
  id: string;
  name: string;
  address?: string;
  managerName?: string;
  phone?: string;
  isDefault?: boolean;
  notes?: string;
  createdAt?: string;
}

export interface StockTransferItem {
  itemId: string;
  itemName: string;
  hsn?: string;
  quantity: number;
  unit: string;
  batchNumber?: string;
  expiryDate?: string;
  purchasePrice?: number;
}

export interface StockTransferVoucher {
  id: string;
  voucherNumber: string;
  date: string; // YYYY-MM-DD
  sourceGodownId: string;
  sourceGodownName: string;
  destGodownId: string;
  destGodownName: string;
  items: StockTransferItem[];
  totalQuantity: number;
  driverName?: string;
  vehicleNumber?: string;
  notes?: string;
  status: 'completed' | 'cancelled';
  createdAt: string;
}

export interface UserPermissions {
  dashboard: ModulePermissions;
  parties: ModulePermissions;
  items: ModulePermissions;
  tables?: ModulePermissions;
  godowns?: ModulePermissions;
  offers?: ModulePermissions;
  quotations?: ModulePermissions;
  sales: ModulePermissions;
  purchases: ModulePermissions;
  challans?: ModulePermissions;
  transactions: ModulePermissions;
  reports: ModulePermissions;
  access_control: ModulePermissions;
  settings: ModulePermissions;
  liquor_rate_cards?: ModulePermissions;
  liquor_daily_closing?: ModulePermissions;
}

export interface UserAccount {
  username: string;
  passwordHash: string;
  name: string;
  role: string;
  permissions?: UserPermissions;
}

export interface MiscTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  type: 'expense' | 'income';
  category: string; // "Rent", "Salary", "Tea & Snacks", "Electricity", "Other Income", etc
  amount: number;
  paymentType: 'cash' | 'bank';
  notes: string;
}

export interface TableRunningOrderItem {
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

export interface SentKotItemSnapshot {
  key: string;
  itemId: string;
  itemName: string;
  portionLabel?: 'Full' | 'Half';
  quantity: number;
  kitchenStation?: string;
}

export interface TableKotLogEntry {
  kotNumber: string;
  printedAt: string;
  kitchenStation?: string;
  printerName?: string;
  waiterName?: string;
  itemCount: number;
  summary: string;
}

export interface RestaurantTableOrderDraft {
  invoiceNumber?: string;
  invoiceDate?: string;
  selectedPartyId?: string;
  partySearchText?: string;
  partyName?: string;
  partyGstin?: string;
  notes?: string;
  paymentType?: 'cash' | 'bank' | 'unpaid';
  paidAmount?: number;
  cashTendered?: number;
  customPaidAmount?: boolean;
  billingMode?: 'gst' | 'non_gst';
  transactionType?: 'sale' | 'purchase' | 'sale_return' | 'purchase_return';
  originalInvoiceNumber?: string;
  sourceChallanId?: string;
  sourceChallanNumber?: string;
  sourceQuotationId?: string;
  sourceQuotationNumber?: string;
  orderType?: 'dine_in' | 'takeaway' | 'delivery';
}

export interface RestaurantTable {
  id: string;
  tableNumber: string;
  section?: string;
  capacity: number;
  status: 'available' | 'occupied' | 'reserved' | 'cleaning';
  currentOrderId?: string;
  /** Stable bill number retained while this table's running order remains active. */
  currentOrderInvoiceNumber?: string;
  /** Invoice and customer form state for the unsettled table bill. */
  currentOrderDraft?: RestaurantTableOrderDraft;
  /** Legacy table snapshots retained for backward-compatible cart recovery. */
  currentOrderItems?: any[];
  currentOrderExtraCharges?: Array<{ title: string; amount: number }>;
  currentOrderNotes?: string;
  currentOrderUpdatedAt?: string;
  currentOrderTotal?: number;
  runningItemsSummary?: string;
  runningItems?: TableRunningOrderItem[];
  runningExtraCharges?: Array<{ title: string; amount: number }>;
  runningNotes?: string;
  runningBillingMode?: 'gst' | 'non_gst';
  runningPartyId?: string;
  runningPartyName?: string;
  runningOrderUpdatedAt?: string;
  runningWaiterName?: string;
  runningWaiterUsername?: string;
  sentKotItems?: SentKotItemSnapshot[];
  kotHistory?: TableKotLogEntry[];
}

export interface KitchenStockIssue {
  id: string;
  date: string; // YYYY-MM-DD
  itemId: string;
  itemName: string;
  unit: string;
  quantity: number;
  kitchenStation: string;
  issuedBy?: string;
  notes?: string;
  createdAt?: string;
}

export interface ServiceJobLine {
  lineType: 'service' | 'part' | 'labour' | 'other';
  itemId?: string | null;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
}

export interface ServiceJobCard {
  id: string;
  jobNumber: string;
  customerPartyId?: string | null;
  customerName: string;
  customerPhone: string;
  serviceCategory: string;
  assetType: string;
  assetBrand?: string;
  assetModel?: string;
  assetIdentifier?: string; // Serial / IMEI / Reg No
  complaint: string;
  diagnosis?: string;
  workPerformed?: string;
  technicianName?: string;
  status: 'received' | 'inspection' | 'awaiting_approval' | 'approved' | 'in_progress' | 'on_hold' | 'ready' | 'delivered' | 'cancelled';
  estimateAmount: number;
  finalAmount: number;
  advanceAmount: number;
  warrantyDays: number;
  warrantyTerms?: string;
  expectedAt?: string | null;
  invoiceId?: string | null;
  invoiceNumberSnapshot?: string;
  internalNotes?: string;
  lines: ServiceJobLine[];
  createdAt: string;
}

export type LiquorTaxKind = "vat" | "gst" | "tcs" | "excise" | "other";
export type LiquorTaxTransaction = "purchase" | "wholesale_sale" | "counter_sale";

export interface LiquorTaxRule {
  id: string;
  name: string;
  kind: LiquorTaxKind;
  ratePercent: number;
  productTypes: string[];
  appliesTo: LiquorTaxTransaction[];
  effectiveFrom: string;
  effectiveTo?: string;
  enabled: boolean;
  /** Tax is already included in the displayed price/MRP and must not be added again. */
  priceInclusive: boolean;
  /** Whether this component is collected from or charged to the counterparty. */
  collectFromBuyer: boolean;
}

export interface LiquorSettings {
  taxRules: LiquorTaxRule[];
  exciseLicenseNo: string;
  defaultClosingTime: string; // HH:mm, defaults to "22:00"
  expenseAllocationBasis: 'quantity' | 'value' | 'equal';
  tcsIncludedInLandedCost: boolean;
  allowNegativeCounterStock: boolean;
  allowNegativeWholesaleStock: boolean;
  defaultPurchaseUnit: 'case' | 'bottle';
  defaultSalesUnit: 'case' | 'bottle';
  requireReasonForRateOverride: boolean;
  requireReasonForClosingReopen: boolean;
}

export interface LiquorProduct {
  id: string;
  brandName: string;
  productName: string;
  category: string; // Whisky, Beer, Wine, Vodka, Rum, Gin, Brandy, Country Liquor, Mixers
  productType: string; // IMFL, FL, Beer, Wine, Country Liquor, RTD, Non-Alcoholic
  sizeMl: number; // e.g. 90, 180, 375, 750, 1000
  sizeLabel: string; // e.g. "90 ml", "180 ml", "375 ml", "750 ml"
  bottlesPerCase: number; // >= 1
  purchaseUnit: 'case' | 'bottle';
  salesUnit: 'case' | 'bottle';
  bottleBarcode?: string;
  caseBarcode?: string;
  openingStockBottles: number;
  stockBottles: number; // Single internal base unit = bottle
  minStockAlertBottles: number;
  purchasePricePerBottle: number;
  landedCostPerBottle: number;
  mrp: number;
  wholesaleRatePerBottle: number;
  wholesaleRatePerCase: number;
  counterRatePerBottle: number;
  hsnCode?: string;
  gstRate?: number;
  isActive: boolean;
  hasTransactions?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LiquorSupplier {
  id: string;
  supplierCode: string;
  name: string;
  contactPerson: string;
  mobile: string;
  address: string;
  state: string;
  gstin: string;
  openingBalance: number;
  currentBalance: number; // positive = payable to supplier
  paymentTerms: string;
  notes: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LiquorPurchaseTaxComponent {
  ruleId: string;
  name: string;
  kind: LiquorTaxKind;
  ratePercent: number;
  taxableBase: number;
  amount: number;
  taxCreditable: boolean;
  priceInclusive: boolean;
  collectFromBuyer: boolean;
}

export interface LiquorPurchaseItem {
  productId: string;
  brandName: string;
  productName: string;
  sizeMl: number;
  sizeLabel: string;
  bottlesPerCase: number;
  cases: number;
  looseBottles: number;
  totalBottles: number;
  rateUnit: 'case' | 'bottle';
  purchaseRate: number;
  effectiveBottleRate: number;
  discountAmount: number;
  taxPercent: number;
  taxAmount: number;
  taxCreditable: boolean;
  taxComponents?: LiquorPurchaseTaxComponent[];
  basicAmount: number;
  allocatedExpense: number;
  allocatedTcs: number;
  landedCostTotal: number;
  landedCostPerBottle: number;
  lineTotal: number;
}

export interface LiquorPurchase {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  supplierName: string;
  supplierInvoiceNo: string;
  supplierInvoiceDate: string; // YYYY-MM-DD
  purchaseDate: string; // YYYY-MM-DD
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
  allocationBasis: 'quantity' | 'value' | 'equal';
  tcsIncludedInLandedCost: boolean;
  totalPurchaseAmount: number;
  paymentStatus: 'paid' | 'partial' | 'unpaid';
  paymentMode: 'cash' | 'upi' | 'bank' | 'card' | 'credit';
  paidAmount: number;
  outstandingAmount: number;
  notes: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
  status: 'posted' | 'cancelled';
  createdBy: string;
  createdAt: string;
  updatedBy?: string;
  updatedAt?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  cancelReason?: string;
}

export interface LiquorWholesaleParty {
  id: string;
  partyCode: string;
  name: string;
  contactPerson: string;
  mobile: string;
  address: string;
  state: string;
  gstin: string;
  licenseNo?: string;
  openingBalance: number;
  currentBalance: number; // positive = receivable from party
  creditLimit: number;
  creditDays: number;
  notes: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LiquorRateCard {
  id: string;
  wholesalePartyId: string;
  wholesalePartyName: string;
  productId: string;
  brandName: string;
  productName: string;
  sizeMl: number;
  bottlesPerCase: number;
  bottleRate: number;
  caseRate: number;
  minQtyBottles: number;
  effectiveFrom: string;
  notes: string;
  updatedBy: string;
  updatedAt: string;
}

export interface LiquorRateOverrideLog {
  id: string;
  saleId: string;
  billNumber: string;
  saleDate: string;
  wholesalePartyId: string;
  wholesalePartyName: string;
  productId: string;
  productLabel: string;
  expectedRatePerBottle: number;
  appliedRatePerBottle: number;
  overrideSource: 'party_rate_card' | 'master_wholesale_rate';
  reason: string;
  authorizedBy: string;
  createdAt: string;
}

export interface LiquorWholesaleSaleItem {
  productId: string;
  brandName: string;
  productName: string;
  sizeMl: number;
  sizeLabel: string;
  bottlesPerCase: number;
  cases: number;
  looseBottles: number;
  totalBottles: number;
  rateUnit: 'case' | 'bottle';
  standardRatePerBottle: number;
  appliedRatePerBottle: number;
  rateOverridden: boolean;
  overrideReason?: string;
  discountAmount: number;
  taxPercent: number;
  taxAmount: number;
  costPerBottleSnapshot: number;
  lineTotal: number;
}

export interface LiquorWholesaleSale {
  id: string;
  billNumber: string;
  saleDate: string; // YYYY-MM-DD
  wholesalePartyId: string;
  wholesalePartyName: string;
  partyGstin?: string;
  items: LiquorWholesaleSaleItem[];
  totalBottles: number;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  otherCharges: number;
  totalAmount: number;
  paymentStatus: 'paid' | 'partial' | 'unpaid';
  paymentMode: 'cash' | 'upi' | 'bank' | 'card' | 'credit';
  paidAmount: number;
  outstandingAmount: number;
  notes: string;
  status: 'posted' | 'cancelled';
  createdBy: string;
  createdAt: string;
  cancelledBy?: string;
  cancelledAt?: string;
  cancelReason?: string;
}

export interface LiquorCounterSaleItem {
  productId: string;
  brandName: string;
  productName: string;
  sizeMl: number;
  sizeLabel: string;
  bottlesPerCase: number;
  quantityBottles: number;
  ratePerBottle: number;
  discountAmount: number;
  costPerBottleSnapshot: number;
  lineTotal: number;
}

export interface LiquorCounterSale {
  id: string;
  receiptNumber: string;
  saleDate: string; // YYYY-MM-DD
  shiftLabel: string;
  entryType: 'daily_aggregate' | 'formal_bill';
  customerName?: string;
  customerMobile?: string;
  items: LiquorCounterSaleItem[];
  totalBottles: number;
  subtotal: number;
  discountTotal: number;
  totalAmount: number;
  cashAmount: number;
  upiAmount: number;
  bankAmount: number;
  cardAmount: number;
  notes: string;
  status: 'posted' | 'cancelled';
  createdBy: string;
  createdAt: string;
  cancelledBy?: string;
  cancelledAt?: string;
  cancelReason?: string;
}

export type LiquorStockMovementType =
  | 'opening'
  | 'purchase'
  | 'purchase_edit'
  | 'purchase_cancel'
  | 'wholesale_sale'
  | 'wholesale_cancel'
  | 'counter_sale'
  | 'counter_cancel'
  | 'sale_return'
  | 'purchase_return'
  | 'adjustment'
  | 'breakage';

export interface LiquorStockMovement {
  id: string;
  movementDate: string; // YYYY-MM-DD
  productId: string;
  brandName: string;
  productName: string;
  sizeMl: number;
  bottlesPerCase: number;
  movementType: LiquorStockMovementType;
  quantityDeltaBottles: number;
  balanceAfterBottles: number;
  unitCostPerBottle: number;
  referenceType: string;
  referenceId: string;
  referenceNumber: string;
  partyName?: string;
  reason?: string;
  createdBy: string;
  createdAt: string;
}

export interface LiquorReturnItem {
  productId: string;
  brandName: string;
  productName: string;
  sizeMl: number;
  bottlesPerCase: number;
  quantityBottles: number;
  ratePerBottle: number;
  lineTotal: number;
}

export interface LiquorReturn {
  id: string;
  returnNumber: string;
  returnType: 'sale_return' | 'purchase_return';
  returnDate: string; // YYYY-MM-DD
  originalReferenceId: string;
  originalReferenceNumber: string;
  partyId?: string;
  partyName: string;
  items: LiquorReturnItem[];
  totalBottles: number;
  totalAmount: number;
  settlementMode: 'adjust_ledger' | 'cash' | 'upi' | 'bank';
  reason: string;
  status: 'posted';
  createdBy: string;
  createdAt: string;
}

export interface LiquorPayment {
  id: string;
  paymentNumber: string;
  direction: 'receive_wholesale' | 'pay_supplier';
  paymentDate: string; // YYYY-MM-DD
  partyId: string;
  partyName: string;
  billId?: string;
  billNumber?: string;
  amount: number;
  paymentMode: 'cash' | 'upi' | 'bank' | 'card';
  referenceNo?: string;
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface LiquorClosingProductSnapshot {
  productId: string;
  brandName: string;
  productName: string;
  sizeMl: number;
  sizeLabel: string;
  bottlesPerCase: number;
  openingBottles: number;
  purchaseBottles: number;
  saleReturnBottles: number;
  wholesaleBottles: number;
  counterBottles: number;
  purchaseReturnBottles: number;
  adjustmentBottles: number;
  calculatedClosingBottles: number;
  physicalClosingBottles: number;
  varianceBottles: number;
  landedCostPerBottle: number;
  stockValue: number;
  varianceValue: number;
}

export interface LiquorDailyClosing {
  id: string;
  closingNumber: string;
  closingDate: string; // YYYY-MM-DD
  cutoffTime: string; // HH:mm
  status: 'finalized' | 'reversed';
  productSnapshots: LiquorClosingProductSnapshot[];
  openingStockBottles: number;
  purchaseBottles: number;
  wholesaleBottles: number;
  counterBottles: number;
  returnsNetBottles: number;
  adjustmentsBottles: number;
  calculatedClosingBottles: number;
  physicalClosingBottles: number;
  varianceBottles: number;
  varianceValue: number;
  stockValuationClosing: number;
  wholesaleSalesTotal: number;
  counterSalesTotal: number;
  totalSales: number;
  cashTotal: number;
  upiTotal: number;
  bankTotal: number;
  cardTotal: number;
  creditSalesTotal: number;
  purchaseTotal: number;
  tcsTotal: number;
  purchaseExpensesTotal: number;
  operatingExpensesTotal: number;
  receivablesTotal: number;
  payablesTotal: number;
  cogsTotal: number;
  grossProfit: number;
  netProfit: number;
  notes: string;
  closedBy: string;
  closedAt: string;
  reopenedBy?: string;
  reopenedAt?: string;
  reopenReason?: string;
}

export interface LiquorAuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  referenceNumber?: string;
  summary: string;
  reason?: string;
  details?: Record<string, any>;
  actorUsername: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export interface LiquorShopState {
  settings: LiquorSettings;
  products: LiquorProduct[];
  suppliers: LiquorSupplier[];
  purchases: LiquorPurchase[];
  wholesaleParties: LiquorWholesaleParty[];
  rateCards: LiquorRateCard[];
  rateOverrides: LiquorRateOverrideLog[];
  wholesaleSales: LiquorWholesaleSale[];
  counterSales: LiquorCounterSale[];
  stockMovements: LiquorStockMovement[];
  returns: LiquorReturn[];
  payments: LiquorPayment[];
  dailyClosings: LiquorDailyClosing[];
  auditLogs: LiquorAuditLog[];
}

export interface InstallStatus {
  businessModeLocked: boolean;
  businessType: BusinessProfile['businessType'] | null;
  installedAt?: string;
  installedVersion?: string;
  hasExistingData?: boolean;
}

export interface DatabaseState {
  business: BusinessProfile;
  items: Item[];
  parties: Party[];
  invoices: Invoice[];
  godowns?: Godown[];
  stockTransfers?: StockTransferVoucher[];
  offers?: OfferScheme[];
  challans?: DeliveryChallan[];
  quotations?: Quotation[];
  users?: UserAccount[];
  transactions: MiscTransaction[];
  tables?: RestaurantTable[];
  kitchenConsumptions?: KitchenStockIssue[];
  serviceJobs?: ServiceJobCard[];
  liquorShop?: LiquorShopState;
  installStatus?: InstallStatus;
}

export interface BarcodeEntry {
  code: string;
  type?: 'custom' | 'manufacturer' | 'pack' | 'variant';
  label?: string;
  isPrimary?: boolean;
}

export interface BusinessTypeOption {
  id: 'kirana' | 'krishi_seva' | 'garment' | 'medical' | 'wine_shop' | 'liquor_shop' | 'restaurant' | 'electronics' | 'mall' | 'service_center' | 'general';
  label: string;
  desc: string;
}

export const BUSINESS_TYPES: BusinessTypeOption[] = [
  { id: "kirana", label: "Kirana & Grocery Provisions", desc: "Pantry items, loose & packed grocery foods, weighing scale integration, and multi-tier pricing." },
  { id: "krishi_seva", label: "Krishi Seva Kendra (Agri Inputs & Fertilizer)", desc: "Fertilizer, seed & pesticide licenses, farmer details, batch/lot tracking, brand schemes." },
  { id: "medical", label: "Medical Store & Pharmacy", desc: "Drug License (D.L.), batch number, expiry alerts, strip-to-tablet dispensing, Schedule H1 registers." },
  { id: "liquor_shop", label: "Liquor Shop / Wine Shop (Complete Operations)", desc: "Brand/size SKUs, case+bottle stock & landed cost, TCS & purchase expenses, wholesale rate cards, counter sales, daily 10 PM closing & 19 reports." },
  { id: "wine_shop", label: "Wine Shop & Liquor Store (Classic POS)", desc: "Bottle sizing (180ml, 375ml, 750ml), case-to-bottle conversion, classic POS layout." },
  { id: "restaurant", label: "Restaurant, Cafe & Food Services", desc: "Table layouts, dine-in vs takeaway, Kitchen Order Tickets (KOT), veg/non-veg food modifiers." },
  { id: "garment", label: "Garments, Textiles & Footwear", desc: "Size, color, brand, article design codes, fashion matrix barcodes." },
  { id: "electronics", label: "Electronics & Hardware", desc: "Serial & IMEI numbers, warranty tracking, tech components, high-value invoicing." },
  { id: "mall", label: "Supermarket & Departmental Store", desc: "High-speed multi-counter barcode scanning, section billing, loose & packed catalogs." },
  { id: "service_center", label: "Service Centre & Repair Shop", desc: "Job cards, repair tracking, spare parts & labour billing, warranty tracking, and technician assignment." },
  { id: "general", label: "General Retail & Wholesale Trade", desc: "Flexible point-of-sale, wholesale & retail dual pricing, custom stock units." }
];

export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry"
];

export const TAX_RATES = [0, 0.1, 0.25, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];

export const UNITS = ["PCS", "KGS", "BOX", "MTR", "LTR", "BAG", "NOS", "SET"];

export const RESTAURANT_UNITS = ["PLATE", "BOWL", "CUP", "GLASS", "BTL", "PORTION", "THALI", "PCS"];

export const RESTAURANT_CATEGORIES = [
  "Starters",
  "Main Course",
  "Breads",
  "Rice & Biryani",
  "South Indian",
  "Chinese",
  "Fast Food & Snacks",
  "Beverages",
  "Desserts",
  "Thali & Combos"
];

export const KITCHEN_STATIONS = [
  "Indian Kitchen",
  "Tandoor",
  "Chinese Wok",
  "South Indian",
  "Cafe / Beverage",
  "Bakery / Desserts",
  "Counter / Packaged"
];
