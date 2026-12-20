/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import {
  LayoutDashboard,
  Users,
  PackageCheck,
  FileSpreadsheet,
  ReceiptIndianRupee,
  Settings,
  AlertTriangle,
  Building2,
  Building,
  RefreshCw,
  Coins,
  ShieldCheck,
  Truck,
  FileText,
  Utensils,
  UtensilsCrossed,
  Tag,
  Wrench,
  X,
  Film,
  Wine,
  ClipboardList,
  Percent,
  Package,
  Sliders,
  ShoppingBag,
  ArrowLeftRight,
  Clock,
  BarChart3
} from "lucide-react";
import { BusinessProfile } from "../types.js";
import { APP_VERSION } from "../version";

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  business: BusinessProfile;
  lowStockCount: number;
  unpaidCount: number;
  pendingChallansCount?: number;
  pendingQuotationsCount?: number;
  onResetDb: () => void;
  isOpen: boolean;
  onClose: () => void;
  sessionRole?: string;
  sessionPermissions?: any;
  onOpenDemoVideo?: () => void;
}

export default function Sidebar({
  activeTab,
  setActiveTab,
  business,
  lowStockCount,
  unpaidCount,
  pendingChallansCount,
  pendingQuotationsCount,
  onResetDb,
  isOpen,
  onClose,
  sessionRole,
  sessionPermissions,
  onOpenDemoVideo
}: SidebarProps) {
  const [runtimeVersion, setRuntimeVersion] = React.useState<string>(APP_VERSION);

  React.useEffect(() => {
    const electronAPI = (window as any).electronAPI;
    if (electronAPI?.getVersion) {
      electronAPI.getVersion().then((v: string) => {
        if (v) setRuntimeVersion(v);
      }).catch(() => {});
    } else {
      fetch("/api/version").then(r => r.json()).then(d => {
        if (d?.version) setRuntimeVersion(d.version);
      }).catch(() => {});
    }
  }, []);

  const isLiquorShop = business?.businessType === "liquor_shop";

  const menuItems: Array<{ id: string; permKey?: string; label: string; icon: any; badge: number }> = isLiquorShop
    ? [
        { id: "liquor_dashboard", permKey: "dashboard", label: "Dashboard", icon: LayoutDashboard, badge: 0 },
        { id: "liquor_products", permKey: "items", label: "Products / Brand Master", icon: Wine, badge: lowStockCount },
        { id: "liquor_suppliers", permKey: "parties", label: "Suppliers", icon: Truck, badge: 0 },
        { id: "liquor_purchase_entry", permKey: "purchases", label: "Purchase", icon: Building2, badge: 0 },
        { id: "liquor_purchase_bills", permKey: "purchases", label: "Purchase Bills", icon: ClipboardList, badge: 0 },
        { id: "liquor_expenses_tcs", permKey: "purchases", label: "Purchase Expenses & TCS", icon: Percent, badge: 0 },
        { id: "liquor_stock", permKey: "items", label: "Stock Management", icon: Package, badge: 0 },
        { id: "liquor_wholesale_parties", permKey: "parties", label: "Wholesale Parties", icon: Users, badge: unpaidCount },
        { id: "liquor_wholesale_rates", permKey: "liquor_rate_cards", label: "Wholesale Rates", icon: Sliders, badge: 0 },
        { id: "liquor_wholesale_sales", permKey: "sales", label: "Wholesale Sales", icon: FileText, badge: 0 },
        { id: "liquor_counter_sales", permKey: "sales", label: "Counter Sales", icon: ShoppingBag, badge: 0 },
        { id: "liquor_sales_bills", permKey: "sales", label: "Sales Bills", icon: ReceiptIndianRupee, badge: 0 },
        { id: "liquor_stock_ledger", permKey: "items", label: "Stock Ledger", icon: ArrowLeftRight, badge: 0 },
        { id: "liquor_daily_closing", permKey: "liquor_daily_closing", label: "Daily Closing", icon: Clock, badge: 0 },
        { id: "liquor_reports", permKey: "reports", label: "Reports", icon: BarChart3, badge: 0 },
        ...(sessionRole === "owner" || sessionRole === "admin" || sessionRole === "manager"
          ? [{ id: "access_control", permKey: "access_control", label: "User Access", icon: ShieldCheck, badge: 0 }]
          : []),
        { id: "liquor_settings", permKey: "settings", label: "Settings", icon: Settings, badge: 0 }
      ]
    : [
        { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, badge: 0 },
        { id: "parties", label: "Parties", icon: Users, badge: unpaidCount },
        {
          id: "items",
          label: business?.businessType === "restaurant" ? (sessionRole === "waiter" ? "Menu Card" : "Menu Items") : "Items & Stock",
          icon: business?.businessType === "restaurant" ? Utensils : PackageCheck,
          badge: sessionRole === "waiter" ? 0 : lowStockCount
        },
        ...((business?.businessType === 'restaurant' || activeTab === 'tables') ? [
          { id: "tables", label: "Restaurant Tables", icon: UtensilsCrossed, badge: 0 }
        ] : []),
        ...((business?.businessType === 'service_center' || activeTab === 'service_centre') ? [
          { id: "service_centre", label: "Job Cards & Repairs", icon: Wrench, badge: 0 }
        ] : []),
        { id: "sales", label: "Sales & POS", icon: ReceiptIndianRupee, badge: 0 },
        { id: "godowns", label: "Godowns & Stock", icon: Building, badge: 0 },
        { id: "quotations", label: "Quotations", icon: FileText, badge: pendingQuotationsCount || 0 },
        { id: "challans", label: "Delivery Challans", icon: Truck, badge: pendingChallansCount || 0 },
        { id: "purchases", label: "Purchase Bills", icon: Building2, badge: 0 },
        { id: "offers", label: "Offers & Schemes", icon: Tag, badge: 0 },
        { id: "transactions", label: "Income & Expenses", icon: Coins, badge: 0 },
        { id: "reports", label: "Reports & GST", icon: FileSpreadsheet, badge: 0 },
        ...(sessionRole === "owner" || sessionRole === "admin" || sessionRole === "manager"
          ? [{ id: "access_control", label: "User Access", icon: ShieldCheck, badge: 0 }]
          : []),
        { id: "settings", label: "Settings", icon: Settings, badge: 0 }
      ];

  // Filter menu items dynamically according to fine-grained view permissions
  const filteredMenuItems = menuItems.filter(item => {
    if (!sessionPermissions) return true;
    const permLookup = item.permKey || item.id;
    const block = sessionPermissions[permLookup];
    if (block && typeof block === "object") {
      return block.view !== false;
    }
    return true;
  });

  // Derive business initials for beautiful custom avatar
  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map(word => word[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "BP";
  };

  return (
    <>
      {/* Mobile background overlay */}
      {isOpen && (
        <div
          id="v-sidebar-overlay"
          onClick={onClose}
          className="fixed inset-0 bg-slate-950/60 z-25 lg:hidden transition-opacity print:hidden"
        />
      )}

      <div
        id="v-sidebar"
        className={`w-68 bg-emerald-950 text-emerald-100 border-r border-emerald-900 flex flex-col h-screen fixed top-0 left-0 z-30 print:hidden select-none transition-transform duration-300 lg:translate-x-0 ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        
        {/* Brand logo & Profile summary */}
        <div id="v-sidebar-header" className="p-5 border-b border-emerald-900 flex items-center justify-between bg-emerald-950">
          <div className="flex items-center space-x-3 min-w-0 flex-1">
            {business.logoUrl ? (
              <img
                id="sidebar-business-logo"
                src={business.logoUrl}
                referrerPolicy="no-referrer"
                alt="Business Logo"
                className="w-10 h-10 rounded-xl object-contain bg-white p-1 shadow-md ring-2 ring-emerald-500/20 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center font-bold text-slate-900 text-lg shadow-md ring-2 ring-emerald-500/20 shrink-0">
                {getInitials(business.name)}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-bold text-slate-50 truncate tracking-wide">
                {business.name || "My Business"}
              </h2>
              <div className="flex items-center space-x-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                <span className="text-[10px] font-mono tracking-widest text-emerald-400 truncate">
                  {isLiquorShop
                    ? (business.exciseLicenseNo ? `EXCISE: ${business.exciseLicenseNo}` : "LIQUOR SHOP MODE")
                    : (business.gstin ? "GSTIN ACTIVE" : "GST COMPLIANT")}
                </span>
              </div>
            </div>
          </div>

          {/* Close button for mobile screens */}
          <button
            id="v-sidebar-close-btn"
            onClick={onClose}
            className="lg:hidden p-1.5 hover:bg-emerald-900 rounded-lg text-emerald-300 hover:text-white transition cursor-pointer ml-2"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation menu items */}
        <nav id="v-sidebar-menu" className="flex-1 min-h-0 p-3 space-y-1 overflow-y-auto">
          {filteredMenuItems.map(item => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                id={`sidebar-${item.id}-btn`}
                key={item.id}
                onClick={() => {
                  if (item.id === "demo_video") {
                    onOpenDemoVideo?.();
                    onClose();
                  } else {
                    setActiveTab(item.id);
                    onClose();
                  }
                }}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl transition duration-155 ease-out select-none group font-medium ${
                  isActive
                    ? "bg-emerald-600 text-white shadow-md shadow-emerald-900/40"
                    : "text-emerald-300 hover:bg-emerald-900/40 hover:text-emerald-50"
                }`}
              >
                <div className="flex items-center space-x-3.5">
                  <Icon className={`w-5 h-5 transition-transform duration-200 group-hover:scale-105 ${isActive ? "text-white" : "text-emerald-300 group-hover:text-emerald-50"}`} />
                  <span className="text-sm tracking-wide">{item.label}</span>
                </div>
                
                {/* Dynamic notification badge */}
                {item.badge > 0 && (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold flex items-center justify-center ${
                    isActive 
                      ? "bg-emerald-950/40 text-white" 
                      : item.id === "items" 
                          ? "bg-amber-500/20 text-amber-400" 
                          : "bg-rose-500/20 text-rose-450"
                  }`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Brand version info */}
        <div id="v-sidebar-footer" className="p-4 border-t border-emerald-900 bg-emerald-950/40 text-center">
          <span className="text-[9px] text-emerald-400 font-mono tracking-wide">Billing On Hand v{runtimeVersion}</span>
        </div>

      </div>
    </>
  );
}
