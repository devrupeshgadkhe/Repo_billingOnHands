/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Digital Munimji Floating Assistant & Interactive Drawer
 * Dedicated 3D Munimji Avatar, Multilingual (मराठी | हिंदी | English),
 * 100% Electron-safe, and zero technical exposure.
 */

import React, { useState, useEffect, useRef } from "react";
import {
  Mic,
  MicOff,
  Send,
  X,
  Volume2,
  VolumeX,
  Receipt,
  Tag,
  CheckCircle2,
  TrendingDown,
  RefreshCw,
  Package,
  Search,
  AlertTriangle,
  Maximize2,
  Minimize2,
  ExternalLink,
  Camera,
  Upload,
  UtensilsCrossed
} from "lucide-react";
const munimji3DAvatar = "/munimji-3d.jpg";
import {
  sendMunimjiCommand,
  executeMunimjiAction,
  MunimjiResponse,
  MunimjiDisplayCard
} from "../services/munimjiClient";
import { DatabaseState, Invoice, RestaurantTable } from "../types";
import CameraScannerModal from "./CameraScannerModal.js";

export type MunimjiLang = "mr" | "hi" | "en";

interface ChatMessage {
  id: string;
  sender: "user" | "munimji";
  text: string;
  timestamp: string;
  cards?: MunimjiDisplayCard[];
  actionPayload?: any;
  isAudio?: boolean;
}

interface MunimjiDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
  dbState: DatabaseState | null;
  onRefreshDb: () => Promise<void>;
  onApplyBillToEditor?: (billData: any) => void;
  onOpenInvoice?: (invoice: Invoice) => void;
  onNavigateTab?: (tab: string) => void;
  onOpenTablePOS?: (table: RestaurantTable) => void;
}

// Multilingual UI Translations (Marathi, Hindi, English)
const TRANSLATIONS: Record<MunimjiLang, {
  title: string;
  subtitle: string;
  statusOnline: string;
  floatingHint: string;
  floatingBtn: string;
  shortcutHint: string;
  welcomeMsg: string;
  inputPlaceholder: string;
  listeningNotice: string;
  speakingNotice: string;
  processing: string;
  speechVoiceLang: string;
  userLabel: string;
  userSpokenLabel: string;
  munimjiLabel: string;
  chips: Array<{ label: string; query: string }>;
  retail: string;
  wholesale: string;
  costPrice: string;
  bottomLine: string;
  floorNotice: string;
  margin: string;
  forBulk: string;
  stock: string;
  customer: string;
  cash: string;
  credit: string;
  totalAmount: string;
  applyToBill: string;
  directSavePrint: string;
  cheapestOption: string;
  itemCol: string;
  qtyCol: string;
  rateCol: string;
  totalCol: string;
}> = {
  mr: {
    title: "डिजिटल मुनीमजी",
    subtitle: "स्मार्ट व्हॉइस, भाव सल्लागार & बिझनेस गाईड",
    statusOnline: "हजर आहेत",
    floatingHint: "मुनीमजी हजर आहेत (Alt+M)",
    floatingBtn: "मुनीमजी",
    shortcutHint: "💡 शॉर्टकट: Alt + M ने मुनीमजी उघडा किंवा बंद करा",
    welcomeMsg: "राम राम मालक! मी तुमचा 'डिजिटल मुनीमजी'. सांगा काय सेवा करू? तुम्ही बोलून बिल बनवू शकता, वस्तूंचा चिल्लर-ठोक भाव विचारू शकता, किंवा स्वस्त सप्लायर शोधू शकता!",
    inputPlaceholder: "येथे लिहा किंवा माईक दाबून बोला...",
    listeningNotice: "ऐकत आहे... (बोलणे संपल्यावर लाल बटण दाबा)",
    speakingNotice: "तुम्ही बोलत रहा, मुनीमजी थेट ऐकत आहेत...",
    processing: "मुनीमजी हिशोब करत आहेत...",
    speechVoiceLang: "mr-IN",
    userLabel: "तुम्ही",
    userSpokenLabel: "🎙️ तुमचे बोलणे",
    munimjiLabel: "मुनीमजी",
    chips: [
      { label: "📦 सर्व प्रॉडक्टची यादी", query: "आपल्या दुकानातील सर्व प्रॉडक्टची लिस्ट दाखव" },
      { label: "⭐ लॉयल्टी पॉईंट्स तपासा", query: "ग्राहकांचे लॉयल्टी पॉईंट्स तपासा आणि दाखवा" },
      { label: "🚚 ई-वे बिल / E-Invoice", query: "ई-वे बिल आणि E-Invoice जनरेटर उघडा" },
      { label: "💡 साखरेचा काय भाव आहे?", query: "साखरेचा काय भाव आहे आणि चिल्लर काय देऊ?" },
      { label: "🧾 नवीन विक्री बिल बनवा", query: "राजेशला २ नग साखरेचे बिल बनव रोख" },
      { label: "⚖️ स्वस्त सप्लायर कोण?", query: "फॉर्च्युन तेल कोणाकडून स्वस्त पडेल? सप्लायर तुलना कर" },
      { label: "🔍 कुठे पाणी मुरतंय?", query: "दुकानात कुठे पाणी मुरतंय? उधारी आणि डेड स्टॉक रिपोर्ट दे" },
      { label: "🩺 सिस्टीम टेस्ट करा", query: "सॉफ्टवेअरमधील बिलिंग आणि जीएसटी कॅल्क्युलेशन टेस्ट कर" }
    ],
    retail: "चिल्लर विक्री (Retail)",
    wholesale: "ठोक विक्री (Wholesale)",
    costPrice: "आपली खरेदी किंमत:",
    bottomLine: "किमान मर्यादा:",
    floorNotice: "* ग्राहकाने कितीही घासाघीस केली तरी किमान मर्यादेच्या खाली विकू नका.",
    margin: "किमान नफा:",
    forBulk: "मोठ्या प्रमाणासाठी",
    stock: "स्टॉक:",
    customer: "ग्राहक / पार्टी:",
    cash: "रोख (Cash)",
    credit: "उधारी (Credit)",
    totalAmount: "एकूण रक्कम:",
    applyToBill: "पावतीमध्ये भरा",
    directSavePrint: "थेट सेव्ह & प्रिंट",
    cheapestOption: "स्वस्त पर्याय उपलब्ध",
    itemCol: "वस्तू",
    qtyCol: "प्रमाण",
    rateCol: "दर",
    totalCol: "एकूण"
  },
  hi: {
    title: "डिजिटल मुनीमजी",
    subtitle: "स्मार्ट वॉयस, भाव सलाहकार & व्यापार गाइड",
    statusOnline: "उपस्थित हैं",
    floatingHint: "मुनीमजी उपस्थित हैं (Alt+M)",
    floatingBtn: "मुनीमजी",
    shortcutHint: "💡 शॉर्टकट: Alt + M से मुनीमजी खोलें या बंद करें",
    welcomeMsg: "नमस्ते सेठजी! मैं आपका 'डिजिटल मुनीमजी' हूँ। बताइए क्या सेवा करूँ? आप बोलकर बिल बना सकते हैं, सामान का खुदरा-थोक भाव पूछ सकते हैं, या सस्ता सप्लायर खोज सकते हैं!",
    inputPlaceholder: "यहाँ लिखें या माइक दबाकर बोलें...",
    listeningNotice: "सुन रहा हूँ... (बोलना पूरा होने पर लाल बटन दबाएं)",
    speakingNotice: "आप बोलते रहें, मुनीमजी सीधे सुन रहे हैं...",
    processing: "मुनीमजी हिसाब कर रहे हैं...",
    speechVoiceLang: "hi-IN",
    userLabel: "आप",
    userSpokenLabel: "🎙️ आपकी आवाज़",
    munimjiLabel: "मुनीमजी",
    chips: [
      { label: "📦 सभी सामान की लिस्ट", query: "दुकान के सभी प्रोडक्ट्स की लिस्ट दिखाओ" },
      { label: "⭐ लॉयल्टी पॉइंट्स चेक करें", query: "ग्राहक के लॉयल्टी पॉइंट्स चेक करें" },
      { label: "🚚 ई-वे बिल / E-Invoice", query: "ई-वे बिल और E-Invoice जनरेटर खोलें" },
      { label: "💡 शक्कर का क्या भाव है?", query: "शक्कर का क्या भाव है और खुदरा क्या बेचूं?" },
      { label: "🧾 नया बिक्री बिल बनाएं", query: "राजेश को 2 बोरी शक्कर का नकद बिल बनाओ" },
      { label: "⚖️ सस्ता सप्लायर कौन है?", query: "फॉर्च्यून तेल किससे सस्ता मिलेगा? सप्लायर तुलना करें" },
      { label: "🔍 नुकसान कहाँ है?", query: "व्यापार में नुकसान कहाँ है? उधारी और डेड स्टॉक रिपोर्ट दें" },
      { label: "🩺 सिस्टम टेस्ट करें", query: "सॉफ्टवेयर में बिलिंग और जीएसटी कैलकुलेशन टेस्ट करें" }
    ],
    retail: "खुदरा बिक्री (Retail)",
    wholesale: "थोक बिक्री (Wholesale)",
    costPrice: "हमारी खरीद कीमत:",
    bottomLine: "न्यूनतम सीमा:",
    floorNotice: "* ग्राहक से मोलभाव होने पर भी न्यूनतम सीमा से नीचे न बेचें।",
    margin: "न्यूनतम मुनाफा:",
    forBulk: "थोक मात्रा के लिए",
    stock: "स्टॉक:",
    customer: "ग्राहक / पार्टी:",
    cash: "नकद (Cash)",
    credit: "उधारी (Credit)",
    totalAmount: "कुल रकम:",
    applyToBill: "बिल में भरें",
    directSavePrint: "सीधे सेव व प्रिंट",
    cheapestOption: "सस्ता विकल्प उपलब्ध",
    itemCol: "सामान",
    qtyCol: "मात्रा",
    rateCol: "दर",
    totalCol: "कुल"
  },
  en: {
    title: "Digital Munimji",
    subtitle: "Smart Voice Assistant & Business Advisor",
    statusOnline: "Online & Ready",
    floatingHint: "Munimji is Online (Alt+M)",
    floatingBtn: "Munimji",
    shortcutHint: "💡 Shortcut: Press Alt + M to toggle Digital Munimji",
    welcomeMsg: "Namaste! I am your 'Digital Munimji'. How can I assist your business? You can dictate bills, ask for wholesale or retail prices, check business leaks, or compare suppliers!",
    inputPlaceholder: "Type command or press mic to speak...",
    listeningNotice: "Listening... (Click red mic when done speaking)",
    speakingNotice: "Speak clearly, Munimji is listening directly...",
    processing: "Munimji is processing calculation...",
    speechVoiceLang: "en-IN",
    userLabel: "You",
    userSpokenLabel: "🎙️ Voice Command",
    munimjiLabel: "Munimji",
    chips: [
      { label: "📦 Show Product List", query: "Show all products and stock list in the store" },
      { label: "⭐ Check Loyalty Points", query: "Check customer loyalty points and ledger" },
      { label: "🚚 E-Way Bill / E-Invoice", query: "Open E-Way Bill & E-Invoice Generator" },
      { label: "💡 Sugar price check", query: "What is the price of sugar and retail rate?" },
      { label: "🧾 Create Sales Bill", query: "Create cash sales bill for Rajesh with 2 boxes copper cable" },
      { label: "⚖️ Cheapest supplier", query: "Which supplier gives the cheapest oil? Compare suppliers" },
      { label: "🔍 Business leaks", query: "Where is the business leaking? Show overdue credit and dead stock" },
      { label: "🩺 Run System Test", query: "Test software billing and GST calculation module" }
    ],
    retail: "Retail Price",
    wholesale: "Wholesale Price",
    costPrice: "Cost / Purchase Price:",
    bottomLine: "Floor Price:",
    floorNotice: "* Never sell below the floor price during negotiations to avoid losses.",
    margin: "Profit Margin:",
    forBulk: "For bulk orders",
    stock: "Stock:",
    customer: "Customer / Party:",
    cash: "Cash Sale",
    credit: "Credit Sale",
    totalAmount: "Total Amount:",
    applyToBill: "Apply to Bill",
    directSavePrint: "Direct Save & Print",
    cheapestOption: "Best Deal Available",
    itemCol: "Item",
    qtyCol: "Qty",
    rateCol: "Rate",
    totalCol: "Total"
  }
};

interface MunimjiProductListCardProps {
  card: MunimjiDisplayCard;
  language: MunimjiLang;
  onApplyBillToEditor?: (billData: any) => void;
  onCloseDrawer: () => void;
  onNavigateTab?: (tab: string) => void;
  onSendTextQuery: (text: string) => void;
}

const MunimjiProductListCard: React.FC<MunimjiProductListCardProps> = ({
  card,
  language,
  onApplyBillToEditor,
  onCloseDrawer,
  onNavigateTab,
  onSendTextQuery
}) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "instock" | "low">("all");

  const rawItems: any[] = Array.isArray(card.data?.items) ? card.data.items : [];
  const totalCount = card.data?.totalCount ?? rawItems.length;
  const totalStockValue = card.data?.totalStockValue ?? rawItems.reduce((acc, i) => acc + ((Number(i.stock) || 0) * (Number(i.salePrice) || 0)), 0);
  const lowStockCount = card.data?.lowStockCount ?? rawItems.filter(i => i.lowStock || (Number(i.stock) || 0) <= 5).length;

  const filteredItems = rawItems.filter(item => {
    const matchesSearch = !searchTerm.trim() || 
      String(item.name || "").toLowerCase().includes(searchTerm.toLowerCase().trim()) ||
      String(item.category || "").toLowerCase().includes(searchTerm.toLowerCase().trim());
    
    if (!matchesSearch) return false;
    if (filterMode === "low") return Boolean(item.lowStock || (Number(item.stock) || 0) <= 5);
    if (filterMode === "instock") return (Number(item.stock) || 0) > 0;
    return true;
  });

  const handleBillItem = (item: any) => {
    if (onApplyBillToEditor) {
      onApplyBillToEditor({
        customerName: language === "en" ? "Cash Customer" : (language === "hi" ? "नकद ग्राहक" : "रोख ग्राहक"),
        paymentMode: "cash",
        items: [{
          name: item.name,
          quantity: 1,
          unit: item.unit || "PCS",
          price: Number(item.salePrice) || 0
        }],
        totalAmount: Number(item.salePrice) || 0
      });
      onCloseDrawer();
    } else {
      onSendTextQuery(language === "en" ? `Bill 1 qty of ${item.name} cash` : `${item.name} चे १ नग बिल कर रोख`);
    }
  };

  return (
    <div className="bg-white rounded-xl p-4 border border-slate-200 shadow-md hover:border-amber-300 transition-all text-slate-800">
      {/* Header with Title and Badges */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-amber-100 text-amber-800 rounded-xl shadow-xs">
            <Package className="w-5 h-5 text-amber-700" />
          </div>
          <div>
            <h4 className="font-extrabold text-sm text-slate-900 leading-tight">
              {card.title || (language === "en" ? "Store Product Catalog" : (language === "hi" ? "दुकान की सामान सूची" : "आपल्या दुकानातील वस्तूंची यादी"))}
            </h4>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-0.5">
              <span className="font-semibold text-slate-700">
                {language === "en" ? `Total ${totalCount} Products` : (language === "hi" ? `कुल ${totalCount} सामान` : `एकूण ${totalCount} वस्तू`)}
              </span>
              {totalStockValue > 0 && (
                <span className="font-extrabold text-emerald-700">
                  • {language === "en" ? "Stock Value:" : (language === "hi" ? "स्टॉक मूल्य:" : "स्टॉक मूल्य:")} ₹{totalStockValue.toLocaleString("en-IN")}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Action Badges */}
        <div className="flex items-center gap-2">
          {lowStockCount > 0 && (
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3 text-amber-600" />
              {lowStockCount} {language === "en" ? "Low Stock" : (language === "hi" ? "कम स्टॉक" : "कमी स्टॉक")}
            </span>
          )}
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => {
                onNavigateTab("items");
                onCloseDrawer();
              }}
              className="px-2.5 py-1 text-[11px] font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200 transition-colors flex items-center gap-1"
              title="पूर्ण इन्व्हेंटरी पेज उघडा"
            >
              <span>{language === "en" ? "Inventory Page" : (language === "hi" ? "इन्वेंटरी पेज" : "इन्व्हेंटरी पेज")}</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-2 mb-3">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={language === "en" ? "Search product name or category..." : (language === "hi" ? "सामान या श्रेणी खोजें..." : "वस्तूचे नाव किंवा कॅटेगरी शोधा...")}
            className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 focus:bg-white text-slate-800"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1"
            >
              ✕
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className={`px-2.5 py-1 rounded-lg transition-colors ${
              filterMode === "all" ? "bg-amber-600 text-white shadow-xs" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {language === "en" ? "All" : (language === "hi" ? "सभी" : "सर्व")} ({rawItems.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("instock")}
            className={`px-2.5 py-1 rounded-lg transition-colors ${
              filterMode === "instock" ? "bg-emerald-600 text-white shadow-xs" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {language === "en" ? "In Stock" : (language === "hi" ? "उपलब्ध" : "शिल्लक")}
          </button>
          {lowStockCount > 0 && (
            <button
              type="button"
              onClick={() => setFilterMode("low")}
              className={`px-2.5 py-1 rounded-lg transition-colors ${
                filterMode === "low" ? "bg-rose-600 text-white shadow-xs" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {language === "en" ? "Low Stock" : (language === "hi" ? "कम" : "कमी")} ({lowStockCount})
            </button>
          )}
        </div>
      </div>

      {/* Product List Table */}
      {filteredItems.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
          <Package className="w-8 h-8 text-slate-300 mx-auto mb-1.5" />
          <p className="font-semibold text-slate-700">
            {language === "en" ? "No products found matching criteria." : (language === "hi" ? "कोई सामान नहीं मिला।" : "शोधल्याप्रमाणे कोणतीही वस्तू सापडली नाही.")}
          </p>
          {searchTerm && (
            <button
              onClick={() => { setSearchTerm(""); setFilterMode("all"); }}
              className="mt-2 text-amber-700 hover:underline font-bold text-xs"
            >
              {language === "en" ? "Clear Search" : (language === "hi" ? "सर्च हटाएं" : "सर्च क्लिअर करा")}
            </button>
          )}
        </div>
      ) : (
        <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="max-h-80 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-600 font-bold sticky top-0 shadow-xs z-10 border-b border-slate-200">
                <tr>
                  <th className="p-2.5 pl-3.5">{language === "en" ? "Product Name" : (language === "hi" ? "सामान का नाम" : "वस्तूचे नाव")}</th>
                  <th className="p-2.5 text-right">{language === "en" ? "Stock" : (language === "hi" ? "स्टॉक" : "साठा")}</th>
                  <th className="p-2.5 text-right">{language === "en" ? "Sale Price" : (language === "hi" ? "बिक्री भाव" : "विक्री भाव")}</th>
                  <th className="p-2.5 text-right hidden sm:table-cell">{language === "en" ? "Cost" : (language === "hi" ? "खरीद" : "खरेदी")}</th>
                  <th className="p-2.5 text-center pr-3.5">{language === "en" ? "Action" : (language === "hi" ? "कार्रवाई" : "ॲक्शन")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredItems.map((item, idx) => {
                  const isLow = item.lowStock || (Number(item.stock) || 0) <= 5;
                  const isZero = (Number(item.stock) || 0) <= 0;
                  return (
                    <tr key={item.id || idx} className="hover:bg-amber-50/60 transition-colors">
                      <td className="p-2.5 pl-3.5">
                        <div className="font-bold text-slate-900">{item.name}</div>
                        {item.category && (
                          <div className="text-[10px] text-slate-400">{item.category}</div>
                        )}
                      </td>
                      <td className="p-2.5 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold ${
                            isZero
                              ? "bg-rose-100 text-rose-800"
                              : isLow
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {item.stock} {item.unit || "PCS"}
                        </span>
                      </td>
                      <td className="p-2.5 text-right font-extrabold text-slate-900 whitespace-nowrap">
                        ₹{Number(item.salePrice || 0).toFixed(2)}
                      </td>
                      <td className="p-2.5 text-right text-slate-500 hidden sm:table-cell whitespace-nowrap">
                        ₹{Number(item.purchasePrice || 0).toFixed(2)}
                      </td>
                      <td className="p-2.5 text-center pr-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleBillItem(item)}
                          className="px-3 py-1.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 text-white font-bold rounded-lg text-[11px] shadow-xs transition-all flex items-center justify-center gap-1 mx-auto"
                          title={language === "en" ? "Bill this item" : (language === "hi" ? "इस सामान का बिल बनाएं" : "या वस्तूचे बिल बनवा")}
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>{language === "en" ? "Bill" : (language === "hi" ? "बिल करें" : "बिल करा")}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Footer hint */}
      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
        <span>💡 {language === "en" ? "Click 'Bill' or tell Munimji: 'Bill 2 qty of this item'" : (language === "hi" ? "'बिल करें' दबाएं या मुनीमजी से कहें: 'इस सामान का 2 नग बिल करो'" : "'बिल करा' दाबा किंवा मुनीमजींना सांगा: 'या वस्तूचे २ नग बिल कर'")}</span>
        <span className="font-bold text-slate-600">
          {filteredItems.length} / {totalCount} {language === "en" ? "items" : (language === "hi" ? "सामान" : "वस्तू")}
        </span>
      </div>
    </div>
  );
};

export default function MunimjiDrawer({
  isOpen,
  onClose,
  onOpen,
  dbState,
  onRefreshDb,
  onApplyBillToEditor,
  onOpenInvoice,
  onNavigateTab,
  onOpenTablePOS
}: MunimjiDrawerProps) {
  // Sizing mode (Normal wide vs Maximized Full Screen)
  const [isMaximized, setIsMaximized] = useState<boolean>(() => {
    try {
      return localStorage.getItem("munimji_drawer_maximized") === "true";
    } catch {
      return false;
    }
  });

  const toggleMaximize = () => {
    setIsMaximized(prev => {
      const next = !prev;
      try {
        localStorage.setItem("munimji_drawer_maximized", String(next));
      } catch {}
      return next;
    });
  };

  // Selected Language (en | hi | mr) - defaults to en
  const [language, setLanguage] = useState<MunimjiLang>(() => {
    return (localStorage.getItem("munimji_lang") as MunimjiLang) || "en";
  });

  const t = TRANSLATIONS[language];

  // Voice & Chat State
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: "welcome_1",
      sender: "munimji",
      text: TRANSLATIONS[(localStorage.getItem("munimji_lang") as MunimjiLang) || "en"].welcomeMsg,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    }
  ]);

  const [inputText, setInputText] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceSpeechEnabled, setVoiceSpeechEnabled] = useState(() => {
    try {
      return localStorage.getItem("munimji_voice_speech") !== "false";
    } catch {
      return true;
    }
  });
  const [liveInterimText, setLiveInterimText] = useState("");
  const [audioVolume, setAudioVolume] = useState(0);
  const [micPermissionError, setMicPermissionError] = useState(false);
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState(false);

  // References for MediaRecorder & Audio Context (Electron-Safe Native Recording)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const speechRecognitionRef = useRef<any>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isProcessing, liveInterimText]);

  // Keyboard shortcut (Alt + M to toggle Munimji)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.altKey && e.key.toLowerCase() === "m") || (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "m")) {
        e.preventDefault();
        if (isOpen) {
          onClose();
        } else {
          onOpen();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, onOpen]);

  // Handle language switch
  const handleSelectLanguage = (newLang: MunimjiLang) => {
    setLanguage(newLang);
    localStorage.setItem("munimji_lang", newLang);
    // Add brief transition message in selected language
    setMessages(prev => [
      ...prev,
      {
        id: "lang_" + Date.now(),
        sender: "munimji",
        text: TRANSLATIONS[newLang].welcomeMsg,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      }
    ]);
  };

  // Preload and cache natural Indian speech synthesis voices
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const transcriptRef = useRef<string>("");
  const isRecordingRef = useRef<boolean>(false);
  const accumulatedFinalTextRef = useRef<string>("");
  const currentSessionFinalTextRef = useRef<string>("");
  const speechRestartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const updateVoices = () => {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        const v = window.speechSynthesis.getVoices();
        if (v && v.length > 0) {
          setAvailableVoices(v);
        }
      }
    };
    updateVoices();
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = updateVoices;
    }
  }, []);

  /**
   * Clean text for realistic Indian Munimji speech synthesis (strips markdown, formats currency & units, removes emojis)
   */
  const cleanTextForIndianSpeech = (raw: string, lang: MunimjiLang): string => {
    let txt = raw || "";
    // Remove emojis and symbols that speech engines struggle with or narrate as literal names
    txt = txt.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ");
    txt = txt.replace(/[*_#•\-\[\]|`]/g, " ");
    if (lang === "mr" || lang === "hi") {
      txt = txt.replace(/₹\s*([0-9,]+)/g, "$1 रुपये");
      txt = txt.replace(/([0-9]+)\s*%/g, "$1 टक्के");
      txt = txt.replace(/\bPCS\b/gi, "नग");
      txt = txt.replace(/\bBOX\b/gi, "बॉक्स");
      txt = txt.replace(/\bKG\b|\bKGS\b/gi, "किलो");
      txt = txt.replace(/\bLTR\b|\bLITRE\b/gi, "लिटर");
      txt = txt.replace(/100W/gi, "शंभर वॅट");
      txt = txt.replace(/LED/gi, "एलईडी");
      txt = txt.replace(/\bGST\b/gi, "जीएसटी");
    } else {
      txt = txt.replace(/₹\s*([0-9,]+)/g, "$1 rupees");
      txt = txt.replace(/([0-9]+)\s*%/g, "$1 percent");
    }
    txt = txt.replace(/['"`]/g, "");
    txt = txt.replace(/\s+/g, " ");
    return txt.trim();
  };

  // Keep active Audio or Utterance in refs and window so Chromium GC doesn't abort playback mid-speech
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  /**
   * Transliterate Devanagari into clear phonetic Latin (Romanized text)
   * so default desktop English male voices (like Microsoft David / Mark)
   * can pronounce Marathi / Hindi clearly without dropping out or choking on Unicode.
   */
  const transliterateDevanagariToLatin = (text: string): string => {
    const vowels: { [k: string]: string } = {
      'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
      'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
      'अं': 'an', 'अः': 'ah'
    };
    const matras: { [k: string]: string } = {
      'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo',
      'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
      'ं': 'n', 'ँ': 'n', 'ः': 'h', '्': ''
    };
    const consonants: { [k: string]: string } = {
      'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
      'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
      'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
      'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
      'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
      'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
      'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l', 'क्ष': 'ksh', 'ज्ञ': 'dny'
    };

    let result = '';
    const chars = Array.from(text);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const next = chars[i + 1] || '';

      if (vowels[ch]) {
        result += vowels[ch];
      } else if (consonants[ch]) {
        const base = consonants[ch];
        if (matras[next] !== undefined) {
          result += base + matras[next];
          i++;
        } else if (next === '्') {
          result += base;
          i++;
        } else {
          result += base + 'a';
        }
      } else if (matras[ch]) {
        result += matras[ch];
      } else {
        result += ch;
      }
    }
    return result
      .replace(/aa+/g, 'aa')
      .replace(/\s+/g, ' ')
      .trim();
  };

  /**
   * Speak reply text aloud with an Indian Male Munimji voice with 100% reliability
   */
  const speakWithBrowserMaleVoice = (rawText: string, lang: MunimjiLang) => {
    if (!voiceSpeechEnabled || typeof window === "undefined" || !window.speechSynthesis) return;

    try {
      // 1. Cancel previous speech safely
      window.speechSynthesis.cancel();

      const cleaned = cleanTextForIndianSpeech(rawText, lang);
      if (!cleaned) return;

      // 2. Wait 60ms so cancel() and speak() do not collide (Chromium/Electron bug fix)
      setTimeout(() => {
        try {
          if (!window.speechSynthesis) return;
          window.speechSynthesis.resume();

          const allVoices = availableVoices.length > 0 ? availableVoices : window.speechSynthesis.getVoices();
          
          const isFemaleVoice = (v: SpeechSynthesisVoice) => {
            const n = (v.name + " " + (v.voiceURI || "")).toLowerCase();
            return /female|zira|kalpana|heera|swara|ananya|aditi|priya|kavya|veena|sangeeta|shreya|neha|pooja|puja|rashmi|geeta|sunita|hazel|susan|catherine|linda|eva|victoria|samantha|karen|siri|woman|girl/i.test(n);
          };

          const isMaleName = (v: SpeechSynthesisVoice) => {
            const n = (v.name + " " + (v.voiceURI || "")).toLowerCase();
            return /male|hemant|madhav|prabhat|ravi|neel|guy|david|mark|george|alex|daniel|oliver|microsoft|google/i.test(n) && !isFemaleVoice(v);
          };

          // 1. Marathi Voice (Native)
          const marathiMaleVoice = allVoices.find(v => v.lang.startsWith("mr") && isMaleName(v));
          const anyMarathiVoice = allVoices.find(v => v.lang.startsWith("mr"));

          // 2. Hindi Voice (Reads Devanagari natively and naturally without robotic transliteration)
          const hindiMaleVoice = allVoices.find(v => v.lang.startsWith("hi") && isMaleName(v));
          const anyHindiVoice = allVoices.find(v => v.lang.startsWith("hi") && !isFemaleVoice(v)) || allVoices.find(v => v.lang.startsWith("hi"));

          // 3. Indian English Voice (Accented Indian voice)
          const indianEnglishMaleVoice = allVoices.find(v => v.lang.includes("IN") && isMaleName(v));
          const anyIndianEnglishVoice = allVoices.find(v => v.lang.includes("IN") && !isFemaleVoice(v)) || allVoices.find(v => v.lang.includes("IN"));

          // 4. Any generic male voice
          const anyMaleVoice = allVoices.find(v => isMaleName(v));
          const nonFemaleVoice = allVoices.find(v => !isFemaleVoice(v));

          let chosenVoice = marathiMaleVoice || anyMarathiVoice || hindiMaleVoice || anyHindiVoice || indianEnglishMaleVoice || anyIndianEnglishVoice || anyMaleVoice || nonFemaleVoice || allVoices[0];

          // Only transliterate to Latin IF chosen voice is strictly non-Indian English (like US/UK voice)
          let textToSpeak = cleaned;
          const isDevanagari = /[\u0900-\u097F]/.test(cleaned);
          const isNonIndianVoice = chosenVoice && !chosenVoice.lang.startsWith("mr") && !chosenVoice.lang.startsWith("hi") && !chosenVoice.lang.includes("IN");

          if (isDevanagari && isNonIndianVoice) {
            textToSpeak = transliterateDevanagariToLatin(cleaned);
          }

          const utterance = new SpeechSynthesisUtterance(textToSpeak);
          activeUtteranceRef.current = utterance;
          (window as any).__munimjiUtterance = utterance; // Prevent V8 garbage collection mid-speech

          if (chosenVoice) {
            utterance.voice = chosenVoice;
            utterance.lang = chosenVoice.lang || (lang === "en" ? "en-IN" : "hi-IN");
          } else {
            utterance.lang = lang === "en" ? "en-IN" : "hi-IN";
          }

          // Deep, mature Indian male accountant tone
          utterance.pitch = 0.90; 
          utterance.rate = 0.98;  
          utterance.volume = 1.0;

          utterance.onend = () => {
            activeUtteranceRef.current = null;
            (window as any).__munimjiUtterance = null;
          };

          utterance.onerror = (e) => {
            console.warn("⚠️ [Munimji Speaker Notice]:", e);
            activeUtteranceRef.current = null;
            (window as any).__munimjiUtterance = null;
          };

          window.speechSynthesis.speak(utterance);

          // Heartbeat interval to prevent Chromium/Electron from freezing speech synthesis
          const heartbeat = setInterval(() => {
            if (!window.speechSynthesis || !window.speechSynthesis.speaking) {
              clearInterval(heartbeat);
            } else if (window.speechSynthesis.paused) {
              window.speechSynthesis.resume();
            }
          }, 1500);
        } catch (innerErr) {
          console.warn("[Munimji Speak delayed error]:", innerErr);
        }
      }, 60);
    } catch (err) {
      console.warn("[SpeechSynthesis error]:", err);
    }
  };

  /**
   * Play Munimji Voice: Primary Native Desktop SpeechSynthesis with male voice
   */
  const playMunimjiVoice = (audioBase64?: string, audioMimeType?: string, fallbackText?: string) => {
    if (!voiceSpeechEnabled) return;

    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
      } catch {}
      activeAudioRef.current = null;
    }

    if (audioBase64 && audioBase64.length > 100) {
      try {
        const mime = audioMimeType || "audio/wav";
        const audioUrl = `data:${mime};base64,${audioBase64}`;
        const audio = new Audio(audioUrl);
        activeAudioRef.current = audio;

        audio.play().catch((err) => {
          console.warn("[Gemini Audio Playback error, falling back to male voice]:", err);
          if (fallbackText) speakWithBrowserMaleVoice(fallbackText, language);
        });
        return;
      } catch (err) {
        console.warn("[Audio init error]:", err);
      }
    }

    if (fallbackText) {
      speakWithBrowserMaleVoice(fallbackText, language);
    }
  };

  /**
   * START ELECTRON-SAFE NATIVE AUDIO RECORDING (MediaRecorder + Continuous Accumulating SpeechRecognition)
   */
  const startRecording = async () => {
    try {
      console.info("🎙️ [VOICE]: Requesting microphone permission from navigator.mediaDevices...");
      setMicPermissionError(false);
      isRecordingRef.current = true;
      accumulatedFinalTextRef.current = "";
      currentSessionFinalTextRef.current = "";
      transcriptRef.current = "";
      setLiveInterimText("");
      setIsRecording(true);

      if (speechRestartTimerRef.current) {
        clearTimeout(speechRestartTimerRef.current);
        speechRestartTimerRef.current = null;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        });
      } catch (advancedErr) {
        console.warn("⚠️ [VOICE WARNING]: Advanced audio constraints failed, trying basic audio stream...", advancedErr);
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      if (!isRecordingRef.current) {
        stream.getTracks().forEach(tr => tr.stop());
        return;
      }

      console.info("✅ [VOICE]: Microphone stream acquired successfully!", stream.id);

      // Web Speech API for Real-time live speech-to-text across pauses until user clicks Stop
      const isElectronApp = Boolean((window as any).electronAPI?.isElectron);
      if (!isElectronApp) {
        const startSpeechSegment = () => {
          if (!isRecordingRef.current) return;
          try {
            const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
            if (!SpeechRec) return;

            const recognition = new SpeechRec();
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.lang = language === "hi" ? "hi-IN" : language === "en" ? "en-IN" : "mr-IN";

            recognition.onresult = (event: any) => {
              let sessionFinal = "";
              let sessionInterim = "";
              for (let i = 0; i < event.results.length; i++) {
                const res = event.results[i];
                const chunk = (res?.[0]?.transcript || "").trim();
                if (!chunk) continue;
                if (res.isFinal) {
                  sessionFinal = sessionFinal ? `${sessionFinal} ${chunk}` : chunk;
                } else {
                  sessionInterim = sessionInterim ? `${sessionInterim} ${chunk}` : chunk;
                }
              }

              currentSessionFinalTextRef.current = sessionFinal.trim();
              const combined = [
                accumulatedFinalTextRef.current,
                sessionFinal.trim(),
                sessionInterim.trim()
              ]
                .filter(Boolean)
                .join(" ")
                .replace(/\s+/g, " ")
                .trim();

              if (combined) {
                transcriptRef.current = combined;
                setLiveInterimText(combined);
              }
            };

            recognition.onerror = (e: any) => {
              console.info("SpeechRecognition notice:", e);
            };

            recognition.onend = () => {
              // Commit segment transcript into accumulated buffer so pauses never drop prior words
              if (currentSessionFinalTextRef.current) {
                accumulatedFinalTextRef.current = [
                  accumulatedFinalTextRef.current,
                  currentSessionFinalTextRef.current
                ]
                  .filter(Boolean)
                  .join(" ")
                  .replace(/\s+/g, " ")
                  .trim();
                currentSessionFinalTextRef.current = "";
              } else if (
                transcriptRef.current &&
                transcriptRef.current.length > accumulatedFinalTextRef.current.length
              ) {
                accumulatedFinalTextRef.current = transcriptRef.current.trim();
              }

              if (accumulatedFinalTextRef.current) {
                transcriptRef.current = accumulatedFinalTextRef.current;
                setLiveInterimText(accumulatedFinalTextRef.current);
              }

              // Keep listening until the user explicitly clicks the Mic button again
              if (isRecordingRef.current) {
                speechRestartTimerRef.current = setTimeout(() => {
                  if (isRecordingRef.current) {
                    startSpeechSegment();
                  }
                }, 60);
              }
            };

            recognition.start();
            speechRecognitionRef.current = recognition;
          } catch (speechErr) {
            console.info("SpeechRecognition init notice:", speechErr);
          }
        };

        startSpeechSegment();
      }

      // Visualizer
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const audioCtx = new AudioCtx();
          audioContextRef.current = audioCtx;
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 64;
          analyserRef.current = analyser;
          const source = audioCtx.createMediaStreamSource(stream);
          source.connect(analyser);

          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          const updateVolume = () => {
            if (!analyserRef.current) return;
            analyserRef.current.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              sum += dataArray[i];
            }
            const avg = sum / dataArray.length;
            setAudioVolume(Math.min(100, Math.round((avg / 128) * 100)));
            animFrameRef.current = requestAnimationFrame(updateVolume);
          };
          updateVolume();
        }
      } catch (e) {
        console.warn("Audio visualizer notice:", e);
      }

      // MediaRecorder
      audioChunksRef.current = [];
      const mimeTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/wav", ""];
      let selectedMime = "";
      for (const m of mimeTypes) {
        if (m === "" || (MediaRecorder as any).isTypeSupported?.(m)) {
          selectedMime = m;
          break;
        }
      }

      console.info("🎙️ [VOICE]: Selected recording mimeType:", selectedMime || "default");

      const recorder = selectedMime ? new MediaRecorder(stream, { mimeType: selectedMime }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
          console.info("🎙️ [VOICE]: Audio chunk captured, size:", event.data.size, "bytes");
        }
      };

      recorder.start(100);
      console.info("🎙️ [VOICE]: MediaRecorder started with 100ms timeslice.");
    } catch (err: any) {
      console.error("❌ [VOICE ERROR]: Failed to access microphone:", err?.name || err, err?.message || err);
      isRecordingRef.current = false;
      setIsRecording(false);
      setMicPermissionError(true);
    }
  };

  /**
   * STOP RECORDING AND SEND COMPLETE ACCUMULATED REQUEST WHEN USER CLICKS MIC BUTTON AGAIN
   */
  const stopRecording = () => {
    console.info("🎙️ [VOICE]: Stopping recording by user click...");
    isRecordingRef.current = false;
    setIsRecording(false);
    setAudioVolume(0);

    if (speechRestartTimerRef.current) {
      clearTimeout(speechRestartTimerRef.current);
      speechRestartTimerRef.current = null;
    }

    if (speechRecognitionRef.current) {
      try {
        speechRecognitionRef.current.stop();
      } catch {}
      speechRecognitionRef.current = null;
    }

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }

    const getFinalTranscript = () => {
      const fromParts = [accumulatedFinalTextRef.current, currentSessionFinalTextRef.current]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      const raw = transcriptRef.current ? transcriptRef.current.trim() : "";
      const best = raw.length >= fromParts.length ? raw : fromParts;
      return best || undefined;
    };

    const clearTranscriptRefs = () => {
      accumulatedFinalTextRef.current = "";
      currentSessionFinalTextRef.current = "";
      transcriptRef.current = "";
      setLiveInterimText("");
    };

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        if ((recorder as any).requestData) {
          (recorder as any).requestData();
        }
      } catch {}

      recorder.onstop = async () => {
        try {
          recorder.stream?.getTracks?.().forEach(tr => tr.stop());
        } catch {}

        const audioBlob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        audioChunksRef.current = [];
        const capturedText = getFinalTranscript();

        console.info("🎙️ [VOICE]: Final recorded audio blob created. Total size:", audioBlob.size, "bytes");

        if (audioBlob.size > 0) {
          const reader = new FileReader();
          reader.readAsDataURL(audioBlob);
          reader.onloadend = async () => {
            const base64Data = (reader.result as string)?.split(",")[1];
            const finalCaptured = getFinalTranscript() || capturedText;
            if (base64Data) {
              const previewText = finalCaptured ? `🎙️ ${finalCaptured}` : (language === "en" ? "🎙️ Voice Audio Command" : "🎙️ ऑडिओ आवाज आदेश");
              console.info("🎙️ [VOICE]: Audio base64 payload ready, sending command to backend with transcript:", finalCaptured || "None");
              await handleProcessCommand({
                text: finalCaptured,
                audioBase64: base64Data,
                mimeType: audioBlob.type || "audio/webm",
                userSpokenPreview: previewText
              });
            } else if (finalCaptured) {
              await handleProcessCommand({
                text: finalCaptured,
                userSpokenPreview: `🎙️ ${finalCaptured}`
              });
            }
            clearTranscriptRefs();
          };
        } else if (capturedText) {
          await handleProcessCommand({
            text: capturedText,
            userSpokenPreview: `🎙️ ${capturedText}`
          });
          clearTranscriptRefs();
        } else {
          console.warn("⚠️ [VOICE WARNING]: Captured audio blob was empty (0 bytes).");
          clearTranscriptRefs();
        }
      };
      recorder.stop();
    } else {
      const capturedText = getFinalTranscript();
      clearTranscriptRefs();
      if (capturedText) {
        handleProcessCommand({
          text: capturedText,
          userSpokenPreview: `🎙️ ${capturedText}`
        });
      }
    }
  };

  /**
   * Process command (Voice Audio or Text)
   */
  const handleProcessCommand = async (params: {
    text?: string;
    audioBase64?: string;
    mimeType?: string;
    userSpokenPreview?: string;
  }) => {
    const userText = params.text || params.userSpokenPreview || (language === "en" ? "🎙️ Voice Audio Command" : "🎙️ ऑडिओ आवाज आदेश");
    
    // Add user message to UI immediately with exact recognized text
    const userMsgId = "user_" + Date.now();
    setMessages(prev => [
      ...prev,
      {
        id: userMsgId,
        sender: "user",
        text: userText,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        isAudio: Boolean(params.audioBase64)
      }
    ]);

    setIsProcessing(true);

    try {
      const historySnapshot = messages.slice(-10).map(m => ({ sender: m.sender, text: m.text }));
      const response: MunimjiResponse = await sendMunimjiCommand({
        text: params.text,
        audioBase64: params.audioBase64,
        mimeType: params.mimeType,
        language,
        history: historySnapshot
      });

      // If server returned refined transcript, update the user bubble
      if (response.userTranscript && response.userTranscript.trim()) {
        const refined = response.userTranscript.trim();
        setMessages(prev => prev.map(m => m.id === userMsgId ? { ...m, text: refined } : m));
      }

      // Add Munimji's response to UI
      const munimjiMsgId = "munimji_" + Date.now();
      setMessages(prev => [
        ...prev,
        {
          id: munimjiMsgId,
          sender: "munimji",
          text: response.replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          cards: response.displayCards,
          actionPayload: response.actionPayload
        }
      ]);

      if (response.replyText) {
        playMunimjiVoice(response.audioBase64, response.audioMimeType, response.replyText);
      }

      // If sales invoice was generated, automatically apply or open it for the merchant
      const billAction = response.actionPayload?.action;
      if (billAction === "CREATE_SALES_INVOICE" && onApplyBillToEditor && response.actionPayload) {
        try {
          onApplyBillToEditor(response.actionPayload);
        } catch (applyErr) {
          console.warn("Auto-apply bill notice:", applyErr);
        }
      } else if (billAction === "OPEN_NEW_BILL" && onNavigateTab) {
        onNavigateTab("sales");
      }

      // Check and execute page navigation / redirection across Web & Electron
      const navTarget =
        response.actionPayload?.targetTab ||
        response.actionPayload?.tab ||
        response.actionPayload?.page ||
        (response as any).actionResult?.data?.targetTab;

      if (navTarget && onNavigateTab && billAction !== "CREATE_SALES_INVOICE") {
        try {
          const target = String(navTarget).toLowerCase();
          onNavigateTab(target);
          setTimeout(() => {
            onClose();
          }, 850);
        } catch (navErr) {
          console.warn("Navigation trigger notice:", navErr);
        }
      }

      // Always synchronize global DB state so inventory, billing, parties immediately update
      try {
        await onRefreshDb();
      } catch (refreshErr) {
        console.warn("DB refresh notice:", refreshErr);
      }
    } catch (err: any) {
      console.error("Munimji processing error:", err);
      const errMsgId = "err_" + Date.now();
      setMessages(prev => [
        ...prev,
        {
          id: errMsgId,
          sender: "munimji",
          text: (language === "en" ? "Sorry Sir, could not process request: " : "क्षमस्व मालक, आदेश समजताना अडचण आली: ") + (err.message || ""),
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        }
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  /**
   * Submit text input
   */
  const handleSubmitText = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || isProcessing) return;
    const txt = inputText.trim();
    setInputText("");
    handleProcessCommand({ text: txt });
  };

  /**
   * Execute Action: Direct Save & Print or Apply to Bill
   */
  const handleExecuteCardAction = async (actionType: string, payload: any) => {
    try {
      setIsProcessing(true);
      const result = await executeMunimjiAction(actionType, payload);
      await onRefreshDb();

      setMessages(prev => [
        ...prev,
        {
          id: "act_" + Date.now(),
          sender: "munimji",
          text: `✅ ${result.message || (language === "en" ? "Action completed!" : "काम पूर्ण झाले!")}`,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        }
      ]);

      if (result.invoice && onOpenInvoice) {
        onOpenInvoice(result.invoice);
      }
    } catch (err: any) {
      setMessages(prev => [
        ...prev,
        {
          id: "err_act_" + Date.now(),
          sender: "munimji",
          text: `❌ ${(language === "en" ? "Action failed: " : "कृती पूर्ण करताना अडचण आली: ")} ${err.message || ""}`,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        }
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  /**
   * Process Scanned Document from Camera or File Upload
   */
  const processScannedDocument = async (
    fileInfo: { name: string; type?: string },
    base64: string,
    isLiveCamera = false
  ) => {
    try {
      const userMsgId = "user_photo_" + Date.now();
      setMessages(prev => [
        ...prev,
        {
          id: userMsgId,
          sender: "user",
          text: isLiveCamera
            ? (language === "en" ? `📷 [Scanned invoice with live camera]` : `📷 [थेट कॅमेऱ्याने बिलाचा फोटो स्कॅन केला]`)
            : (language === "en" ? `📸 [Uploaded bill / list photo - ${fileInfo.name}]` : `📸 [बिलाचा / यादीचा फोटो अपलोड केला - ${fileInfo.name}]`),
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        }
      ]);
      setIsProcessing(true);

      // 1. Try parsing as bill / invoice
      const res = await fetch("/api/ai/parse-invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileBase64: base64, mimeType: fileInfo.type || "image/jpeg" })
      });

      const data = await res.json();
      if (res.ok && data.invoice) {
        const inv = data.invoice;
        const munimjiMsgId = "munimji_" + Date.now();
        const billDraft = {
          customerName: inv.supplierName || (language === "en" ? "Cash Customer" : "रोख ग्राहक"),
          items: (inv.items || []).map((it: any) => ({
            name: it.name,
            quantity: it.quantity || 1,
            price: it.rate || it.totalAmount || 0,
            unit: it.unit || "PCS",
            gstRate: it.gstRate !== undefined && it.gstRate !== null ? Number(it.gstRate) : 0
          })),
          subtotal: inv.subtotal || inv.grandTotal,
          totalAmount: inv.grandTotal,
          paymentMode: "cash"
        };

        setMessages(prev => [
          ...prev,
          {
            id: munimjiMsgId,
            sender: "munimji",
            text: language === "en"
              ? `Sir, I analyzed the bill photo. Found ${inv.items?.length || 0} items with grand total of ₹${inv.grandTotal}. Click 'Generate Bill' below.`
              : `मालक, मी बिलाचा फोटो वाचला आहे. ${inv.items?.length || 0} वस्तू आणि एकूण रक्कम ₹${inv.grandTotal} आहे. खालील 'बिल तयार करा' बटनावर क्लिक करा.`,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            cards: [
              {
                type: "mini_bill",
                title: language === "en" ? `Bill: ${inv.supplierName || "Customer"}` : `बिल: ${inv.supplierName || "ग्राहक"}`,
                data: billDraft
              }
            ]
          }
        ]);
        playMunimjiVoice(
          undefined,
          undefined,
          language === "en"
            ? `Sir, I analyzed the bill. Grand total is ${inv.grandTotal} rupees.`
            : `मालक, मी बिलाचा फोटो वाचला आहे. एकूण रक्कम ${inv.grandTotal} रुपये आहे.`
        );
      } else {
        // 2. Try parsing as handwritten items list
        const listRes = await fetch("/api/ai/parse-items-list", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileBase64: base64, mimeType: fileInfo.type || "image/jpeg" })
        });
        const listData = await listRes.json();
        if (listRes.ok && listData.items && listData.items.length > 0) {
          const munimjiMsgId = "munimji_" + Date.now();
          setMessages(prev => [
            ...prev,
            {
              id: munimjiMsgId,
              sender: "munimji",
              text: language === "en"
                ? `Sir, I extracted ${listData.items.length} items from the handwritten list. Please review and add them to inventory.`
                : `मालक, मी हस्तलिखित यादीमधून ${listData.items.length} आयटम्स वाचले आहेत. खालील यादी तपासून इन्व्हेंटरीमध्ये ॲड करा.`,
              timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              cards: [
                {
                  type: "stock_alert",
                  title: language === "en" ? `Handwritten Items List (${listData.items.length} Items)` : `हस्तलिखित मालाची यादी (${listData.items.length} Items)`,
                  data: {
                    items: listData.items.map((i: any) => ({
                      name: i.name,
                      stock: i.stockQuantity || 0,
                      price: i.salePrice
                    }))
                  }
                }
              ]
            }
          ]);
          playMunimjiVoice(
            undefined,
            undefined,
            language === "en"
              ? `Sir, I extracted ${listData.items.length} items from the handwritten list.`
              : `मालक, मी हस्तलिखित यादीमधून ${listData.items.length} आयटम्स वाचले आहेत.`
          );
        } else {
          throw new Error(data.error || (language === "en" ? "Could not read the photo clearly. Please select a clearer image." : "फोटो स्पष्ट वाचता आला नाही. कृपया स्पष्ट फोटो निवडा."));
        }
      }
    } catch (err: any) {
      setMessages(prev => [
        ...prev,
        {
          id: "err_" + Date.now(),
          sender: "munimji",
          text: (language === "en" ? "Sorry Sir, error analyzing photo: " : "क्षमस्व मालक, फोटो वाचताना अडचण आली: ") + (err.message || ""),
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        }
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  /**
   * Handle Photo Upload of Handwritten Sales Bill or Item List
   */
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = (event.target?.result as string).split(",")[1];
      await processScannedDocument(file, base64, false);
    };
    reader.readAsDataURL(file);
  };

  return (
    <>
      {/* 1. FLOATING LAUNCHER BUTTON WITH 3D MUNIMJI CLIPART */}
      <div className="fixed bottom-5 right-6 z-40 flex items-center gap-2 select-none print:hidden">
        {!isOpen && (
          <div className="hidden sm:flex items-center gap-2 bg-white/95 backdrop-blur-md px-3.5 py-1.5 rounded-full shadow-lg border border-amber-200 text-xs font-semibold text-slate-700">
            <span className="w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-emerald-200"></span>
            <span>{t.floatingHint}</span>
          </div>
        )}

        <button
          id="munimji-floating-btn"
          onClick={() => {
            if (isOpen) {
              onClose();
            } else {
              onOpen();
            }
          }}
          className={`relative p-1.5 sm:p-2 rounded-2xl shadow-2xl transition-all duration-300 flex items-center justify-center group ${
            isOpen
              ? "bg-slate-800 text-white hover:bg-slate-900"
              : isRecording
              ? "bg-rose-600 ring-8 ring-rose-200 scale-110 animate-bounce"
              : "bg-gradient-to-tr from-amber-600 via-amber-500 to-yellow-500 hover:scale-105 hover:shadow-amber-500/40"
          }`}
          title={t.floatingHint}
        >
          {isOpen ? (
            <div className="w-12 h-12 flex items-center justify-center">
              <X className="w-6 h-6 text-white" />
            </div>
          ) : isRecording ? (
            <div className="w-12 h-12 flex items-center justify-center">
              <Mic className="w-7 h-7 text-white animate-pulse" />
            </div>
          ) : (
            <div className="flex items-center gap-2 px-1">
              <img
                src={munimji3DAvatar}
                alt="3D Munimji"
                className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-cover border-2 border-white shadow-md group-hover:scale-105 transition-transform"
              />
              <span className="text-sm font-extrabold text-white pr-2 tracking-wide hidden sm:inline-block">
                {t.floatingBtn}
              </span>
            </div>
          )}

          {/* Active status pip */}
          {!isOpen && (
            <span className="absolute -top-1 -right-1 flex h-4 w-4">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500 border-2 border-white"></span>
            </span>
          )}
        </button>
      </div>

      {/* 2. SLIDE-OVER MUNIMJI DRAWER */}
      <div
        className={`fixed inset-y-0 right-0 z-50 bg-slate-50 shadow-2xl border-l border-slate-200 flex flex-col transform transition-all duration-300 ease-in-out print:hidden ${
          isMaximized
            ? "w-full sm:w-[96vw] md:w-[95vw] lg:w-[94vw] max-w-full"
            : "w-full sm:w-[680px] md:w-[780px] lg:w-[880px] xl:w-[940px] max-w-full"
        } ${isOpen ? "translate-x-0" : "translate-x-full"}`}
      >
        {/* Drawer Header */}
        <div className="bg-gradient-to-r from-amber-600 via-amber-700 to-slate-800 text-white px-5 py-3.5 flex items-center justify-between shadow-md">
          <div className="flex items-center gap-3">
            {/* 3D Clipart Avatar in Header */}
            <img
              src={munimji3DAvatar}
              alt="Digital Munimji 3D"
              className="w-12 h-12 rounded-2xl object-cover border-2 border-amber-300/80 shadow-md"
            />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base tracking-wide">{t.title}</h3>
                <span className="text-[10px] bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                  {t.statusOnline}
                </span>
              </div>
              <p className="text-xs text-amber-200/90 font-medium">
                {t.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Language Selector (मराठी | हिंदी | English) */}
            <div className="flex items-center bg-black/25 rounded-lg p-0.5 border border-white/10 text-[11px] font-bold">
              <button
                onClick={() => handleSelectLanguage("mr")}
                className={`px-1.5 py-1 rounded transition-colors ${
                  language === "mr" ? "bg-amber-500 text-white shadow-xs" : "text-amber-100/70 hover:text-white"
                }`}
                title="Select Marathi (मराठी)"
              >
                मराठी
              </button>
              <button
                onClick={() => handleSelectLanguage("hi")}
                className={`px-1.5 py-1 rounded transition-colors ${
                  language === "hi" ? "bg-amber-500 text-white shadow-xs" : "text-amber-100/70 hover:text-white"
                }`}
                title="Select Hindi (हिंदी)"
              >
                हिंदी
              </button>
              <button
                onClick={() => handleSelectLanguage("en")}
                className={`px-1.5 py-1 rounded transition-colors ${
                  language === "en" ? "bg-amber-500 text-white shadow-xs" : "text-amber-100/70 hover:text-white"
                }`}
                title="Select English"
              >
                EN
              </button>
            </div>

            {/* Voice Mute/Unmute */}
            <button
              onClick={() => {
                if (voiceSpeechEnabled) {
                  window.speechSynthesis?.cancel();
                }
                setVoiceSpeechEnabled(!voiceSpeechEnabled);
              }}
              className={`p-1.5 rounded-lg transition-colors ${
                voiceSpeechEnabled ? "bg-amber-500/40 text-amber-100 hover:bg-amber-500/60" : "bg-white/10 text-slate-400"
              }`}
              title={voiceSpeechEnabled ? "Audio speech is ON (click to mute)" : "Audio speech is muted (click to unmute)"}
            >
              {voiceSpeechEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {/* Maximize / Restore Drawer */}
            <button
              type="button"
              onClick={toggleMaximize}
              className="p-1.5 rounded-lg hover:bg-white/10 text-amber-100 hover:text-white transition-colors"
              title={isMaximized ? "Restore window size" : "Maximize full screen"}
            >
              {isMaximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            {/* Close Drawer */}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition-colors ml-0.5"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Microphone Permission Notice Banner */}
        {micPermissionError && (
          <div className="mx-4 mt-3 p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-900 shadow-sm flex items-start gap-2.5">
            <div className="p-1 rounded-full bg-amber-200 text-amber-800 shrink-0 mt-0.5">
              <MicOff className="w-4 h-4" />
            </div>
            <div className="flex-1">
              <div className="font-bold mb-1">
                {language === "en" ? "Microphone Permission Required" : (language === "hi" ? "माइक अनुमति आवश्यक है" : "मायक्रोफोन परवानगी आवश्यक आहे")}
              </div>
              <p className="text-[11px] text-amber-800 leading-relaxed mb-2">
                {language === "en"
                  ? "Microphone access is blocked. Please allow microphone access for this desktop application in Windows Privacy & Security settings."
                  : (language === "hi"
                    ? "माइक एक्सेस ब्लॉक है। कृपया विंडोज गोपनीयता और सुरक्षा सेटिंग्स (Windows Privacy & Security Settings) में इस डेस्कटॉप ऐप के लिए माइक एक्सेस की अनुमति दें।"
                    : "मायक्रोफोन ॲक्सेस ब्लॉक झाला आहे. कृपया विंडोज प्रायव्हसी आणि सिक्युरिटी सेटिंग्ज (Windows Privacy & Security Settings) मध्ये या डेस्कटॉप ॲपसाठी मायक्रोफोनला परवानगी द्या.")}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMicPermissionError(false);
                    startRecording();
                  }}
                  className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg text-[10px] transition-colors"
                >
                  {language === "en" ? "Retry Mic" : (language === "hi" ? "पुनः प्रयास करें" : "पुन्हा प्रयत्न करा")}
                </button>
                <button
                  type="button"
                  onClick={() => setMicPermissionError(false)}
                  className="px-2.5 py-1 bg-amber-200 hover:bg-amber-300 text-amber-900 font-bold rounded-lg text-[10px] transition-colors"
                >
                  {language === "en" ? "Dismiss" : (language === "hi" ? "बंद करें" : "कळाले")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Chat Messages Stream */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-100/70">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.sender === "user" ? "items-end" : "items-start"}`}
            >
              <div className="flex items-start gap-2 max-w-[90%]">
                {msg.sender === "munimji" && (
                  <img
                    src={munimji3DAvatar}
                    alt="Munimji"
                    className="w-7 h-7 rounded-lg object-cover border border-amber-300 shadow-xs shrink-0 mt-0.5"
                  />
                )}

                <div
                  className={`rounded-2xl px-4 py-3 shadow-xs ${
                    msg.sender === "user"
                      ? "bg-amber-600 text-white rounded-br-none"
                      : "bg-white text-slate-800 border border-slate-200/90 rounded-bl-none"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 mb-1">
                    <span className={`text-[10px] font-bold ${msg.sender === "user" ? "text-amber-200" : "text-amber-800"}`}>
                      {msg.sender === "user" ? (msg.isAudio ? t.userSpokenLabel : t.userLabel) : t.munimjiLabel}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {msg.sender === "munimji" && (
                        <button
                          type="button"
                          onClick={() => playMunimjiVoice(undefined, undefined, msg.text)}
                          className="p-1 text-amber-700/80 hover:text-amber-950 hover:bg-amber-100 rounded transition-colors"
                          title={language === "en" ? "Listen again (Male Voice)" : "पुन्हा ऐका (पुरुषी आवाज)"}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <span className={`text-[10px] ${msg.sender === "user" ? "text-amber-200" : "text-slate-400"}`}>
                        {msg.timestamp}
                      </span>
                    </div>
                  </div>

                  <p className="text-sm font-medium leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                </div>
              </div>

              {/* Render Interactive Display Cards */}
              {msg.cards && msg.cards.length > 0 && (
                <div className="w-full mt-2 space-y-2.5 pl-9">
                  {msg.cards.map((card, idx) => {
                    if (card.type === "product_list") {
                      return (
                        <MunimjiProductListCard
                          key={idx}
                          card={card}
                          language={language}
                          onApplyBillToEditor={onApplyBillToEditor}
                          onCloseDrawer={onClose}
                          onNavigateTab={onNavigateTab}
                          onSendTextQuery={(q) => handleProcessCommand({ text: q })}
                        />
                      );
                    }
                    return (
                      <div
                        key={idx}
                        className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-md hover:border-amber-300 transition-all text-slate-800"
                      >
                      {/* Card: MINI-BILL */}
                      {card.type === "mini_bill" && (
                        <div>
                          <div className="flex items-center justify-between border-b pb-2 mb-2">
                            <div className="flex items-center gap-2">
                              <Receipt className="w-4 h-4 text-amber-600" />
                              <span className="font-bold text-sm text-slate-900">{card.title}</span>
                            </div>
                            <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              card.data?.paymentMode === "cash" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                            }`}>
                              {card.data?.paymentMode === "cash" ? t.cash : t.credit}
                            </span>
                          </div>

                          <div className="text-xs text-slate-600 mb-2">
                            <span className="font-semibold text-slate-800">{t.customer} </span>
                            {card.data?.customerName || t.cash}
                          </div>

                          <div className="border rounded-lg overflow-hidden mb-3">
                            <table className="w-full text-xs">
                              <thead className="bg-slate-50 text-slate-500 font-medium">
                                <tr>
                                  <th className="p-1.5 text-left">{t.itemCol}</th>
                                  <th className="p-1.5 text-right">{t.qtyCol}</th>
                                  <th className="p-1.5 text-right">{t.rateCol}</th>
                                  <th className="p-1.5 text-right">{t.totalCol}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 font-medium">
                                {card.data?.items?.map((it: any, i: number) => (
                                  <tr key={i}>
                                    <td className="p-1.5 text-slate-800">{it.name}</td>
                                    <td className="p-1.5 text-right">{it.quantity} {it.unit || (language === "en" ? "PCS" : "नग")}</td>
                                    <td className="p-1.5 text-right">₹{it.price}</td>
                                    <td className="p-1.5 text-right font-bold text-slate-900">
                                      ₹{((it.quantity || 1) * (it.price || 0)).toFixed(2)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div className="flex items-center justify-between pt-1 border-t text-sm font-extrabold text-slate-900 mb-3">
                            <span>{t.totalAmount}</span>
                            <span className="text-amber-700 text-base">₹{card.data?.totalAmount || 0}</span>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            {onApplyBillToEditor && (
                              <button
                                onClick={() => {
                                  onApplyBillToEditor(card.data);
                                  onClose();
                                }}
                                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                                <span>{t.applyToBill}</span>
                              </button>
                            )}

                            <button
                              onClick={() => handleExecuteCardAction("CREATE_SALES_INVOICE", card.data)}
                              className="px-3 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold rounded-lg shadow-xs transition-all flex items-center justify-center gap-1.5"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{t.directSavePrint}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Card: STOCK ALERT / ITEM SAVED */}
                      {card.type === "stock_alert" && (
                        <div>
                          <div className="flex items-center justify-between border-b pb-2 mb-2.5">
                            <div className="flex items-center gap-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              <span className="font-bold text-sm text-slate-900">{card.title}</span>
                            </div>
                            <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded">
                              {card.data?.status === "added" ? (language === "en" ? "Saved in Store" : "डेटाबेसमध्ये सेव्ह") : (language === "en" ? "Stock Updated" : "साठा अपडेट")}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 mb-3">
                            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                              <div className="text-[10px] text-emerald-800 font-bold uppercase">{t.retail}</div>
                              <div className="text-base font-extrabold text-emerald-700 mt-0.5">
                                ₹{card.data?.salePrice ?? card.data?.newSalePrice ?? "0"}
                              </div>
                            </div>

                            <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                              <div className="text-[10px] text-amber-800 font-bold uppercase">{t.stock}</div>
                              <div className="text-base font-extrabold text-amber-800 mt-0.5">
                                {card.data?.stockQuantity ?? card.data?.newStock ?? card.data?.quantityChange ?? "0"} {card.data?.unit || (language === "en" ? "PCS" : "नग")}
                              </div>
                            </div>
                          </div>

                          {card.data?.purchasePrice > 0 && (
                            <div className="bg-slate-50 p-2 rounded-lg border border-slate-200 flex items-center justify-between text-xs mb-3">
                              <span className="text-slate-600 font-medium">
                                {t.costPrice} <strong className="text-slate-900">₹{card.data?.purchasePrice}</strong>
                              </span>
                            </div>
                          )}

                          <div className="flex items-center gap-2">
                            {onNavigateTab && (
                              <button
                                type="button"
                                onClick={() => {
                                  onNavigateTab("items");
                                  onClose();
                                }}
                                className="flex-1 py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-lg transition-colors text-center"
                              >
                                {language === "en" ? "View in Inventory" : "इन्व्हेंटरीमध्ये बघा"}
                              </button>
                            )}
                            {onApplyBillToEditor && (
                              <button
                                type="button"
                                onClick={() => {
                                  onApplyBillToEditor({
                                    items: [{
                                      name: card.data?.itemName || "Item",
                                      quantity: 1,
                                      price: Number(card.data?.salePrice || 100),
                                      unit: card.data?.unit || "PCS"
                                    }]
                                  });
                                  onClose();
                                }}
                                className="flex-1 py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition-colors text-center"
                              >
                                {language === "en" ? "Quick Bill" : "याचे बिल बनवा"}
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Card: PRICE GUIDE */}
                      {card.type === "price_guide" && (
                        <div>
                          <div className="flex items-center justify-between border-b pb-2 mb-2.5">
                            <div className="flex items-center gap-2">
                              <Tag className="w-4 h-4 text-emerald-600" />
                              <span className="font-bold text-sm text-slate-900">{card.title}</span>
                            </div>
                            <span className="text-[11px] font-semibold text-slate-500">
                              {t.stock} {card.data?.stockOnHand ?? "-"} {card.data?.unit || (language === "en" ? "PCS" : "नग")}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 mb-3">
                            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                              <div className="text-[10px] text-emerald-800 font-bold uppercase">{t.retail}</div>
                              <div className="text-base font-extrabold text-emerald-700 mt-0.5">
                                ₹{card.data?.retailPrice ?? "N/A"}
                              </div>
                              <div className="text-[10px] text-emerald-600">{t.margin} {card.data?.retailMargin || "25%"}</div>
                            </div>

                            <div className="bg-blue-50 border border-blue-200 rounded-lg p-2.5">
                              <div className="text-[10px] text-blue-800 font-bold uppercase">{t.wholesale}</div>
                              <div className="text-base font-extrabold text-blue-700 mt-0.5">
                                ₹{card.data?.wholesalePrice ?? "N/A"}
                              </div>
                              <div className="text-[10px] text-blue-600">{t.forBulk}</div>
                            </div>
                          </div>

                          <div className="bg-slate-50 p-2 rounded-lg border border-slate-200 flex items-center justify-between text-xs">
                            <span className="text-slate-600 font-medium">
                              {t.costPrice} <strong className="text-slate-900">₹{card.data?.purchasePrice ?? "N/A"}</strong>
                            </span>
                            <span className="text-rose-700 font-bold bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                              {t.bottomLine} ₹{card.data?.bottomLinePrice ?? "N/A"}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 italic mt-1.5">
                            {t.floorNotice}
                          </p>
                        </div>
                      )}

                      {/* Card: SUPPLIER COMPARISON */}
                      {card.type === "supplier_comparison" && (
                        <div>
                          <div className="flex items-center justify-between border-b pb-2 mb-2">
                            <div className="flex items-center gap-2">
                              <TrendingDown className="w-4 h-4 text-emerald-600" />
                              <span className="font-bold text-sm text-slate-900">{card.title}</span>
                            </div>
                            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                              {t.cheapestOption}
                            </span>
                          </div>

                          <div className="space-y-1.5 mb-2">
                            {card.data?.suppliers?.map((sup: any, sIdx: number) => (
                              <div
                                key={sIdx}
                                className={`flex items-center justify-between p-2 rounded-lg text-xs border ${
                                  sup.isCheapest
                                    ? "bg-emerald-50/80 border-emerald-300 font-semibold text-emerald-950"
                                    : "bg-slate-50 border-slate-200 text-slate-700"
                                }`}
                              >
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span>{sup.name}</span>
                                    {sup.isCheapest && (
                                      <span className="text-[9px] bg-emerald-600 text-white px-1.5 py-0.2 rounded font-extrabold">
                                        BEST
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-slate-400">{sup.lastPurchaseDate}</div>
                                </div>
                                <div className="text-right">
                                  <div className="font-extrabold text-sm">₹{sup.rate}</div>
                                  {sup.difference && (
                                    <div className="text-[10px] text-rose-600">+{sup.difference}</div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                          {card.data?.recommendation && (
                            <p className="text-xs text-emerald-800 font-medium bg-emerald-50 p-2 rounded border border-emerald-200">
                              💡 {card.data?.recommendation}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Card: RESTAURANT TABLES LIST */}
                      {card.type === "table_list" && (
                        <div>
                          <div className="flex items-center justify-between border-b pb-2 mb-2.5">
                            <div className="flex items-center gap-2">
                              <UtensilsCrossed className="w-4 h-4 text-amber-600" />
                              <span className="font-bold text-sm text-slate-900">{card.title}</span>
                            </div>
                            <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                              {Array.isArray(card.data?.tables) ? card.data.tables.length : 0} Tables
                            </span>
                          </div>

                          {Array.isArray(card.data?.tables) && card.data.tables.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2.5">
                              {card.data.tables.map((tbl: any) => {
                                const isOccupied = tbl.status === "occupied";
                                const isCleaning = tbl.status === "cleaning";
                                const isReserved = tbl.status === "reserved";
                                const badgeClass = isOccupied
                                  ? "bg-amber-100 text-amber-900 border-amber-300"
                                  : isCleaning
                                  ? "bg-sky-100 text-sky-900 border-sky-300"
                                  : isReserved
                                  ? "bg-purple-100 text-purple-900 border-purple-300"
                                  : "bg-emerald-100 text-emerald-900 border-emerald-300";

                                return (
                                  <div key={tbl.id || tbl.tableNumber} className={`p-2.5 rounded-xl border text-xs ${badgeClass}`}>
                                    <div className="flex items-center justify-between gap-2 mb-1">
                                      <span className="font-extrabold text-sm">{tbl.tableNumber}</span>
                                      <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/80">
                                        {tbl.status}
                                      </span>
                                    </div>
                                    <div className="text-[11px] opacity-85 mb-1.5">
                                      {tbl.section || "Main Dining"} • {tbl.capacity || 4} seats
                                    </div>
                                    {isOccupied && (
                                      <div className="bg-white/80 rounded-lg p-1.5 mb-2 text-[11px]">
                                        <div className="font-bold text-slate-900">
                                          Running Bill: ₹{Number(tbl.currentOrderTotal || 0).toFixed(2)}
                                        </div>
                                        {tbl.runningItemsSummary && (
                                          <div className="text-slate-600 truncate">{tbl.runningItemsSummary}</div>
                                        )}
                                      </div>
                                    )}
                                    <div className="flex items-center gap-1.5">
                                      {onOpenTablePOS && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const fullTbl = dbState?.tables?.find(t => t.id === tbl.id || t.tableNumber === tbl.tableNumber) || tbl;
                                            onOpenTablePOS(fullTbl as RestaurantTable);
                                            onClose();
                                          }}
                                          className="flex-1 py-1 px-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold transition-colors"
                                        >
                                          {isOccupied ? "Open Bill" : "Take Order"}
                                        </button>
                                      )}
                                      {isCleaning && (
                                        <button
                                          type="button"
                                          onClick={() => handleExecuteCardAction("UPDATE_TABLE_STATUS", { tableId: tbl.id, tableNumber: tbl.tableNumber, status: "available" })}
                                          className="py-1 px-2 bg-sky-700 hover:bg-sky-800 text-white rounded-lg text-[11px] font-bold transition-colors"
                                        >
                                          Mark Cleaned
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-xs text-slate-500 mb-2">No dining tables configured yet.</p>
                          )}

                          {onNavigateTab && (
                            <button
                              type="button"
                              onClick={() => {
                                onNavigateTab("tables");
                                onClose();
                              }}
                              className="w-full py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-lg transition-colors text-center"
                            >
                              {language === "en" ? "Open Restaurant Tables Floor" : "रेस्टॉरंट टेबल्स पेज उघडा"}
                            </button>
                          )}
                        </div>
                      )}

                      {/* Card: PROMOTIONAL OFFER / SCHEME */}
                      {card.type === "offer_card" && (
                        <div>
                          <div className="flex items-center justify-between border-b pb-2 mb-2">
                            <div className="flex items-center gap-2">
                              <Tag className="w-4 h-4 text-emerald-600" />
                              <span className="font-bold text-sm text-slate-900">{card.title}</span>
                            </div>
                          </div>
                          <div className="text-xs text-slate-700 space-y-1.5">
                            {Array.isArray(card.data?.offers) ? (
                              card.data.offers.map((of: any, oi: number) => (
                                <div key={oi} className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                                  <span className="font-bold text-emerald-950">{of.title}</span>
                                  <span className="text-[11px] font-extrabold text-emerald-700">{of.type}</span>
                                </div>
                              ))
                            ) : (
                              <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 font-semibold text-emerald-950">
                                {card.data?.title || "Active Store Scheme"}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Card: LEAKAGE / TEST */}
                      {(card.type === "leakage_report" || card.type === "test_report") && (
                        <div>
                          <div className="flex items-center justify-between border-b pb-2 mb-2">
                            <span className="font-bold text-sm text-slate-900">{card.title}</span>
                            <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                              {language === "en" ? "Verified" : "तपासणी अहवाल"}
                            </span>
                          </div>
                          <div className="text-xs text-slate-700 space-y-1">
                            {card.data?.points?.map((pt: string, pIdx: number) => (
                              <div key={pIdx} className="flex items-start gap-1.5">
                                <span className="text-amber-500 font-bold">•</span>
                                <span>{pt}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              )}
            </div>
          ))}

          {/* Live Subtitle while recording */}
          {isRecording && (
            <div className="flex items-center gap-3 bg-amber-50 border border-amber-300 rounded-2xl p-3 shadow-sm animate-pulse">
              <div className="w-8 h-8 rounded-full bg-rose-500 flex items-center justify-center text-white shrink-0">
                <Mic className="w-4 h-4 animate-bounce" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-rose-600 mb-1">
                  <span>{t.listeningNotice}</span>
                  <span className="font-mono">{audioVolume}%</span>
                </div>
                <div id="munimji-live-transcript" className="text-xs text-slate-800 font-medium">
                  {liveInterimText || t.speakingNotice}
                </div>
              </div>
            </div>
          )}

          {/* Processing Indicator */}
          {isProcessing && !isRecording && (
            <div className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-sm w-fit">
              <RefreshCw className="w-4 h-4 text-amber-600 animate-spin" />
              <span className="text-xs font-bold text-slate-700">
                {t.processing}
              </span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Bottom Input & Microphone Controls */}
        <div className="p-3.5 bg-white border-t border-slate-200">
          <form onSubmit={handleSubmitText} className="flex items-center gap-2">
            {/* Hidden Photo File Input for Bill & Items List Scan */}
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handlePhotoUpload}
              className="hidden"
            />

            {/* Live Camera / Webcam Scanner Button */}
            <button
              type="button"
              disabled={isProcessing || isRecording}
              onClick={() => setIsCameraScannerOpen(true)}
              className="p-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition shadow-xs flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
              title="Live Camera Scan"
            >
              <Camera className="w-4 h-4 text-emerald-700" />
            </button>

            {/* Photo / File Upload Button */}
            <button
              type="button"
              disabled={isProcessing || isRecording}
              onClick={() => photoInputRef.current?.click()}
              className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition shadow-xs flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
              title="Upload Photo / PDF"
            >
              <Upload className="w-4 h-4 text-slate-700" />
            </button>

            {/* ELECTRON-PROOF VOICE RECORDING BUTTON */}
            <button
              id="munimji-mic-btn"
              type="button"
              onClick={() => {
                if (isRecording) {
                  stopRecording();
                } else {
                  startRecording();
                }
              }}
              className={`p-3 rounded-xl transition-all shadow-md flex items-center justify-center shrink-0 ${
                isRecording
                  ? "bg-rose-600 text-white ring-4 ring-rose-200 animate-pulse scale-105"
                  : "bg-amber-500 hover:bg-amber-600 text-white"
              }`}
              title={isRecording ? "Stop recording" : "Start speaking"}
            >
              {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {/* Text Input */}
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={isRecording ? t.listeningNotice : (language === "en" ? "Type command or scan bill photo..." : (language === "hi" ? "आदेश टाइप करें या बिल फोटो स्कैन करें..." : "आदेश टाइप करा किंवा बिलाचा फोटो स्कॅन करा..."))}
              disabled={isRecording || isProcessing}
              className="flex-1 bg-slate-50 border border-slate-300 focus:border-amber-500 focus:bg-white focus:ring-1 focus:ring-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 outline-none transition-all"
            />

            {/* Send Button */}
            <button
              type="submit"
              disabled={!inputText.trim() || isProcessing || isRecording}
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 disabled:bg-slate-200 text-white disabled:text-slate-400 transition-colors shrink-0 shadow-sm"
              title="Send"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          <div className="flex items-center justify-between mt-2 text-[10px] text-slate-500 px-1 font-medium">
            <span>{t.shortcutHint}</span>
            <span className="text-amber-800 font-bold uppercase">{language}</span>
          </div>
        </div>
      </div>

      {/* Live Camera Scanner Modal for Munimji */}
      <CameraScannerModal
        isOpen={isCameraScannerOpen}
        onClose={() => setIsCameraScannerOpen(false)}
        onCapture={(file, base64) => processScannedDocument(file, base64, true)}
        title={language === "en" ? "Munimji: Scan Bill or Item List with Camera" : "मुनीमजी: कॅमेऱ्याने बिल किंवा यादी स्कॅन करा"}
        description={language === "en" ? "Hold invoice or rough list before camera and capture. Munimji will automatically read and extract entries." : "बिलाचा किंवा कच्च्या यादीचा फोटो कॅमेरासमोर धरा आणि कॅप्चर करा. मुनीमजी आपोआप वाचून बिल तयार करतील."}
      />
    </>
  );
}
