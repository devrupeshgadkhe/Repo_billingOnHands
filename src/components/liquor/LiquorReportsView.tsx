/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Download,
  Printer,
  Filter,
  RefreshCw,
  AlertTriangle,
  Search
} from "lucide-react";
import {
  LiquorFullStateResponse,
  LiquorPrintPayload,
  LiquorReportCatalogItem,
  LiquorReportResponse,
  downloadLiquorCsv,
  formatSummaryLabel,
  formatSummaryValue,
  liquorFetch,
  todayIso
} from "./liquorApi";

interface LiquorReportsViewProps {
  state: LiquorFullStateResponse;
  token: string;
  onPrint: (payload: LiquorPrintPayload) => void;
}

export default function LiquorReportsView({ state, token, onPrint }: LiquorReportsViewProps) {
  const [catalog, setCatalog] = useState<LiquorReportCatalogItem[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>("daily_closing_summary");
  const [fromDate, setFromDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(1);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const [toDate, setToDate] = useState<string>(todayIso());
  const [supplierId, setSupplierId] = useState<string>("");
  const [partyId, setPartyId] = useState<string>("");
  const [category, setCategory] = useState<string>("");
  const [brandName, setBrandName] = useState<string>("");
  const [sizeMl, setSizeMl] = useState<string>("");
  const [productId, setProductId] = useState<string>("");
  const [searchText, setSearchText] = useState<string>("");

  const [report, setReport] = useState<LiquorReportResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    liquorFetch<{ catalog: LiquorReportCatalogItem[] }>("/reports/catalog", token)
      .then((res) => {
        setCatalog(res.catalog || []);
        if (res.catalog?.length && !res.catalog.some(c => c.key === selectedKey)) {
          setSelectedKey(res.catalog[0].key);
        }
      })
      .catch((err) => setErrorMsg(err.message || "Failed to load report catalog."));
  }, [token]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    if (supplierId) params.set("supplierId", supplierId);
    if (partyId) params.set("partyId", partyId);
    if (category) params.set("category", category);
    if (brandName) params.set("brandName", brandName);
    if (sizeMl) params.set("sizeMl", sizeMl);
    if (productId) params.set("productId", productId);
    return params.toString();
  }, [fromDate, toDate, supplierId, partyId, category, brandName, sizeMl, productId]);

  const loadReport = async () => {
    if (!selectedKey) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await liquorFetch<LiquorReportResponse>(
        `/reports/${encodeURIComponent(selectedKey)}?${queryString}`,
        token
      );
      setReport(data);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to generate report.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [selectedKey, queryString]);

  const uniqueCategories = useMemo(
    () => Array.from(new Set(state.products.map(p => p.category))).sort(),
    [state.products]
  );
  const uniqueBrands = useMemo(
    () => Array.from(new Set(state.products.map(p => p.brandName))).sort(),
    [state.products]
  );
  const uniqueSizes = useMemo(
    () => Array.from(new Set(state.products.map(p => p.sizeMl))).sort((a, b) => a - b),
    [state.products]
  );

  const groupedCatalog = useMemo(() => {
    const groups = new Map<string, LiquorReportCatalogItem[]>();
    for (const item of catalog) {
      const grp = item.group || "Reports";
      if (!groups.has(grp)) groups.set(grp, []);
      groups.get(grp)!.push(item);
    }
    return Array.from(groups.entries());
  }, [catalog]);

  const filteredRows = useMemo(() => {
    if (!report) return [];
    const q = searchText.trim().toLowerCase();
    if (!q) return report.rows;
    return report.rows.filter(r =>
      Object.values(r).some(v => String(v ?? "").toLowerCase().includes(q))
    );
  }, [report, searchText]);

  const handleExportCsv = async () => {
    try {
      await downloadLiquorCsv(
        `/reports/${encodeURIComponent(selectedKey)}/export?${queryString}`,
        token,
        `${selectedKey}_${todayIso()}.csv`
      );
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to export CSV.");
    }
  };

  return (
    <div id="liquor-reports-view" className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Liquor Shop Reports & Analytics ({catalog.length || 19} Reports)</h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time Stock, Purchase, TCS, Wholesale, Counter, Financial, Variance, Profit Margin & Audit reports from live store data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadReport}
            disabled={loading}
            className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            id="liquor-report-export-csv-btn"
            onClick={handleExportCsv}
            disabled={!report}
            className="px-3 py-2 border border-emerald-600 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            id="liquor-report-print-btn"
            onClick={() => report && onPrint({ kind: "report", report })}
            disabled={!report}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Report Catalog Selector */}
        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-slate-700" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">Select Report</h2>
          </div>
          <div className="p-2 space-y-3 max-h-[680px] overflow-y-auto">
            {groupedCatalog.map(([groupName, items]) => (
              <div key={groupName}>
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {groupName}
                </div>
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const active = item.key === selectedKey;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        data-report-key={item.key}
                        onClick={() => setSelectedKey(item.key)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition cursor-pointer ${
                          active
                            ? "bg-slate-900 text-white font-semibold"
                            : "text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {item.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Report Content Pane */}
        <div className="lg:col-span-9 space-y-4">
          {/* Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <Filter className="w-3.5 h-3.5" />
              <span>Report Filters</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">From Date</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">To Date</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Supplier</label>
                <select
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">All Suppliers</option>
                  {state.suppliers.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Wholesale Party</label>
                <select
                  value={partyId}
                  onChange={(e) => setPartyId(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">All Parties</option>
                  {state.wholesaleParties.map(w => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">All Categories</option>
                  {uniqueCategories.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Brand</label>
                <select
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">All Brands</option>
                  {uniqueBrands.map(b => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Size (ml)</label>
                <select
                  value={sizeMl}
                  onChange={(e) => setSizeMl(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                >
                  <option value="">All Sizes</option>
                  {uniqueSizes.map(s => (
                    <option key={s} value={String(s)}>{s} ml</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Product / SKU</label>
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">All SKUs</option>
                  {state.products.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.brandName} {p.productName} ({p.sizeLabel})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Report Output */}
          {report && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{report.title}</h3>
                    <p className="text-xs text-slate-500">{report.subtitle}</p>
                  </div>
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="Filter rows..."
                      className="w-full pl-8 pr-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                </div>

                {report.summary && Object.keys(report.summary).length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
                    {Object.entries(report.summary).map(([sKey, sVal]) => (
                      <div key={sKey} className="bg-slate-50 border border-slate-200/80 rounded-lg p-3">
                        <div className="text-[10px] font-bold uppercase text-slate-500">
                          {formatSummaryLabel(sKey)}
                        </div>
                        <div className="text-sm font-bold font-mono text-slate-900 mt-1">
                          {formatSummaryValue(sKey, sVal)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                        {report.columns.map((col) => (
                          <th
                            key={col.key}
                            className={`py-2.5 px-3 whitespace-nowrap ${
                              col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : "text-left"
                            }`}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={Math.max(1, report.columns.length)} className="py-8 text-center text-slate-500">
                            No matching records found for selected period and filters.
                          </td>
                        </tr>
                      ) : (
                        filteredRows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-50/70">
                            {report.columns.map((col) => (
                              <td
                                key={col.key}
                                className={`py-2 px-3 whitespace-nowrap ${
                                  col.align === "right"
                                    ? "text-right font-mono"
                                    : col.align === "center"
                                    ? "text-center"
                                    : "text-left"
                                }`}
                              >
                                {row[col.key] ?? "-"}
                              </td>
                            ))}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
