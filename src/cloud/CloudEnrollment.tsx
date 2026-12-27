/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ClipboardCopy,
  Cloud,
  Database,
  Key,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Store,
  Unlock,
  UserPlus
} from "lucide-react";

interface EnrollmentStatusMeta {
  cloudDatabaseConfigured: boolean;
  cloudOnly?: boolean;
  requiresDeveloperEnvSetup?: boolean;
  envDevConfigured: boolean;
  envPasscodeConfigured: boolean;
  adminClaimed: boolean;
  claimedUsername?: string | null;
  requiresFirstRunClaim: boolean;
}

interface EnrolledCustomer {
  clientId: string;
  tenantId: string;
  shopId: string;
  licenseKey: string;
  activationToken?: string;
  customerName: string;
  tenantSlug: string;
  shopName: string;
  shopCode: string;
  businessType: string;
  operationMode: "retail" | "wholesale" | "both";
  planTier: "local" | "remote" | "remote_enterprise";
  status: "active" | "grace" | "suspended" | "cancelled";
  ownerName: string;
  ownerEmail: string;
  ownerUsername?: string;
  maxShops: number;
  maxDevices: number;
  cloudProvisioned: boolean;
  provisioningNote: string;
  createdAt: string;
}

interface LocalInstanceState {
  installLock: {
    businessModeLocked: boolean;
    businessType: string | null;
  };
  cloudSync: {
    clientId: string;
    deviceId: string;
    deviceName: string;
    planTier: "local" | "remote" | "remote_enterprise";
    cloudSyncEnabled: boolean;
    subscriptionStatus: "inactive" | "active" | "grace" | "suspended" | "cancelled";
    cloudApiBaseUrl: string;
    tenantId: string;
    shopId: string;
    licenseKey: string | null;
    licensedBusinessType: string | null;
    maxShops: number;
    maxDevices: number;
    entitlementSource: string;
    outboxPendingCount: number;
  };
}

const BUSINESS_MODE_OPTIONS = [
  { value: "restaurant", label: "Restaurant, Cafe & Cloud Kitchen" },
  { value: "liquor_shop", label: "Liquor Shop / Beer Bar / Permit Room" },
  { value: "wine_shop", label: "Wine Shop & Distillery Outlet" },
  { value: "kirana", label: "Kirana & Grocery Supermart" },
  { value: "medical", label: "Medical Store & Pharmacy" },
  { value: "krishi_seva", label: "Krishi Seva Kendra (Agri Inputs)" },
  { value: "garment", label: "Garment, Textile & Footwear" },
  { value: "electronics", label: "Electronics & Mobile Showroom" },
  { value: "mall", label: "Departmental Store / Supermarket" },
  { value: "service_center", label: "Service Centre & Repair Workshop" },
  { value: "general", label: "General Retail & Wholesale" }
];

interface CloudEnrollmentProps {
  onBackToLogin: () => void;
}

export default function CloudEnrollment({ onBackToLogin }: CloudEnrollmentProps) {
  const [statusMeta, setStatusMeta] = useState<EnrollmentStatusMeta | null>(null);
  // Bearer token stays strictly in React memory (never persisted to browser storage)
  const [devToken, setDevToken] = useState<string>("");
  const [devActor, setDevActor] = useState<string>("");
  const [activeTab, setActiveTab] = useState<"customers" | "instance">("customers");

  const [devUsername, setDevUsername] = useState("developer");
  const [devPassword, setDevPassword] = useState("");
  const [claimUsername, setClaimUsername] = useState("developer");
  const [claimPasscode, setClaimPasscode] = useState("");

  const [customers, setCustomers] = useState<EnrolledCustomer[]>([]);
  const [localInstance, setLocalInstance] = useState<LocalInstanceState | null>(null);
  const [instanceForm, setInstanceForm] = useState({
    clientId: "",
    planTier: "local" as "local" | "remote" | "remote_enterprise",
    subscriptionStatus: "inactive" as "inactive" | "active" | "grace" | "suspended" | "cancelled",
    businessType: "general",
    cloudApiBaseUrl: "",
    tenantId: "",
    shopId: ""
  });
  const [lastIssuedToken, setLastIssuedToken] = useState<string>("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [form, setForm] = useState({
    customerName: "",
    shopName: "",
    shopCode: "MAIN-01",
    businessType: "restaurant",
    operationMode: "both" as "retail" | "wholesale" | "both",
    planTier: "remote" as "local" | "remote" | "remote_enterprise",
    ownerName: "",
    ownerUsername: "",
    ownerEmail: "",
    ownerPassword: "",
    maxShops: "1",
    maxDevices: "3"
  });

  const loadMeta = async () => {
    try {
      const r = await fetch("/api/enrollment/status", { cache: "no-store" });
      if (r.ok) {
        const d = (await r.json()) as EnrollmentStatusMeta;
        setStatusMeta(d);
        if (d.claimedUsername) {
          setDevUsername(d.claimedUsername);
        }
      }
    } catch {
      setError("Unable to reach Developer Portal server.");
    }
  };

  const loadCustomers = async (tokenOverride?: string) => {
    const activeToken = tokenOverride || devToken;
    if (!activeToken) return;
    setBusy(true);
    try {
      const r = await fetch("/api/enrollment/customers", {
        headers: { Authorization: `Bearer ${activeToken}` },
        cache: "no-store"
      });
      const d = await r.json();
      if (!r.ok) {
        if (r.status === 401) setDevToken("");
        throw new Error(d.error || "Unable to fetch enrolled customers.");
      }
      setCustomers(Array.isArray(d.customers) ? d.customers : []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load customer list.");
    } finally {
      setBusy(false);
    }
  };

  const loadLocalInstance = async (tokenOverride?: string) => {
    const activeToken = tokenOverride || devToken;
    if (!activeToken) return;
    try {
      const r = await fetch("/api/enrollment/local-instance", {
        headers: { Authorization: `Bearer ${activeToken}` },
        cache: "no-store"
      });
      if (r.ok) {
        const d = (await r.json()) as LocalInstanceState;
        setLocalInstance(d);
        setInstanceForm({
          clientId: "",
          planTier: d.cloudSync.planTier,
          subscriptionStatus: d.cloudSync.subscriptionStatus,
          businessType: d.installLock.businessType || d.cloudSync.licensedBusinessType || "general",
          cloudApiBaseUrl: d.cloudSync.cloudApiBaseUrl || "",
          tenantId: d.cloudSync.tenantId || "",
          shopId: d.cloudSync.shopId || ""
        });
      }
    } catch {}
  };

  useEffect(() => {
    void loadMeta();
  }, []);

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const r = await fetch("/api/enrollment/claim-admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: claimUsername.trim() || "developer",
          passcode: claimPasscode
        })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Unable to claim developer super-admin account.");
      setClaimPasscode("");
      setDevToken(d.token);
      setDevActor(d.actor || d.username || "developer");
      await loadMeta();
      await Promise.all([loadCustomers(d.token), loadLocalInstance(d.token)]);
      setMessage("Developer Super-Admin credentials saved. Only you can enroll customers and switch application modes.");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to claim developer credentials.");
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const r = await fetch("/api/enrollment/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: devUsername.trim(),
          password: devPassword
        })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Developer authentication failed.");
      setDevPassword("");
      setDevToken(d.token);
      setDevActor(d.actor || d.username || "developer");
      await Promise.all([loadCustomers(d.token), loadLocalInstance(d.token)]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Developer sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleEnrollCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!devToken) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const r = await fetch("/api/enrollment/customers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${devToken}`
        },
        body: JSON.stringify({
          ...form,
          maxShops: Number(form.maxShops) || 1,
          maxDevices: Number(form.maxDevices) || 3
        })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Customer enrollment failed.");
      setMessage(
        `Enrolled "${d.customer.customerName}" • Client ID: ${d.customer.clientId} • Plan: ${d.customer.planTier} • License: ${d.customer.licenseKey}`
      );
      setForm({
        customerName: "",
        shopName: "",
        shopCode: "MAIN-01",
        businessType: "restaurant",
        operationMode: "both",
        planTier: "remote",
        ownerName: "",
        ownerUsername: "",
        ownerEmail: "",
        ownerPassword: "",
        maxShops: "1",
        maxDevices: "3"
      });
      await loadCustomers();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to enroll customer.");
    } finally {
      setBusy(false);
    }
  };

  const handleCustomerUpdate = async (
    cust: EnrolledCustomer,
    patch: Partial<Pick<EnrolledCustomer, "status" | "planTier" | "businessType">>
  ) => {
    if (!devToken) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const r = await fetch(`/api/enrollment/customers/${encodeURIComponent(cust.clientId)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${devToken}`
        },
        body: JSON.stringify(patch)
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Failed to update customer mode/status.");
      setMessage(`Updated ${cust.clientId}: Plan=${d.customer.planTier}, Status=${d.customer.status}. Signed activation key refreshed.`);
      await loadCustomers();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Customer update failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleApplyToInstance = async (unlockOnly = false) => {
    if (!devToken) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const r = await fetch("/api/enrollment/local-instance/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${devToken}`
        },
        body: JSON.stringify(
          unlockOnly
            ? { unlockBusinessMode: true, planTier: "local", subscriptionStatus: "inactive" }
            : {
                clientId: instanceForm.clientId || undefined,
                planTier: instanceForm.planTier,
                subscriptionStatus: instanceForm.subscriptionStatus,
                businessType: instanceForm.businessType,
                cloudApiBaseUrl: instanceForm.cloudApiBaseUrl,
                tenantId: instanceForm.tenantId || undefined,
                shopId: instanceForm.shopId || undefined
              }
        )
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Failed to update local instance mode.");
      setLastIssuedToken(d.activationToken || "");
      await loadLocalInstance();
      setMessage(
        unlockOnly
          ? "Installation business mode lock cleared by Developer Super-Admin."
          : `Instance updated: Plan=${d.config.planTier}, Vertical=${d.installLock?.businessType || instanceForm.businessType}.`
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to apply mode override.");
    } finally {
      setBusy(false);
    }
  };

  const copyActivationKey = (c: EnrolledCustomer) => {
    const token = c.activationToken || "";
    void navigator.clipboard?.writeText(token);
    setCopiedId(`key_${c.clientId}`);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const copySyncIds = (c: EnrolledCustomer) => {
    const snippet = `Client ID: ${c.clientId}\nTenant ID: ${c.tenantId}\nShop ID: ${c.shopId}\nLicense Key: ${c.licenseKey}\nActivation Key: ${c.activationToken || ""}\nOwner Login: ${c.ownerUsername || c.ownerEmail}`;
    void navigator.clipboard?.writeText(snippet);
    setCopiedId(c.clientId);
    setTimeout(() => setCopiedId(null), 2500);
  };

  if (!statusMeta) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
          <span>Loading Developer Super-Admin Portal...</span>
        </div>
      </div>
    );
  }

  if (!devToken) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-900 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 p-7 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-slate-900 text-emerald-400 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Billing On Hand • Super Admin</p>
                <h1 className="text-lg font-black text-slate-900">Developer Portal & Mode Control</h1>
              </div>
            </div>
            <button
              type="button"
              onClick={onBackToLogin}
              className="text-xs font-bold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Cloud Sign In
            </button>
          </div>

          <div className={`p-3 rounded-xl border text-xs ${
            statusMeta.cloudDatabaseConfigured
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-amber-50 border-amber-200 text-amber-900"
          }`}>
            <div className="font-bold flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span>
                {statusMeta.cloudDatabaseConfigured
                  ? "Multi-Device Cloud Registry Active (PostgreSQL)"
                  : statusMeta.cloudOnly
                    ? "Developer Control Database Not Configured (BOH_CONTROL_DATABASE_URL)"
                    : "Local Registry Mode (CLOUD_DATABASE_URL not set)"}
              </span>
            </div>
            <p className="text-[11px] mt-1 opacity-90">
              {statusMeta.cloudDatabaseConfigured
                ? "Sign in with your Developer credentials from any device to enroll customers, issue Activation Keys, and manage Cloud/Local plans."
                : statusMeta.cloudOnly
                  ? "Connect the private Developer Control Database using BOH_CONTROL_DATABASE_URL. Do not use the customer runtime database credentials for this privileged connection."
                  : "Enroll customers and issue signed Activation Keys locally. Store owners cannot access or change plan modes."}
            </p>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {statusMeta.requiresDeveloperEnvSetup ? (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 space-y-2">
              <strong>Developer credentials need secure setup.</strong>
              <p>This is the private Pradipayan company portal. Configure BOH_DEV_USERNAME and BOH_DEV_PASSWORD in the Vercel environment, and BOH_CONTROL_DATABASE_URL with the dedicated privileged control-database connection. The cloud portal will not save its only administrator password in temporary serverless storage.</p>
            </div>
          ) : statusMeta.requiresFirstRunClaim ? (
            <form onSubmit={handleClaimAdmin} className="space-y-4">
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-950">
                <strong>First-Time Developer Setup:</strong> Create your Developer Super-Admin username & password. Store owners cannot bypass or access this portal.
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Developer Username or Email
                </label>
                <input
                  id="dev-claim-username"
                  type="text"
                  required
                  value={claimUsername}
                  onChange={(e) => setClaimUsername(e.target.value)}
                  placeholder="developer"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Developer Password / Passcode
                </label>
                <input
                  id="dev-claim-password"
                  type="password"
                  required
                  minLength={6}
                  value={claimPasscode}
                  onChange={(e) => setClaimPasscode(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-xs"
                />
              </div>
              <button
                id="dev-claim-submit"
                type="submit"
                disabled={busy}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs uppercase tracking-wider cursor-pointer"
              >
                {busy ? "Setting Up Developer Account..." : "Set Developer Credentials & Enter"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleUnlock} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Developer Username / Email
                </label>
                <input
                  id="dev-login-username"
                  type="text"
                  value={devUsername}
                  onChange={(e) => setDevUsername(e.target.value)}
                  placeholder="developer"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Developer Password / Passcode
                </label>
                <input
                  id="dev-login-password"
                  type="password"
                  required
                  value={devPassword}
                  onChange={(e) => setDevPassword(e.target.value)}
                  placeholder="Enter developer password"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-xs"
                />
              </div>

              <button
                id="dev-login-submit"
                type="submit"
                disabled={busy}
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{busy ? "Verifying Developer..." : "Sign In as Developer Super-Admin"}</span>
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
            <span className="inline-flex items-center gap-1">
              <KeyRound className="w-3.5 h-3.5" /> Developer-Only Control Plane
            </span>
            <a href="/" className="font-bold text-indigo-600 hover:underline">
              Store POS Login
            </a>
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans">
      <header className="bg-slate-900 text-white border-b border-slate-800 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              Developer Super-Admin • {devActor || "developer"}
            </p>
            <h1 className="text-lg font-black">Customer Enrollment, Licensing & Mode Control</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("customers")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
              activeTab === "customers" ? "bg-emerald-600 text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Customers & Licenses
          </button>
          {!statusMeta.cloudOnly && (
            <button
              type="button"
              onClick={() => {
                setActiveTab("instance");
                void loadLocalInstance();
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "instance" ? "bg-indigo-600 text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              This Instance Control
            </button>
          )}
          <span className={`px-3 py-1 rounded-lg text-[11px] font-bold border ${
            statusMeta.cloudDatabaseConfigured
              ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-300"
              : "bg-amber-950/60 border-amber-500/40 text-amber-300"
          }`}>
            {statusMeta.cloudDatabaseConfigured ? "PostgreSQL Connected" : "Local Registry Mode"}
          </span>
          <button
            type="button"
            onClick={async () => {
              try {
                await fetch("/api/enrollment/logout", {
                  method: "POST",
                  headers: { Authorization: `Bearer ${devToken}` }
                });
              } finally {
                setDevToken("");
                setDevActor("");
                setCustomers([]);
                setLocalInstance(null);
                setLastIssuedToken("");
                setMessage("Developer session signed out.");
              }
            }}
            className="px-3 py-1.5 bg-rose-900/60 hover:bg-rose-800 text-xs font-bold rounded-lg cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        {error && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {activeTab === "customers" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Enroll New Customer */}
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <Plus className="w-5 h-5 text-emerald-600" />
                <div>
                  <h2 className="font-black text-sm text-slate-900">Enroll Customer & Issue License</h2>
                  <p className="text-[11px] text-slate-500">
                    Generates Client ID, Tenant/Shop UUIDs & signed Activation Key (BOH1...).
                  </p>
                </div>
              </div>

              <form onSubmit={handleEnrollCustomer} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Business / Company Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    placeholder="e.g. Hotel Green Leaf Hospitality"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Primary Shop / Branch Name
                    </label>
                    <input
                      type="text"
                      value={form.shopName}
                      onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                      placeholder="Defaults to company name"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Branch Code
                    </label>
                    <input
                      type="text"
                      value={form.shopCode}
                      onChange={(e) => setForm({ ...form, shopCode: e.target.value.toUpperCase() })}
                      placeholder="MAIN-01"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Licensed Vertical *
                    </label>
                    <select
                      value={form.businessType}
                      onChange={(e) => setForm({ ...form, businessType: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                    >
                      {BUSINESS_MODE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Application Mode / Plan *
                    </label>
                    <select
                      value={form.planTier}
                      onChange={(e) => setForm({ ...form, planTier: e.target.value as EnrolledCustomer["planTier"] })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                    >
                      <option value="remote">Remote Cloud Plan (Single Shop Sync)</option>
                      <option value="remote_enterprise">Remote Enterprise (Multi-Device/Branch)</option>
                      <option value="local">Local Only (Offline License)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Owner Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.ownerName}
                      onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                      placeholder="e.g. Rajesh Patil"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Owner Username *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={32}
                      pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,31}"
                      value={form.ownerUsername}
                      onChange={(e) => setForm({ ...form, ownerUsername: e.target.value.toLowerCase() })}
                      placeholder="e.g. rajesh.patil"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Initial Password *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={12}
                      value={form.ownerPassword}
                      onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })}
                      placeholder="Minimum 12 characters"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Max Shops
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={form.maxShops}
                      onChange={(e) => setForm({ ...form, maxShops: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Max Devices
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={form.maxDevices}
                      onChange={(e) => setForm({ ...form, maxDevices: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl uppercase tracking-wider shadow-xs cursor-pointer flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{busy ? "Enrolling..." : "Enroll Customer & Issue License"}</span>
                </button>
              </form>
            </section>

            {/* Right: Enrolled Customers Registry */}
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-indigo-600" />
                  <div>
                    <h2 className="font-black text-sm text-slate-900">Enrolled Customers ({customers.length})</h2>
                    <p className="text-[11px] text-slate-500">
                      Switch customer modes, suspend/activate subscriptions, or copy Signed Activation Keys.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void loadCustomers()}
                  disabled={busy}
                  className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                  Refresh
                </button>
              </div>

              {customers.length === 0 ? (
                <div className="py-12 text-center text-slate-500 space-y-2 border-2 border-dashed border-slate-200 rounded-xl">
                  <Store className="w-8 h-8 mx-auto text-slate-300" />
                  <p className="text-xs font-bold text-slate-700">No customers enrolled yet</p>
                  <p className="text-[11px]">Use the form on the left to enroll your first business customer.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {customers.map((c) => (
                    <div key={c.clientId} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-black text-sm text-slate-900">{c.customerName}</span>
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold uppercase text-[10px]">
                              {c.planTier.replace("_", " ")}
                            </span>
                            <span className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] border ${
                              c.status === "active"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-rose-50 text-rose-700 border-rose-200"
                            }`}>
                              {c.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            {c.shopName} ({c.shopCode}) • Vertical: <strong>{c.businessType.replace("_", " ")}</strong> • Owner: {c.ownerUsername || c.ownerEmail}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            aria-label={`Change plan tier for ${c.customerName}`}
                            value={c.planTier}
                            disabled={busy}
                            onChange={(e) =>
                              void handleCustomerUpdate(c, {
                                planTier: e.target.value as EnrolledCustomer["planTier"]
                              })
                            }
                            className="px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px] font-bold text-slate-800 cursor-pointer"
                          >
                            <option value="local">Mode: Local Only</option>
                            <option value="remote">Mode: Remote Cloud</option>
                            <option value="remote_enterprise">Mode: Enterprise</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => copyActivationKey(c)}
                            className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Key className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{copiedId === `key_${c.clientId}` ? "Key Copied" : "Copy Activation Key"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => copySyncIds(c)}
                            className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ClipboardCopy className="w-3.5 h-3.5 text-indigo-600" />
                            <span>{copiedId === c.clientId ? "Copied" : "Copy IDs"}</span>
                          </button>

                          {c.status === "active" ? (
                            <button
                              type="button"
                              onClick={() => void handleCustomerUpdate(c, { status: "suspended" })}
                              className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded-lg text-[11px] font-bold cursor-pointer"
                            >
                              Suspend
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleCustomerUpdate(c, { status: "active" })}
                              className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 rounded-lg text-[11px] font-bold cursor-pointer"
                            >
                              Activate
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[10px] bg-white border border-slate-200 rounded-lg p-2.5 text-slate-700">
                        <div><strong>Client ID:</strong> {c.clientId}</div>
                        <div><strong>License Key:</strong> {c.licenseKey}</div>
                        <div className="truncate"><strong>Tenant ID:</strong> {c.tenantId}</div>
                        <div className="truncate"><strong>Shop ID:</strong> {c.shopId}</div>
                      </div>

                      <div className="text-[10px] text-slate-500">
                        {c.provisioningNote}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5 max-w-4xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <Sliders className="w-5 h-5 text-indigo-600" />
                <div>
                  <h2 className="font-black text-sm text-slate-900">This Installation — Developer Mode & Vertical Override</h2>
                  <p className="text-[11px] text-slate-500">
                    Directly set Local vs Cloud mode, link a customer license, or clear the first-install business lock on this server.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void loadLocalInstance()}
                className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                Refresh Status
              </button>
            </div>

            {localInstance && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Active Plan Tier</div>
                  <div className="font-black text-slate-900 mt-0.5 uppercase">
                    {localInstance.cloudSync.planTier.replace("_", " ")} ({localInstance.cloudSync.subscriptionStatus})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Business Lock</div>
                  <div className="font-black text-slate-900 mt-0.5">
                    {localInstance.installLock.businessModeLocked
                      ? `Locked (${localInstance.installLock.businessType})`
                      : "Unlocked (First-Run Setup Open)"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">Client ID / Source</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">
                    {localInstance.cloudSync.clientId} ({localInstance.cloudSync.entitlementSource})
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Quick-Assign Enrolled Customer (Optional)
                </label>
                <select
                  value={instanceForm.clientId}
                  onChange={(e) => {
                    const selected = customers.find(c => c.clientId === e.target.value);
                    if (selected) {
                      setInstanceForm({
                        clientId: selected.clientId,
                        planTier: selected.planTier,
                        subscriptionStatus: selected.status,
                        businessType: selected.businessType,
                        cloudApiBaseUrl: instanceForm.cloudApiBaseUrl,
                        tenantId: selected.tenantId,
                        shopId: selected.shopId
                      });
                    } else {
                      setInstanceForm({ ...instanceForm, clientId: "" });
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  <option value="">Manual Override Below</option>
                  {customers.map((c) => (
                    <option key={c.clientId} value={c.clientId}>
                      {c.customerName} ({c.clientId} • {c.planTier})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Application Plan Tier
                </label>
                <select
                  value={instanceForm.planTier}
                  onChange={(e) => {
                    const nextTier = e.target.value as "local" | "remote" | "remote_enterprise";
                    setInstanceForm({
                      ...instanceForm,
                      planTier: nextTier,
                      subscriptionStatus: nextTier === "local" ? "inactive" : "active"
                    });
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  <option value="local">Local Only (Offline Database)</option>
                  <option value="remote">Remote Cloud Plan</option>
                  <option value="remote_enterprise">Remote Enterprise</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Business Vertical (Updates Install Lock)
                </label>
                <select
                  value={instanceForm.businessType}
                  onChange={(e) => setInstanceForm({ ...instanceForm, businessType: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  {BUSINESS_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Subscription Status
                </label>
                <select
                  value={instanceForm.subscriptionStatus}
                  onChange={(e) =>
                    setInstanceForm({
                      ...instanceForm,
                      subscriptionStatus: e.target.value as LocalInstanceState["cloudSync"]["subscriptionStatus"]
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
                >
                  <option value="active">Active</option>
                  <option value="grace">Grace</option>
                  <option value="inactive">Inactive</option>
                  <option value="suspended">Suspended</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                  Cloud Sync Endpoint URL
                </label>
                <input
                  type="url"
                  value={instanceForm.cloudApiBaseUrl}
                  onChange={(e) => setInstanceForm({ ...instanceForm, cloudApiBaseUrl: e.target.value })}
                  placeholder="https://cloud.example.com"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                    Tenant UUID
                  </label>
                  <input
                    type="text"
                    value={instanceForm.tenantId}
                    onChange={(e) => setInstanceForm({ ...instanceForm, tenantId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                    Shop UUID
                  </label>
                  <input
                    type="text"
                    value={instanceForm.shopId}
                    onChange={(e) => setInstanceForm({ ...instanceForm, shopId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
            </div>

            {lastIssuedToken && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] space-y-1">
                <div className="font-bold text-emerald-900">Generated Signed Activation Key for this Instance:</div>
                <div className="font-mono break-all text-emerald-950 bg-white p-2 rounded border border-emerald-200 select-all">
                  {lastIssuedToken}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApplyToInstance(false)}
                className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs uppercase tracking-wider cursor-pointer"
              >
                Apply Mode & Entitlement to This Instance
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApplyToInstance(true)}
                className="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold rounded-xl text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                Unlock Business Vertical Lock
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
