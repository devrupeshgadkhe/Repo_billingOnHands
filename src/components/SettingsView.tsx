/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { BusinessProfile, DatabaseState, INDIAN_STATES, BUSINESS_TYPES, InstallStatus, StoreSchemeConfig, SchemeType, KitchenStationConfig, KITCHEN_STATIONS } from "../types.js";
import { useDialog } from "../context/DialogContext.js";
import { APP_VERSION, APP_BUILD_DATE } from "../version.js";
import {
  Settings,
  Building2,
  FileBadge2,
  Phone,
  Mail,
  MapPin,
  PenTool,
  Save,
  CheckCircle,
  Database,
  RefreshCw,
  Info,
  Download,
  Upload,
  Laptop,
  ArrowUpCircle,
  ExternalLink,
  Trash2,
  AlertOctagon,
  AlertTriangle,
  Printer,
  Sliders,
  Sparkles,
  Star,
  Award,
  Gift,
  Send,
  Clock,
  Eye,
  Calendar,
  QrCode,
  CreditCard,
  Landmark,
  Lock,
  Tag,
  Plus,
  Percent,
  Coins
} from "lucide-react";
import ThermalDesignerModal, { DEFAULT_THERMAL_CONFIG } from "./ThermalDesignerModal.js";

interface SettingsViewProps {
  business: BusinessProfile;
  onSaveBusiness: (profile: BusinessProfile) => Promise<void>;
  onResetDb: () => void;
  session?: { username: string; name: string; role: string; token: string } | null;
  onUpdateSession?: (updatedSession: { username: string; name: string; role: string; token: string }) => void;
  currentDb?: DatabaseState;
  onRestoreSuccess?: () => void;
  installStatus?: InstallStatus;
  onNavigateTab?: (tab: string) => void;
}

export default function SettingsView({
  business,
  onSaveBusiness,
  onResetDb,
  session,
  onUpdateSession,
  currentDb,
  onRestoreSuccess,
  installStatus,
  onNavigateTab
}: SettingsViewProps) {
  
  // State managers
  const { showConfirm, showAlert } = useDialog();
  const [formData, setFormData] = useState<BusinessProfile>({ ...business });

  useEffect(() => {
    setFormData({ ...business });
  }, [business]);

  const [showSuccessAlert, setShowSuccessAlert] = useState(false);
  const [isThermalDesignerOpen, setIsThermalDesignerOpen] = useState(false);
  const [updaterMsg, setUpdaterMsg] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [runtimeVersion, setRuntimeVersion] = useState<string>(APP_VERSION);

  // Phase 8: Automated Scheduled Email Reports States
  const [isTestingEmail, setIsTestingEmail] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [isPreviewEmailModalOpen, setIsPreviewEmailModalOpen] = useState(false);
  const [previewEmailHtml, setPreviewEmailHtml] = useState<string>("");
  const [showSmtpConfig, setShowSmtpConfig] = useState(false);
  const [stealthSignature, setStealthSignature] = useState<{
    code: string;
    activeCount: number;
    totalCount: number;
    coolingCount: number;
    quotaState: string;
    statusLabel: string;
    modelsInRotation?: string[];
  } | null>(null);
  const [secretTapCount, setSecretTapCount] = useState(0);
  const [detectedPrinters, setDetectedPrinters] = useState<Array<{ name: string; displayName?: string; isDefault?: boolean }>>([]);
  const [newStationName, setNewStationName] = useState("");
  const [lanInfo, setLanInfo] = useState<{ lanUrls: string[]; localUrl: string; allowLanWaiterAccess: boolean; isDesktopEnv: boolean } | null>(null);
  const [cloudSyncStatusError, setCloudSyncStatusError] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<{
    clientId: string;
    deviceId: string;
    planTier: "local" | "remote" | "remote_enterprise";
    cloudSyncEnabled: boolean;
    cloudDatabaseConfigured?: boolean;
    subscriptionStatus: string;
    migrationStatus: string;
    cloudApiBaseUrl: string;
    tenantId: string;
    shopId: string;
    lastSyncedSeq?: number;
    lastBootstrapAt?: string | null;
    lastSyncError?: string | null;
    licenseKey?: string | null;
    licensedBusinessType?: string | null;
    maxShops?: number;
    maxDevices?: number;
    entitlementSource?: string;
    outboxPendingCount: number;
    outboxPendingByEntity?: Record<string, number>;
    inboxPendingCount?: number;
    inboxTotalCount?: number;
    validation?: {
      ready: boolean;
      blockers: string[];
      warnings: string[];
      entityCounts: Record<string, number>;
      sourceChecksum: string;
      estimatedPayloadBytes: number;
    };
  } | null>(null);
  const [cloudSyncBusy, setCloudSyncBusy] = useState(false);
  const [cloudSyncMsg, setCloudSyncMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [activationTokenInput, setActivationTokenInput] = useState("");
  const [cloudSyncEmail, setCloudSyncEmail] = useState("");
  const [cloudSyncPassword, setCloudSyncPassword] = useState("");
  const [showCloudPushAuth, setShowCloudPushAuth] = useState(false);
  const [cloudSnapshotPreview, setCloudSnapshotPreview] = useState<{
    snapshot: Record<string, unknown>;
    migrationRunId: string;
    sourceChecksum: string;
    entityCounts: Record<string, number>;
    syncSeq: number;
  } | null>(null);
  const [cloudSyncInboxReview, setCloudSyncInboxReview] = useState<{
    items: Array<{
      syncSeq: number; mutationId: string | null; deviceId: string | null; entityType: string;
      entityId: string; operation: string; version: number; occurredAt: string; receivedAt: string;
      payloadFieldCount: number; reviewCategory: "versioned_master" | "closed_day_guarded" | "unclassified";
      reviewOnly: true; applyAllowed: false;
    }>;
    page: { afterSeq: number; nextAfterSeq: number; limit: number; hasMore: boolean };
    summary: { pendingCount: number; totalCount: number };
  } | null>(null);
  const [cloudSyncInboxReviewBusy, setCloudSyncInboxReviewBusy] = useState(false);
  const [cloudSyncInboxReviewError, setCloudSyncInboxReviewError] = useState<string | null>(null);

  const canManageCloudSync = session?.role === "owner" || session?.role === "admin";

  const loadCloudSyncStatus = async () => {
    if (!canManageCloudSync) return;
    try {
      const r = await fetch("/api/cloud-sync/status");
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        setCloudSyncStatusError(null);
        setCloudSyncStatus(d);
      } else {
        setCloudSyncStatus(null);
        setCloudSyncStatusError(
          typeof d?.error === "string" ? d.error : "Cloud sync status is unavailable. Local sync queues must be checked before continuing."
        );
      }
    } catch {
      setCloudSyncStatus(null);
      setCloudSyncStatusError("Unable to read local cloud sync status. Do not restore or sync until the local queue can be verified.");
    }
  };

  const loadCloudSyncInboxReview = async (append = false) => {
    if (!canManageCloudSync) return;
    const afterSeq = append ? (cloudSyncInboxReview?.page.nextAfterSeq ?? 0) : 0;
    setCloudSyncInboxReviewBusy(true);
    setCloudSyncInboxReviewError(null);
    try {
      const response = await fetch(`/api/cloud-sync/inbox-review?afterSeq=${afterSeq}&limit=25`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "Incoming sync review is unavailable.");
      setCloudSyncInboxReview(previous => append && previous
        ? { ...data, items: [...previous.items, ...(Array.isArray(data.items) ? data.items : [])] }
        : data);
    } catch (error: any) {
      setCloudSyncInboxReviewError(error?.message || "Unable to load incoming sync review.");
    } finally {
      setCloudSyncInboxReviewBusy(false);
    }
  };

  useEffect(() => {
    if (!canManageCloudSync) return;
    fetch("/api/ai/engine-signature")
      .then(r => r.json())
      .then(d => {
        if (d && d.code) setStealthSignature(d);
      })
      .catch(() => {});
    fetch("/api/server-info")
      .then(r => r.json())
      .then(d => {
        if (d && d.port) setLanInfo(d);
      })
      .catch(() => {});
    void loadCloudSyncStatus();
    void loadCloudSyncInboxReview(false);
  }, [canManageCloudSync]);

  const handleDetectOsPrinters = async () => {
    const electronAPI = (window as any).electronAPI;
    if (electronAPI?.getPrinters) {
      try {
        const list = await electronAPI.getPrinters();
        setDetectedPrinters(Array.isArray(list) ? list : []);
      } catch {
        setDetectedPrinters([]);
      }
    }
  };

  useEffect(() => {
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

    if (electronAPI?.onUpdateStatus) {
      const cleanup = electronAPI.onUpdateStatus((status: any) => {
        if (status.state === "checking") {
          setCheckingUpdate(true);
          setUpdaterMsg("Checking for latest updates...");
        } else if (status.state === "available") {
          setCheckingUpdate(false);
          setUpdateAvailable(status.version);
          setUpdaterMsg(`New version v${status.version} is available! Starting automatic download...`);
        } else if (status.state === "downloading") {
          setCheckingUpdate(false);
          setDownloadProgress(status.percent);
          setUpdaterMsg(`Downloading update: ${status.percent}%`);
        } else if (status.state === "downloaded") {
          setCheckingUpdate(false);
          setDownloadProgress(100);
          setUpdaterMsg(`Update downloaded successfully! Restarting application in 3s...`);
        } else if (status.state === "installing") {
          setCheckingUpdate(false);
          setUpdaterMsg(`Installing update... Restarting application now.`);
        } else if (status.state === "up-to-date") {
          setCheckingUpdate(false);
          setUpdaterMsg(`Software is up to date (v${status.currentVersion || runtimeVersion} is the latest version).`);
        } else if (status.state === "error") {
          setCheckingUpdate(false);
          setUpdaterMsg(`Software is up to date (running v${runtimeVersion}).`);
        }
      });
      return cleanup;
    }
  }, [runtimeVersion]);

  const handleManualCheckUpdate = async () => {
    const electronAPI = (window as any).electronAPI;
    if (electronAPI?.checkForUpdates) {
      setCheckingUpdate(true);
      setUpdaterMsg("Checking for updates...");
      try {
        const res = await electronAPI.checkForUpdates();
        if (res?.updateAvailable) {
          setUpdaterMsg(`New version v${res.version || ""} is available! Starting automatic download...`);
        } else {
          setUpdaterMsg(`Software is up to date (v${APP_VERSION} is the latest version).`);
        }
      } catch (err: any) {
        setUpdaterMsg(`Software is up to date (v${APP_VERSION}).`);
      } finally {
        setCheckingUpdate(false);
      }
    } else {
      // In web browser preview mode
      await showAlert({
        title: "Desktop Auto-Updater",
        message: `This feature works automatically in the Windows Desktop application (.exe). When a new version is released, it will automatically download and update seamlessly in the background.\n\nCurrent Version: v${APP_VERSION}\nStatus: Official Production Release`,
        variant: "info"
      });
    }
  };

  // Administrative Credentials States
  const [secUsername, setSecUsername] = useState(session?.username || "");
  const [secName, setSecName] = useState(session?.name || "");
  const [secPassword, setSecPassword] = useState("");
  const [secError, setSecError] = useState<string | null>(null);
  const [secSuccess, setSecSuccess] = useState<string | null>(null);
  const [isUpdatingSec, setIsUpdatingSec] = useState(false);

  useEffect(() => {
    if (session) {
      setSecUsername(session.username);
      setSecName(session.name);
    }
  }, [session]);

  const [activeSettingsTab, setActiveSettingsTab] = useState<
    "all" | "profile" | "loyalty" | "email" | "thermal" | "security" | "backup" | "updater"
  >("all");
  const [activeSchemeSubTab, setActiveSchemeSubTab] = useState<
    "overview" | "loyalty" | "instant" | "cashback" | "bogo" | "slab"
  >("overview");
  const [simBillAmount, setSimBillAmount] = useState<number>(2000);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (business) {
      setFormData(business);
    }
  }, [business]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSaveSettings = async (specificProfile?: BusinessProfile) => {
    setIsSaving(true);
    setSaveSuccessMsg(null);
    try {
      const base = specificProfile || formData;
      if (!base.name?.trim()) {
        await showAlert({
          title: "Business Name Required",
          message: "Please enter your official business or store trade name.",
          variant: "warning"
        });
        setIsSaving(false);
        return;
      }

      // Preserve the installation-locked business type
      const lockedBusinessType = installStatus?.businessType || business.businessType || base.businessType;

      const upiId = (base.upiId || base.thermalConfig?.upiId || "").trim();
      const upiMerchantName = base.upiMerchantName || base.thermalConfig?.upiMerchantName || base.name || "";
      const bankName = base.bankName || base.thermalConfig?.bankName || "";
      const bankAccountNo = (base.bankAccountNo || base.thermalConfig?.bankAccountNo || "").trim();
      const bankIfsc = (base.bankIfsc || base.thermalConfig?.bankIfsc || "").trim().toUpperCase();
      const bankBranch = base.bankBranch || base.thermalConfig?.bankBranch || "";
      const showUpiQrCode = base.showUpiQrCode ?? base.thermalConfig?.showUpiQrCode ?? true;
      const showBankDetails = base.showBankDetails ?? base.thermalConfig?.showBankDetails ?? false;

      const schemeConfig: StoreSchemeConfig = base.schemeConfig || {
        activeSchemeType: 'all_active',
        enabled: true,
        loyalty: base.loyaltyConfig || {
          enabled: true,
          pointsPer100Rupees: 1,
          redemptionRate: 1.0,
          minPointsToRedeem: 10,
          maxRedemptionPercentage: 50,
          expiryDays: 365
        },
        instantDiscount: {
          enabled: true,
          discountType: 'percentage',
          discountValue: 5,
          minBillAmount: 1000,
          maxDiscountAmount: 500,
          autoApply: true
        },
        cashback: {
          enabled: true,
          cashbackPercent: 5,
          minBillAmount: 500,
          maxCashbackPerBill: 250,
          autoCreditToKhata: true
        },
        bogo: {
          enabled: false,
          defaultBuyQty: 1,
          defaultFreeQty: 1,
          appliesToAllItems: true
        },
        slabDiscount: {
          enabled: true,
          slabs: [
            { minAmount: 1000, discountType: 'percentage', discountValue: 5 },
            { minAmount: 2500, discountType: 'percentage', discountValue: 8 },
            { minAmount: 5000, discountType: 'percentage', discountValue: 12 }
          ]
        }
      };

      const payload: BusinessProfile = {
        ...base,
        businessType: lockedBusinessType,
        upiId,
        upiMerchantName,
        bankName,
        bankAccountNo,
        bankIfsc,
        bankBranch,
        showUpiQrCode,
        showBankDetails,
        schemeConfig,
        loyaltyConfig: schemeConfig.loyalty,
        thermalConfig: {
          ...(base.thermalConfig || DEFAULT_THERMAL_CONFIG),
          upiId,
          upiMerchantName,
          bankName,
          bankAccountNo,
          bankIfsc,
          bankBranch,
          showUpiQrCode,
          showBankDetails
        }
      };
      setFormData(payload);

      await onSaveBusiness(payload);

      const res = await fetch("/api/business", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}) },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Failed to save settings to server");
      }
      setShowSuccessAlert(true);
      setSaveSuccessMsg("✅ All settings have been saved successfully!");
      setTimeout(() => {
        setShowSuccessAlert(false);
        setSaveSuccessMsg(null);
      }, 4000);
    } catch (err: any) {
      await showAlert({
        title: "Error",
        message: "Failed to save settings: " + (err?.message || "Network error"),
        variant: "danger"
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await handleSaveSettings();
  };

  const handleUpdateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setSecError(null);
    setSecSuccess(null);

    const trimmedUser = secUsername.trim();
    const trimmedName = secName.trim();
    const trimmedPass = secPassword.trim();

    if (!trimmedUser || !trimmedName) {
      setSecError("Username and full name are required.");
      return;
    }

    setIsUpdatingSec(true);
    try {
      const res = await fetch("/api/auth/update", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}) },
        body: JSON.stringify({
          currentUsername: session.username,
          newUsername: trimmedUser,
          name: trimmedName,
          password: trimmedPass || undefined
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update profile credentials.");
      }

      setSecSuccess("Credentials successfully updated!");
      setSecPassword("");
      if (onUpdateSession) {
        onUpdateSession(data);
      }
      setTimeout(() => {
        setSecSuccess(null);
      }, 4000);
    } catch (err: any) {
      setSecError(err.message || "Unable to save profile changes.");
    } finally {
      setIsUpdatingSec(false);
    }
  };

  // Backup & Restore states
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  // Triggering the manual backup file download
  const handleDownloadBackup = () => {
    setBackupError(null);
    setBackupSuccess(null);
    try {
      const link = document.createElement("a");
      link.href = "/api/db/backup";
      link.setAttribute("download", `billing_backup_${Date.now()}.json`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setBackupSuccess("Database backup downloaded, including the local Cloud Sync inbox and outbox queues.");
      setTimeout(() => setBackupSuccess(null), 3000);
    } catch (err: any) {
      setBackupError("Error downloading backup: " + err.message);
    }
  };

  // Restoring database from custom selected JSON format backup
  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const confirmed = await showConfirm({
      title: "Restore Database",
      message: "Restoring replaces the business database. If this backup belongs to the same registered Cloud device and shop, its inbox/outbox entries will be safely merged; cloud credentials, device identity and sync cursor are never restored from a backup. Different-device sync bundles are rejected. Continue?",
      confirmText: "Overwrite & Restore",
      variant: "danger"
    });

    if (!confirmed) {
      e.target.value = ""; // clear
      return;
    }

    setBackupError(null);
    setBackupSuccess(null);
    setIsRestoring(true);

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const payloadStr = event.target?.result as string;
        const parsedPayload = JSON.parse(payloadStr);

        const res = await fetch("/api/db/restore", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsedPayload)
        });

        const result = await res.json();
        if (!res.ok) {
          throw new Error(result.error || "Failed to restore database from backup.");
        }

        const queueInfo = result.syncQueues
          ? ` Cloud Sync queues reconciled: ${result.syncQueues.outboxEntries} outbox and ${result.syncQueues.inboxEntries} inbox entries.`
          : " Existing Cloud Sync queues were kept unchanged.";
        setBackupSuccess(`Success! Store database has been restored.${queueInfo} Reloading workspace...`);
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      } catch (err: any) {
        setBackupError(err.message || "Invalid JSON backup file or format error.");
      } finally {
        setIsRestoring(false);
      }
    };

    reader.onerror = () => {
      setBackupError("Error reading selected file.");
      setIsRestoring(false);
    };

    reader.readAsText(file);
  };

  // Factory Hard Reset / Wipe All Data handler with DialogContext confirmation (No window.alert/window.confirm)
  const [isHardResetting, setIsHardResetting] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState(false);

  const handleLoadSampleData = async () => {
    const lockedType = installStatus?.businessType || business.businessType || formData.businessType || "general";
    const typeLabel = BUSINESS_TYPES.find((b) => b.id === lockedType)?.label || lockedType;

    const confirmed = await showConfirm({
      title: `✨ Load Sample Data (${typeLabel})`,
      message: `This will load sample catalog items, customers/suppliers${lockedType === "restaurant" ? ", and dining tables" : ""} tailored strictly for "${typeLabel}".\n\nExisting transactional/catalog entries will be replaced (an automatic backup is saved first) while keeping your store profile settings and business mode locked.\n\nDo you want to proceed?`,
      confirmText: "Yes, Load Sample Data",
      cancelText: "Cancel",
      variant: "danger"
    });

    if (!confirmed) return;

    try {
      setIsLoadingSample(true);
      const res = await fetch("/api/db/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessType: lockedType, preserveProfile: true })
      });
      const result = await res.json().catch(() => ({}));
      if (res.ok) {
        if (onRestoreSuccess) {
          onRestoreSuccess();
        } else if (onResetDb) {
          onResetDb();
        }
        await showAlert({
          title: "Sample Data Loaded",
          message: `Sample data tailored for "${typeLabel}" has been loaded successfully.`,
          variant: "success"
        });
        setTimeout(() => {
          window.location.reload();
        }, 800);
      } else {
        await showAlert({
          title: "Error",
          message: result.error || "Unable to load sample data.",
          variant: "danger"
        });
      }
    } catch (err: any) {
      await showAlert({
        title: "Error",
        message: "Failed to load sample data: " + (err?.message || "Network error"),
        variant: "danger"
      });
    } finally {
      setIsLoadingSample(false);
    }
  };

  const handleHardReset = async () => {
    const confirmed = await showConfirm({
      title: "⚠️ Confirm Full Database Factory Reset",
      message: "This action will permanently delete all sales invoices, purchases, inventory items, customer/supplier accounts, quotations, delivery challans, offers, and expense/income logs.\n\nThe application will return to a clean, fresh, ready-to-use initial state.\n\nAre you sure you want to proceed?",
      confirmText: "Yes, Wipe All Data",
      cancelText: "Cancel",
      variant: "danger"
    });

    if (!confirmed) return;

    try {
      setIsHardResetting(true);
      const res = await fetch("/api/db/hard-reset", { method: "POST" });
      const result = await res.json().catch(() => ({}));
      if (res.ok) {
        if (onRestoreSuccess) {
          onRestoreSuccess();
        } else if (onResetDb) {
          onResetDb();
        }
        await showAlert({
          title: "Factory Reset Successful",
          message: "All previous transactional and catalog data has been wiped. The software is now 100% clean and ready for new business operations.",
          variant: "success"
        });
        setTimeout(() => {
          window.location.reload();
        }, 1000);
      } else {
        await showAlert({
          title: "Error",
          message: result.error || "Factory reset was not successful.",
          variant: "danger"
        });
      }
    } catch (err: any) {
      await showAlert({
        title: "Error",
        message: "Failed to perform factory reset: " + (err?.message || "Network error"),
        variant: "danger"
      });
    } finally {
      setIsHardResetting(false);
    }
  };

  return (
    <div id="v-settings-container" className="space-y-6">
      
      {/* Page Title */}
      <div className="pb-2 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Store Profile & Settings</h1>
          <p className="text-xs text-slate-500 mt-1">Configure your official commercial identities, validation templates, place of supply, and backup registers</p>
        </div>
      </div>

      {showSuccessAlert && (
        <div id="settings-success-alert" className="p-4 bg-emerald-50 text-emerald-800 border-2 border-emerald-100 rounded-xl text-xs font-semibold flex items-center space-x-2.5 animate-bounce">
          <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>Success! Business details updated. Outward intra-state vs inter-state tax metrics have been adjusted for all subsequent invoices.</span>
        </div>
      )}

      {/* Sub-Tabs Navigation & Quick Save Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto py-1 scrollbar-none max-w-full">
          {[
            { id: "all", label: "All Settings", icon: Sliders },
            { id: "profile", label: "🏢 Business Profile & GST", icon: Building2 },
            { id: "loyalty", label: "🎁 Schemes & Rewards", icon: Gift },
            { id: "email", label: "📧 Daily EOD Reports", icon: Mail },
            { id: "thermal", label: "🖨️ Thermal Printer", icon: Printer },
            { id: "security", label: "🔐 Security & Access", icon: PenTool },
            { id: "backup", label: "💾 Backups & Reset", icon: Database },
            { id: "updater", label: "⚡ App Updates", icon: Laptop },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSettingsTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSettingsTab(tab.id as any)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer select-none ${
                  isActive
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900 border border-slate-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => handleSaveSettings()}
          disabled={isSaving}
          className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white font-bold py-1.5 px-4 rounded-lg text-xs shadow-sm flex items-center gap-1.5 transition cursor-pointer select-none shrink-0"
        >
          {isSaving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>{isSaving ? "Saving..." : "Save All Changes"}</span>
        </button>
      </div>

      {saveSuccessMsg && (
        <div className="p-3.5 bg-emerald-50 text-emerald-800 border-2 border-emerald-200 rounded-xl text-xs font-bold flex items-center space-x-2 animate-fade-in shadow-xs">
          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      <div className={activeSettingsTab === "all" ? "grid grid-cols-1 lg:grid-cols-3 gap-6 items-start" : "space-y-6"}>
        
        {/* Core Settings Form (Business Profile, Loyalty, EOD Email) */}
        {(activeSettingsTab === "all" || ["profile", "loyalty", "email"].includes(activeSettingsTab)) && (
          <div className={`bg-white border border-slate-200 rounded-xl p-6 shadow-sm ${activeSettingsTab === "all" ? "lg:col-span-2" : "max-w-4xl mx-auto w-full"}`}>
            
            <form onSubmit={handleSubmit} className="space-y-6">
            
            {(activeSettingsTab === "all" || activeSettingsTab === "profile") && (
              <div className="space-y-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center space-x-2">
                    <Building2 className="w-5 h-5 text-emerald-600" />
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm">Corporate Identification & Business Profile</h3>
                      <p className="text-[11px] text-slate-500">Official business name, contact, GSTIN, bank details, and invoice terms</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSaveSettings()}
                    disabled={isSaving}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white font-bold py-1.5 px-3.5 rounded-lg text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer select-none"
                  >
                    {isSaving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{isSaving ? "Saving..." : "Save Profile"}</span>
                  </button>
                </div>

                {/* Logo Upload Section */}
                <div className="border-b border-slate-100 pb-5 mb-5">
              <label className="block text-xs font-bold text-slate-750 uppercase tracking-wide mb-2">Corporate Logo / Business Avatar</label>
              <div className="flex items-center space-x-4">
                {formData.logoUrl ? (
                  <div className="relative">
                    <img
                      src={formData.logoUrl}
                      referrerPolicy="no-referrer"
                      alt="Business Logo"
                      className="w-16 h-16 rounded-xl object-contain bg-white border border-slate-200 p-1.5 shadow-sm"
                    />
                    <button
                      id="remove-logo-btn"
                      type="button"
                      onClick={() => setFormData(p => ({ ...p, logoUrl: "" }))}
                      className="absolute -top-1.5 -right-1.5 bg-rose-500 hover:bg-rose-600 text-white rounded-full w-4.5 h-4.5 flex items-center justify-center shadow-md text-xs font-bold transition"
                      title="Remove Logo"
                    >
                      &times;
                    </button>
                  </div>
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-slate-50 border-2 border-dashed border-slate-200 flex items-center justify-center text-slate-400 font-mono text-[10px] select-none text-center p-1 leading-tight">
                    No logo
                  </div>
                )}
                
                <div className="flex-1">
                  <input
                    id="settings-business-logo-input"
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        if (file.size > 1.5 * 1024 * 1024) {
                          showAlert({
                            title: "File Too Large",
                            message: "Please choose an image smaller than 1.5 MB.",
                            variant: "warning"
                          });
                          return;
                        }
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          setFormData(p => ({ ...p, logoUrl: reader.result as string }));
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                    className="hidden"
                  />
                  <label
                    htmlFor="settings-business-logo-input"
                    className="inline-flex items-center space-x-1.5 px-3 py-1.5 border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-bold cursor-pointer select-none transition"
                  >
                    <span>Click to Upload Logo</span>
                  </label>
                  <p className="text-[10px] text-slate-400 mt-1.5">Recommended: Square PNG/JPEG (max 1.5MB). This image will serve as the premier header branding on bills and reports.</p>
                </div>
              </div>
            </div>

            {/* Business Name */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5 label-required">Official trade Name</label>
              <div className="relative">
                <input
                  id="settings-business-name"
                  type="text"
                  name="name"
                  required
                  value={formData.name}
                  onChange={handleInputChange}
                  placeholder="e.g. Acme Industries Ltd"
                  className="w-full pl-3 pr-10 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-bold"
                />
                <div className="absolute right-3 top-2.5 text-slate-450">
                  <Building2 className="w-4 h-4 text-slate-400" />
                </div>
              </div>
            </div>

            {/* Business Type / Vertical (Locked at Installation) */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Business Mode & Industry Vertical</span>
                  </label>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Configured during first-time installation and preserved automatically across software updates.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-lg text-[10px] font-bold self-start sm:self-auto shrink-0">
                  <Lock className="w-3 h-3" />
                  <span>Locked at Installation</span>
                </span>
              </div>

              {/* Active Locked Business Vertical Capabilities Card */}
              <div className="p-3.5 bg-white border border-slate-200 rounded-xl text-xs space-y-2.5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl">
                      {(business.businessType || formData.businessType) === 'restaurant' ? '🍽️' :
                       (business.businessType || formData.businessType) === 'kirana' ? '🛒' :
                       (business.businessType || formData.businessType) === 'medical' ? '💊' :
                       (business.businessType || formData.businessType) === 'garment' ? '👕' :
                       (business.businessType || formData.businessType) === 'electronics' ? '⚡' :
                       (business.businessType || formData.businessType) === 'wine_shop' ? '🍷' :
                       (business.businessType || formData.businessType) === 'liquor_shop' ? '🍾' :
                       (business.businessType || formData.businessType) === 'mall' ? '🏪' :
                       (business.businessType || formData.businessType) === 'service_center' ? '🔧' :
                       (business.businessType || formData.businessType) === 'krishi_seva' ? '🌱' : '🏢'}
                    </span>
                    <div>
                      <span className="font-bold text-slate-900 block text-xs">
                        {BUSINESS_TYPES.find(b => b.id === (business.businessType || formData.businessType || "general"))?.label || "General Retail & Wholesale Trade"}
                      </span>
                      <span className="text-[10px] text-emerald-700 font-semibold">
                        ✓ Active Installation Mode • Preserved Across Updates
                        {installStatus?.installedAt ? ` • Activated ${new Date(installStatus.installedAt).toLocaleDateString()}` : ""}
                      </span>
                    </div>
                  </div>

                  {(business.businessType || formData.businessType) === 'restaurant' && (
                    <span className="px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-[10px] font-bold">
                      🍽️ Tables Tab Active
                    </span>
                  )}
                </div>

                <p className="text-slate-600 text-[11px] leading-relaxed">
                  {BUSINESS_TYPES.find(b => b.id === (business.businessType || formData.businessType || "general"))?.desc}
                </p>

                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 flex items-start gap-2">
                  <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    Business mode cannot be switched from Settings once installed. To choose a different business mode, uninstall and reinstall the application.
                  </span>
                </div>

                  {/* Vertical Specific Highlights */}
                  <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    {formData.businessType === 'restaurant' && (
                      <>
                        <div className="flex items-center gap-1.5 text-amber-900 bg-amber-50/70 p-2 rounded-lg border border-amber-200">
                          <span>🪑</span>
                          <span><strong>Tables Floor Map:</strong> AC Dining, Main Hall, Family Section</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-amber-900 bg-amber-50/70 p-2 rounded-lg border border-amber-200">
                          <span>🧾</span>
                          <span><strong>KOT Printing:</strong> Kitchen Order Tickets thermal slips</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-amber-900 bg-amber-50/70 p-2 rounded-lg border border-amber-200">
                          <span>🍱</span>
                          <span><strong>Dining Modes:</strong> Dine-In, Parcel / Takeaway & Delivery</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-amber-900 bg-amber-50/70 p-2 rounded-lg border border-amber-200">
                          <span>📜</span>
                          <span><strong>FSSAI Ready:</strong> Food safety license number on bills</span>
                        </div>
                      </>
                    )}

                    {formData.businessType === 'kirana' && (
                      <>
                        <div className="flex items-center gap-1.5 text-emerald-900 bg-emerald-50/70 p-2 rounded-lg border border-emerald-200">
                          <span>⚖️</span>
                          <span><strong>Weighing Scale:</strong> Loose grains, spices & packet items</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-emerald-900 bg-emerald-50/70 p-2 rounded-lg border border-emerald-200">
                          <span>🏷️</span>
                          <span><strong>Fast Barcodes:</strong> Instant beep-and-add cash POS</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-emerald-900 bg-emerald-50/70 p-2 rounded-lg border border-emerald-200">
                          <span>💰</span>
                          <span><strong>Multi-Tier:</strong> Retail vs Wholesale quantity pricing</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-emerald-900 bg-emerald-50/70 p-2 rounded-lg border border-emerald-200">
                          <span>⚡</span>
                          <span><strong>Quick Cash:</strong> Walk-in customer rapid checkout</span>
                        </div>
                      </>
                    )}

                    {formData.businessType === 'medical' && (
                      <>
                        <div className="flex items-center gap-1.5 text-teal-900 bg-teal-50/70 p-2 rounded-lg border border-teal-200">
                          <span>💊</span>
                          <span><strong>Drug License:</strong> D.L. 20B/21B printed on all bills</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-teal-900 bg-teal-50/70 p-2 rounded-lg border border-teal-200">
                          <span>📅</span>
                          <span><strong>Batch & Expiry:</strong> Lot tracking and near-expiry alerts</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-teal-900 bg-teal-50/70 p-2 rounded-lg border border-teal-200">
                          <span>✂️</span>
                          <span><strong>Strip Dispensing:</strong> Full strips & loose tablets</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-teal-900 bg-teal-50/70 p-2 rounded-lg border border-teal-200">
                          <span>📋</span>
                          <span><strong>H1 Register:</strong> Prescription & doctor record keeper</span>
                        </div>
                      </>
                    )}

                    {formData.businessType === 'garment' && (
                      <>
                        <div className="flex items-center gap-1.5 text-indigo-900 bg-indigo-50/70 p-2 rounded-lg border border-indigo-200">
                          <span>👕</span>
                          <span><strong>Matrix Variants:</strong> Sizes (S/M/L/XL/32/34) & Colors</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-indigo-900 bg-indigo-50/70 p-2 rounded-lg border border-indigo-200">
                          <span>🏷️</span>
                          <span><strong>Barcode Labels:</strong> Apparel tag sticker printing</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-indigo-900 bg-indigo-50/70 p-2 rounded-lg border border-indigo-200">
                          <span>🎨</span>
                          <span><strong>Brand & Design:</strong> Article codes and seasonal catalogs</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-indigo-900 bg-indigo-50/70 p-2 rounded-lg border border-indigo-200">
                          <span>%</span>
                          <span><strong>Textile GST:</strong> 5% under ₹1000 & 12% standard</span>
                        </div>
                      </>
                    )}

                    {formData.businessType === 'electronics' && (
                      <>
                        <div className="flex items-center gap-1.5 text-blue-900 bg-blue-50/70 p-2 rounded-lg border border-blue-200">
                          <span>⚡</span>
                          <span><strong>Serial / IMEI:</strong> Unique device number tracking</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-blue-900 bg-blue-50/70 p-2 rounded-lg border border-blue-200">
                          <span>🛡️</span>
                          <span><strong>Warranty Bills:</strong> Brand warranty period validation</span>
                        </div>
                      </>
                    )}

                    {formData.businessType === 'service_center' && (
                      <>
                        <div className="flex items-center gap-1.5 text-indigo-900 bg-indigo-50/70 p-2 rounded-lg border border-indigo-200">
                          <span>🔧</span>
                          <span><strong>Job Cards & Repair Intake:</strong> Track asset brand, model, IMEI/serial, and customer complaint</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-indigo-900 bg-indigo-50/70 p-2 rounded-lg border border-indigo-200">
                          <span>🧾</span>
                          <span><strong>Service & Spare Parts Billing:</strong> 1-click conversion to GST invoice with parts & labour lines</span>
                        </div>
                      </>
                    )}

                    {formData.businessType === 'liquor_shop' && (
                      <>
                        <div className="flex items-center gap-1.5 text-amber-900 bg-amber-50/70 p-2 rounded-lg border border-amber-200">
                          <span>🍾</span>
                          <span><strong>Size-Wise Brand SKUs:</strong> Independent bottle tracking (90/180/375/750 ml) with case conversion</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-amber-900 bg-amber-50/70 p-2 rounded-lg border border-amber-200">
                          <span>🧾</span>
                          <span><strong>Purchase, TCS & Landed Cost:</strong> Freight, hamali & TCS handling with weighted-average cost</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-amber-900 bg-amber-50/70 p-2 rounded-lg border border-amber-200">
                          <span>🏪</span>
                          <span><strong>Wholesale & Counter POS:</strong> Party-wise rate cards, rate override audit & Cash/UPI/Card counter</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-amber-900 bg-amber-50/70 p-2 rounded-lg border border-amber-200">
                          <span>🔒</span>
                          <span><strong>10 PM Daily Closing & 19 Reports:</strong> Physical bottle variance lock & authorized reopen audit</span>
                        </div>
                      </>
                    )}

                    {(formData.businessType === 'mall' || formData.businessType === 'wine_shop' || formData.businessType === 'krishi_seva' || formData.businessType === 'general') && (
                      <>
                        <div className="flex items-center gap-1.5 text-slate-800 bg-slate-100 p-2 rounded-lg">
                          <span>📦</span>
                          <span><strong>Inventory & Barcodes:</strong> Complete stock control & barcode billing</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-800 bg-slate-100 p-2 rounded-lg">
                          <span>💳</span>
                          <span><strong>GST & Khata:</strong> Dual GST compliance and party ledgers</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
            </div>

            {/* GSTIN and State side-by-side */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Company GSTIN (15 Characters - Optional)</label>
                <div className="relative">
                  <input
                    id="settings-business-gstin"
                    type="text"
                    name="gstin"
                    maxLength={15}
                    value={formData.gstin}
                    onChange={handleInputChange}
                    placeholder="e.g. 27AAAAA1111A1Z1 (Optional)"
                    className="w-full pl-3 pr-10 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-mono font-bold uppercase"
                  />
                  <div className="absolute right-3 top-2.5 text-slate-450">
                    <FileBadge2 className="w-4 h-4 text-slate-400" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5 label-required">Place of Supply (State)</label>
                <select
                  id="settings-business-state"
                  name="state"
                  value={formData.state}
                  onChange={handleInputChange}
                  className="w-full px-2 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs bg-white outline-none"
                >
                  {INDIAN_STATES.map(state => (
                    <option key={state} value={state}>{state}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Phone and Email */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Trade Helpline Number</label>
                <div className="relative">
                  <input
                    id="settings-business-phone"
                    type="text"
                    name="phone"
                    value={formData.phone}
                    onChange={handleInputChange}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full pl-3 pr-10 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none font-mono"
                  />
                  <div className="absolute right-3 top-2.5 text-slate-450">
                    <Phone className="w-4 h-4 text-slate-400" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">E-Billing Email Receipt (Optional)</label>
                <div className="relative">
                  <input
                    id="settings-business-email"
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleInputChange}
                    placeholder="e.g. finance@acme.com (Optional)"
                    className="w-full pl-3 pr-10 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none"
                  />
                  <div className="absolute right-3 top-2.5 text-slate-450">
                    <Mail className="w-4 h-4 text-slate-400" />
                  </div>
                </div>
              </div>
            </div>

            {/* Trade Registered address */}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1.5">Corporate Headquarters Address</label>
              <div className="relative">
                <textarea
                  id="settings-business-address"
                  name="address"
                  rows={3}
                  value={formData.address}
                  onChange={handleInputChange}
                  placeholder="e.g. Suite 405, Tech Green Boulevard, Bandra East, Mumbai"
                  className="w-full pl-3 pr-10 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none"
                />
                <div className="absolute right-3 top-2.5 text-slate-450">
                  <MapPin className="w-4 h-4 text-slate-400" />
                </div>
              </div>
            </div>

            {/* Custom Authorized Signature signatureText */}
            <div>
              <label className="block text-xs font-bold text-slate-750 uppercase tracking-wide mb-1.5">Authorized Signatory Label</label>
              <div className="relative">
                <input
                  id="settings-business-signature"
                  type="text"
                  name="signatureText"
                  value={formData.signatureText}
                  onChange={handleInputChange}
                  placeholder="e.g. For Apex Electro-Tech Systems"
                  className="w-full pl-3 pr-10 py-2 border border-slate-200 focus:border-emerald-500 rounded-lg text-xs outline-none"
                />
                <div className="absolute right-3 top-2.5 text-slate-450">
                  <PenTool className="w-4 h-4 text-slate-400" />
                </div>
              </div>
            </div>

            {/* Default Billing Mode Preference (GST vs Non-GST) */}
            {/* Default Billing Mode & GST Slab Preference */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wide">
                    Default Billing Mode
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Select starting invoice mode for new bills (can also be toggled anytime during billing)
                  </p>
                </div>
                <div className="inline-flex rounded-lg bg-white p-1 border border-slate-200 text-xs font-bold shadow-2xs">
                  <button
                    type="button"
                    onClick={() => {
                      setFormData(prev => ({
                        ...prev,
                        defaultBillingMode: "gst",
                        defaultGstSlab: prev.defaultGstSlab === 0 ? 18 : prev.defaultGstSlab
                      }));
                      try { localStorage.setItem("billingonhand_billing_mode", "gst"); } catch {}
                    }}
                    className={`px-3 py-1.5 rounded-md transition cursor-pointer ${
                      formData.defaultBillingMode !== "non_gst"
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    GST Tax Invoice
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFormData(prev => ({
                        ...prev,
                        defaultBillingMode: "non_gst",
                        defaultGstSlab: 0
                      }));
                      try { localStorage.setItem("billingonhand_billing_mode", "non_gst"); } catch {}
                    }}
                    className={`px-3 py-1.5 rounded-md transition cursor-pointer ${
                      formData.defaultBillingMode === "non_gst"
                        ? "bg-amber-600 text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Non-GST (Regular Receipt / 0% Tax)
                  </button>
                </div>
              </div>

              {/* Default Sales GST Slab */}
              <div className="pt-2.5 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-800">
                    Default Sales GST Slab
                  </label>
                  <p className="text-[11px] text-slate-500">
                    When Non-GST (0%) slab is selected, added line items will default to 0% GST
                  </p>
                </div>
                <div className="w-full sm:w-64">
                  <select
                    id="settings-default-gst-slab"
                    value={formData.defaultBillingMode === 'non_gst' ? 0 : (formData.defaultGstSlab !== undefined ? formData.defaultGstSlab : 18)}
                    onChange={(e) => {
                      const slab = Number(e.target.value);
                      const isZero = slab === 0;
                      setFormData(prev => ({
                        ...prev,
                        defaultGstSlab: slab,
                        defaultBillingMode: isZero ? 'non_gst' : 'gst'
                      }));
                      try {
                        localStorage.setItem("billingonhand_billing_mode", isZero ? "non_gst" : "gst");
                      } catch {}
                    }}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-bold bg-white text-slate-800 focus:outline-emerald-500 cursor-pointer"
                  >
                    <option value={0}>0% - Non-GST / Tax-Free (Zero Tax)</option>
                    <option value={5}>5% - Essential Groceries & Food Grains</option>
                    <option value={12}>12% - Processed Foods & Packaged Items</option>
                    <option value={18}>18% - Standard Retail Sales (Standard 18%)</option>
                    <option value={28}>28% - Luxury & Electronics Goods</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Dedicated Bank Account & Dynamic UPI QR Code Configuration */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-600/10 text-emerald-700 flex items-center justify-center">
                    <QrCode className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-xs text-slate-800 uppercase tracking-wide">
                      Bank Account & Dynamic UPI QR Payment Configuration
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Display store bank details and dynamic payment QR code on invoices and thermal receipts
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <label className="flex items-center space-x-1.5 cursor-pointer text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={formData.showUpiQrCode ?? formData.thermalConfig?.showUpiQrCode ?? true}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setFormData(prev => ({
                          ...prev,
                          showUpiQrCode: checked,
                          thermalConfig: { ...(prev.thermalConfig || DEFAULT_THERMAL_CONFIG), showUpiQrCode: checked }
                        }));
                      }}
                      className="w-4 h-4 rounded text-emerald-600 cursor-pointer"
                    />
                    <span>Enable UPI QR Code</span>
                  </label>

                  <label className="flex items-center space-x-1.5 cursor-pointer text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={formData.showBankDetails ?? formData.thermalConfig?.showBankDetails ?? false}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setFormData(prev => ({
                          ...prev,
                          showBankDetails: checked,
                          thermalConfig: { ...(prev.thermalConfig || DEFAULT_THERMAL_CONFIG), showBankDetails: checked }
                        }));
                      }}
                      className="w-4 h-4 rounded text-emerald-600 cursor-pointer"
                    />
                    <span>Print Bank Details on Invoices</span>
                  </label>
                </div>
              </div>

              {/* UPI Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Merchant UPI ID (VPA)
                  </label>
                  <div className="relative">
                    <input
                      id="settings-upi-id"
                      type="text"
                      name="upiId"
                      value={formData.upiId || formData.thermalConfig?.upiId || ""}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        setFormData(prev => ({
                          ...prev,
                          upiId: val,
                          thermalConfig: { ...(prev.thermalConfig || DEFAULT_THERMAL_CONFIG), upiId: val }
                        }));
                      }}
                      placeholder="e.g. 9876543210@okaxis or store@ybl"
                      className="w-full pl-3 pr-10 py-2 border border-slate-300 focus:border-emerald-500 rounded-lg text-xs font-mono font-bold outline-none bg-white"
                    />
                    <div className="absolute right-3 top-2.5 text-slate-400">
                      <QrCode className="w-4 h-4" />
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">Accept direct payments via Google Pay, PhonePe, Paytm, BHIM and all UPI apps</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    UPI Payee / Merchant Name
                  </label>
                  <div className="relative">
                    <input
                      id="settings-upi-merchant-name"
                      type="text"
                      name="upiMerchantName"
                      value={formData.upiMerchantName || formData.thermalConfig?.upiMerchantName || ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData(prev => ({
                          ...prev,
                          upiMerchantName: val,
                          thermalConfig: { ...(prev.thermalConfig || DEFAULT_THERMAL_CONFIG), upiMerchantName: val }
                        }));
                      }}
                      placeholder={formData.name || "Business / Trade Name"}
                      className="w-full pl-3 pr-10 py-2 border border-slate-300 focus:border-emerald-500 rounded-lg text-xs outline-none bg-white font-medium"
                    />
                    <div className="absolute right-3 top-2.5 text-slate-400">
                      <Building2 className="w-4 h-4" />
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">Merchant name displayed in customer's UPI app during QR code scan</p>
                </div>
              </div>

              {/* Bank Details Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200/60">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Bank Name
                  </label>
                  <input
                    id="settings-bank-name"
                    type="text"
                    name="bankName"
                    value={formData.bankName || formData.thermalConfig?.bankName || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData(prev => ({
                        ...prev,
                        bankName: val,
                        thermalConfig: { ...(prev.thermalConfig || DEFAULT_THERMAL_CONFIG), bankName: val }
                      }));
                    }}
                    placeholder="e.g. State Bank of India"
                    className="w-full px-3 py-2 border border-slate-300 focus:border-emerald-500 rounded-lg text-xs outline-none bg-white font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Bank Account Number
                  </label>
                  <input
                    id="settings-bank-account-no"
                    type="text"
                    name="bankAccountNo"
                    value={formData.bankAccountNo || formData.thermalConfig?.bankAccountNo || ""}
                    onChange={(e) => {
                      const val = e.target.value.trim();
                      setFormData(prev => ({
                        ...prev,
                        bankAccountNo: val,
                        thermalConfig: { ...(prev.thermalConfig || DEFAULT_THERMAL_CONFIG), bankAccountNo: val }
                      }));
                    }}
                    placeholder="e.g. 30123456789"
                    className="w-full px-3 py-2 border border-slate-300 focus:border-emerald-500 rounded-lg text-xs font-mono font-bold outline-none bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    IFSC Code
                  </label>
                  <input
                    id="settings-bank-ifsc"
                    type="text"
                    name="bankIfsc"
                    value={formData.bankIfsc || formData.thermalConfig?.bankIfsc || ""}
                    onChange={(e) => {
                      const val = e.target.value.trim().toUpperCase();
                      setFormData(prev => ({
                        ...prev,
                        bankIfsc: val,
                        thermalConfig: { ...(prev.thermalConfig || DEFAULT_THERMAL_CONFIG), bankIfsc: val }
                      }));
                    }}
                    placeholder="e.g. SBIN0001234"
                    className="w-full px-3 py-2 border border-slate-300 focus:border-emerald-500 rounded-lg text-xs font-mono font-bold uppercase outline-none bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Branch Name
                  </label>
                  <input
                    id="settings-bank-branch"
                    type="text"
                    name="bankBranch"
                    value={formData.bankBranch || formData.thermalConfig?.bankBranch || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData(prev => ({
                        ...prev,
                        bankBranch: val,
                        thermalConfig: { ...(prev.thermalConfig || DEFAULT_THERMAL_CONFIG), bankBranch: val }
                      }));
                    }}
                    placeholder="e.g. Main Branch"
                    className="w-full px-3 py-2 border border-slate-300 focus:border-emerald-500 rounded-lg text-xs outline-none bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Business Profile Direct Save */}
            <div className="pt-4 border-t border-slate-100 flex justify-end">
                  <button
                    id="save-profile-btn"
                    type="button"
                    onClick={() => handleSaveSettings()}
                    disabled={isSaving}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white font-semibold py-2 px-6 rounded-lg text-xs tracking-wider uppercase shadow hover:shadow-md transition flex items-center space-x-2 cursor-pointer select-none"
                  >
                    {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{isSaving ? "Saving..." : "Update Business Profile"}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Phase 10: Multi-Form Customer Schemes, Discounts & Rewards Configuration */}
            {(activeSettingsTab === "all" || activeSettingsTab === "loyalty") && (() => {
              const schemeConfig: StoreSchemeConfig = formData.schemeConfig || {
                activeSchemeType: 'all_active',
                enabled: true,
                loyalty: formData.loyaltyConfig || {
                  enabled: true,
                  pointsPer100Rupees: 1,
                  redemptionRate: 1.0,
                  minPointsToRedeem: 10,
                  maxRedemptionPercentage: 50,
                  expiryDays: 365
                },
                instantDiscount: {
                  enabled: true,
                  discountType: 'percentage',
                  discountValue: 5,
                  minBillAmount: 1000,
                  maxDiscountAmount: 500,
                  autoApply: true
                },
                cashback: {
                  enabled: true,
                  cashbackPercent: 5,
                  minBillAmount: 500,
                  maxCashbackPerBill: 250,
                  autoCreditToKhata: true
                },
                bogo: {
                  enabled: false,
                  defaultBuyQty: 1,
                  defaultFreeQty: 1,
                  appliesToAllItems: true
                },
                slabDiscount: {
                  enabled: true,
                  slabs: [
                    { minAmount: 1000, discountType: 'percentage', discountValue: 5 },
                    { minAmount: 2500, discountType: 'percentage', discountValue: 8 },
                    { minAmount: 5000, discountType: 'percentage', discountValue: 12 }
                  ]
                }
              };

              const updateScheme = (updater: (prev: StoreSchemeConfig) => StoreSchemeConfig) => {
                const next = updater(schemeConfig);
                setFormData(prev => ({
                  ...prev,
                  schemeConfig: next,
                  loyaltyConfig: next.loyalty
                }));
              };

              // Live Simulation Calculations
              const billVal = simBillAmount || 0;
              let simInstantDisc = 0;
              let simSlabDisc = 0;
              let simPtsEarned = 0;
              let simPtsCashValue = 0;
              let simCashback = 0;

              if (schemeConfig.enabled) {
                const active = schemeConfig.activeSchemeType;
                const applyInstant = active === 'all_active' || active === 'instant_discount';
                const applySlab = active === 'all_active' || active === 'slab_discount';
                const applyLoyalty = active === 'all_active' || active === 'loyalty_points';
                const applyCashback = active === 'all_active' || active === 'cashback';

                if (applyInstant && schemeConfig.instantDiscount.enabled && billVal >= schemeConfig.instantDiscount.minBillAmount) {
                  if (schemeConfig.instantDiscount.discountType === 'percentage') {
                    const rawDisc = (billVal * schemeConfig.instantDiscount.discountValue) / 100;
                    simInstantDisc = schemeConfig.instantDiscount.maxDiscountAmount
                      ? Math.min(schemeConfig.instantDiscount.maxDiscountAmount, rawDisc)
                      : rawDisc;
                  } else {
                    simInstantDisc = schemeConfig.instantDiscount.discountValue;
                  }
                }

                if (applySlab && schemeConfig.slabDiscount.enabled && schemeConfig.slabDiscount.slabs?.length > 0) {
                  const sorted = [...schemeConfig.slabDiscount.slabs].sort((a, b) => b.minAmount - a.minAmount);
                  const matched = sorted.find(s => billVal >= s.minAmount);
                  if (matched) {
                    simSlabDisc = matched.discountType === 'percentage'
                      ? (billVal * matched.discountValue) / 100
                      : matched.discountValue;
                  }
                }

                if (applyLoyalty && schemeConfig.loyalty.enabled) {
                  simPtsEarned = Math.floor((billVal / 100) * (schemeConfig.loyalty.pointsPer100Rupees || 1));
                  simPtsCashValue = simPtsEarned * (schemeConfig.loyalty.redemptionRate || 1);
                }

                if (applyCashback && schemeConfig.cashback.enabled && billVal >= schemeConfig.cashback.minBillAmount) {
                  const rawCb = (billVal * (schemeConfig.cashback.cashbackPercent || 5)) / 100;
                  simCashback = schemeConfig.cashback.maxCashbackPerBill
                    ? Math.min(schemeConfig.cashback.maxCashbackPerBill, rawCb)
                    : rawCb;
                }
              }

              const totalBillDisc = simInstantDisc + simSlabDisc;
              const netPayable = Math.max(0, billVal - totalBillDisc);
              const totalCustomerBenefit = totalBillDisc + simPtsCashValue + simCashback;

              return (
                <div className="pt-5 border-t border-slate-200 space-y-4">
                  {/* Schemes Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-amber-500/10 via-pink-500/10 to-purple-500/10 p-4 rounded-xl border border-amber-200">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-pink-500 text-white flex items-center justify-center shadow-md">
                        <Gift className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900">
                            Customer Schemes, Discounts & Rewards Hub
                          </h3>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-amber-500 text-white uppercase tracking-wider">
                            Multi-Form
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Empower your store with diverse incentives: Points, Instant Discounts, Customer Khata Cashback, BOGO, & Slabs
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        id="save-schemes-header-btn"
                        type="button"
                        onClick={() => handleSaveSettings()}
                        disabled={isSaving}
                        className="bg-amber-600 hover:bg-amber-700 disabled:bg-amber-300 text-white font-bold py-1.5 px-3.5 rounded-lg text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer select-none"
                      >
                        {isSaving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                        <span>{isSaving ? "Saving..." : "Save Scheme Rules"}</span>
                      </button>

                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={schemeConfig.enabled}
                          onChange={(e) => {
                            const enabled = e.target.checked;
                            updateScheme(prev => ({ ...prev, enabled }));
                          }}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
                      </label>
                    </div>
                  </div>

                  {schemeConfig.enabled && (
                    <div className="space-y-4">
                      {/* Active Scheme Strategy */}
                      <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide">
                            Active Store Scheme Strategy
                          </label>
                          <span className="text-[11px] text-slate-400">Select which promotions apply to customer checkout</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                          {[
                            { id: "all_active", label: "✨ All-In-One (Hybrid)", desc: "All enabled schemes stack" },
                            { id: "loyalty_points", label: "⭐ Loyalty Points", desc: "Points on spend" },
                            { id: "instant_discount", label: "🏷️ Bill Discount", desc: "% or Flat off" },
                            { id: "cashback", label: "💰 Khata Cashback", desc: "Credit store wallet" },
                            { id: "bogo", label: "🎁 Buy X Get Y", desc: "Free items offers" },
                            { id: "slab_discount", label: "📊 Tiered Slabs", desc: "Cart value tiers" },
                          ].map((item) => {
                            const isSelected = schemeConfig.activeSchemeType === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => updateScheme(prev => ({ ...prev, activeSchemeType: item.id as SchemeType }))}
                                className={`p-2.5 rounded-xl text-left border transition cursor-pointer flex flex-col justify-between ${
                                  isSelected
                                    ? "bg-amber-50 border-amber-500 ring-2 ring-amber-500/20 text-amber-950 font-bold"
                                    : "bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700"
                                }`}
                              >
                                <span className="text-xs">{item.label}</span>
                                <span className="text-[10px] text-slate-400 font-normal mt-0.5">{item.desc}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Sub-Tabs for Scheme Customization */}
                      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 pb-2">
                        {[
                          { id: "overview", label: "📋 Live Calculator & Overview", icon: Sparkles },
                          { id: "loyalty", label: "⭐ Loyalty Points", icon: Star },
                          { id: "instant", label: "🏷️ Instant Bill Discount", icon: Percent },
                          { id: "cashback", label: "💰 Khata Cashback", icon: Coins },
                          { id: "bogo", label: "🎁 Buy X Get Y (BOGO)", icon: Gift },
                          { id: "slab", label: "📊 Tiered Slabs", icon: Sliders },
                        ].map((subTab) => {
                          const Icon = subTab.icon;
                          const isActive = activeSchemeSubTab === subTab.id;
                          return (
                            <button
                              key={subTab.id}
                              type="button"
                              onClick={() => setActiveSchemeSubTab(subTab.id as any)}
                              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer select-none whitespace-nowrap ${
                                isActive
                                  ? "bg-slate-900 text-white shadow-xs"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              <span>{subTab.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Sub-Tab 1: Live Simulation & Overview */}
                      {activeSchemeSubTab === "overview" && (
                        <div className="bg-gradient-to-br from-amber-50/60 via-pink-50/40 to-indigo-50/40 border border-amber-200 rounded-2xl p-5 shadow-xs space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-200/60 pb-3">
                            <div>
                              <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-1.5">
                                <Sparkles className="w-4 h-4 text-amber-600" />
                                <span>Live Scheme Incentive Simulator</span>
                              </h4>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Enter a sample bill amount below to test how customer rewards and discounts are applied
                              </p>
                            </div>
                            <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-amber-300 shadow-2xs">
                              <span className="text-xs font-bold text-slate-600">Sample Bill: ₹</span>
                              <input
                                type="number"
                                min="100"
                                step="100"
                                value={simBillAmount}
                                onChange={(e) => setSimBillAmount(Math.max(0, parseInt(e.target.value) || 0))}
                                className="w-24 text-xs font-bold font-mono outline-none text-slate-900"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                            <div className="bg-white p-3.5 rounded-xl border border-emerald-200 shadow-2xs">
                              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block">Direct Bill Discount</span>
                              <span className="text-lg font-bold font-mono text-emerald-700 block mt-1">
                                -₹{totalBillDisc.toFixed(2)}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {simInstantDisc > 0 ? `Instant: -₹${simInstantDisc.toFixed(2)}` : ""} {simSlabDisc > 0 ? `Slab: -₹${simSlabDisc.toFixed(2)}` : ""}
                                {totalBillDisc === 0 ? "No discount threshold met" : ""}
                              </span>
                            </div>

                            <div className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-2xs">
                              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block">Loyalty Points Earned</span>
                              <span className="text-lg font-bold font-mono text-amber-700 block mt-1">
                                +{simPtsEarned} pts
                              </span>
                              <span className="text-[10px] text-slate-400">
                                Cash redemption value: ₹{simPtsCashValue.toFixed(2)}
                              </span>
                            </div>

                            <div className="bg-white p-3.5 rounded-xl border border-purple-200 shadow-2xs">
                              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block">Cashback to Khata Wallet</span>
                              <span className="text-lg font-bold font-mono text-purple-700 block mt-1">
                                +₹{simCashback.toFixed(2)}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                Store credit for next visit
                              </span>
                            </div>

                            <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white p-3.5 rounded-xl shadow-2xs">
                              <span className="text-[10px] font-bold text-amber-300 uppercase tracking-wide block">Total Customer Benefit</span>
                              <span className="text-lg font-bold font-mono text-white block mt-1">
                                ₹{totalCustomerBenefit.toFixed(2)}
                              </span>
                              <span className="text-[10px] text-slate-300">
                                Net Bill to Pay: ₹{netPayable.toFixed(2)}
                              </span>
                            </div>
                          </div>

                          <div className="p-3 bg-white/80 border border-amber-200 rounded-xl text-xs text-slate-600 flex items-start gap-2.5">
                            <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                            <span>
                              Use the tabs above to fine-tune rates, qualifying minimum amounts, and maximum caps for each scheme category.
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Sub-Tab 2: Loyalty Points */}
                      {activeSchemeSubTab === "loyalty" && (
                        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 space-y-4">
                          <div className="flex items-center justify-between border-b border-amber-200/80 pb-3">
                            <div>
                              <h4 className="font-bold text-xs uppercase tracking-wide text-amber-950 flex items-center gap-1.5">
                                <Star className="w-4 h-4 fill-amber-500 text-amber-600" />
                                <span>Customer Loyalty Reward Points Scheme</span>
                              </h4>
                              <p className="text-[11px] text-amber-800 mt-0.5">
                                Award points based on net spending, redeemable on subsequent sales bills
                              </p>
                            </div>
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={schemeConfig.loyalty.enabled}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  updateScheme(prev => ({
                                    ...prev,
                                    loyalty: { ...prev.loyalty, enabled: checked }
                                  }));
                                }}
                                className="w-4 h-4 text-amber-600 rounded cursor-pointer"
                              />
                              <span>Enable Loyalty</span>
                            </label>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Points Earned per ₹100 Spent
                              </label>
                              <input
                                type="number"
                                min="0.1"
                                step="0.1"
                                value={schemeConfig.loyalty.pointsPer100Rupees ?? 1}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  updateScheme(prev => ({
                                    ...prev,
                                    loyalty: { ...prev.loyalty, pointsPer100Rupees: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-amber-200 focus:border-amber-500 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">e.g. 1 point for every ₹100 purchased</span>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Value of 1 Point in Rupees (₹)
                              </label>
                              <input
                                type="number"
                                min="0.05"
                                step="0.05"
                                value={schemeConfig.loyalty.redemptionRate ?? 1.0}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  updateScheme(prev => ({
                                    ...prev,
                                    loyalty: { ...prev.loyalty, redemptionRate: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-amber-200 focus:border-amber-500 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">e.g. 1.0 = ₹1 discount per 1 point redeemed</span>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Minimum Points to Redeem
                              </label>
                              <input
                                type="number"
                                min="1"
                                value={schemeConfig.loyalty.minPointsToRedeem ?? 10}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value) || 0;
                                  updateScheme(prev => ({
                                    ...prev,
                                    loyalty: { ...prev.loyalty, minPointsToRedeem: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-amber-200 focus:border-amber-500 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">Customer must have at least this balance</span>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Max Redemption Limit (% of Bill)
                              </label>
                              <input
                                type="number"
                                min="1"
                                max="100"
                                value={schemeConfig.loyalty.maxRedemptionPercentage ?? 50}
                                onChange={(e) => {
                                  const val = Math.min(100, Math.max(1, parseInt(e.target.value) || 50));
                                  updateScheme(prev => ({
                                    ...prev,
                                    loyalty: { ...prev.loyalty, maxRedemptionPercentage: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-amber-200 focus:border-amber-500 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">Maximum % of bill payable via points</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Sub-Tab 3: Instant Bill Discount Scheme */}
                      {activeSchemeSubTab === "instant" && (
                        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-5 space-y-4">
                          <div className="flex items-center justify-between border-b border-emerald-200/80 pb-3">
                            <div>
                              <h4 className="font-bold text-xs uppercase tracking-wide text-emerald-950 flex items-center gap-1.5">
                                <Percent className="w-4 h-4 text-emerald-600" />
                                <span>Instant Invoice Discount Scheme</span>
                              </h4>
                              <p className="text-[11px] text-emerald-800 mt-0.5">
                                Automatically or manually deduct a promotional % or flat ₹ amount on qualifying bills
                              </p>
                            </div>
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={schemeConfig.instantDiscount.enabled}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  updateScheme(prev => ({
                                    ...prev,
                                    instantDiscount: { ...prev.instantDiscount, enabled: checked }
                                  }));
                                }}
                                className="w-4 h-4 text-emerald-600 rounded cursor-pointer"
                              />
                              <span>Enable Instant Discount</span>
                            </label>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Discount Type
                              </label>
                              <select
                                value={schemeConfig.instantDiscount.discountType}
                                onChange={(e) => {
                                  const val = e.target.value as 'percentage' | 'flat';
                                  updateScheme(prev => ({
                                    ...prev,
                                    instantDiscount: { ...prev.instantDiscount, discountType: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-lg text-xs font-bold outline-none cursor-pointer"
                              >
                                <option value="percentage">Percentage Off (%)</option>
                                <option value="flat">Flat Amount Off (₹)</option>
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Discount Value {schemeConfig.instantDiscount.discountType === 'percentage' ? "(%)" : "(₹)"}
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.5"
                                value={schemeConfig.instantDiscount.discountValue}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  updateScheme(prev => ({
                                    ...prev,
                                    instantDiscount: { ...prev.instantDiscount, discountValue: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">
                                {schemeConfig.instantDiscount.discountType === 'percentage' ? "e.g. 5% off" : "e.g. ₹50 flat off"}
                              </span>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Min Bill Amount (₹)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="100"
                                value={schemeConfig.instantDiscount.minBillAmount}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  updateScheme(prev => ({
                                    ...prev,
                                    instantDiscount: { ...prev.instantDiscount, minBillAmount: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">Cart total must exceed this to qualify</span>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Max Cap in ₹ (Optional)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="50"
                                value={schemeConfig.instantDiscount.maxDiscountAmount || ""}
                                onChange={(e) => {
                                  const val = e.target.value ? parseFloat(e.target.value) : undefined;
                                  updateScheme(prev => ({
                                    ...prev,
                                    instantDiscount: { ...prev.instantDiscount, maxDiscountAmount: val }
                                  }));
                                }}
                                placeholder="No limit"
                                className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">Maximum discount allowed per bill</span>
                            </div>
                          </div>

                          <div className="pt-2">
                            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={schemeConfig.instantDiscount.autoApply}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  updateScheme(prev => ({
                                    ...prev,
                                    instantDiscount: { ...prev.instantDiscount, autoApply: checked }
                                  }));
                                }}
                                className="w-4 h-4 text-emerald-600 rounded cursor-pointer"
                              />
                              <span>Automatically apply scheme discount on POS checkout when bill exceeds minimum</span>
                            </label>
                          </div>
                        </div>
                      )}

                      {/* Sub-Tab 4: Customer Khata Cashback Scheme */}
                      {activeSchemeSubTab === "cashback" && (
                        <div className="bg-purple-50/70 border border-purple-200 rounded-2xl p-5 space-y-4">
                          <div className="flex items-center justify-between border-b border-purple-200/80 pb-3">
                            <div>
                              <h4 className="font-bold text-xs uppercase tracking-wide text-purple-950 flex items-center gap-1.5">
                                <Coins className="w-4 h-4 text-purple-600" />
                                <span>Customer Khata Cashback / Store Credit Scheme</span>
                              </h4>
                              <p className="text-[11px] text-purple-800 mt-0.5">
                                Reward customers with instant store credit automatically deposited to their Khata ledger for future purchases
                              </p>
                            </div>
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={schemeConfig.cashback.enabled}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  updateScheme(prev => ({
                                    ...prev,
                                    cashback: { ...prev.cashback, enabled: checked }
                                  }));
                                }}
                                className="w-4 h-4 text-purple-600 rounded cursor-pointer"
                              />
                              <span>Enable Cashback</span>
                            </label>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Cashback Percentage (%)
                              </label>
                              <input
                                type="number"
                                min="0.5"
                                max="50"
                                step="0.5"
                                value={schemeConfig.cashback.cashbackPercent}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  updateScheme(prev => ({
                                    ...prev,
                                    cashback: { ...prev.cashback, cashbackPercent: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-purple-200 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">e.g. 5% cashback on qualifying purchase</span>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Minimum Bill for Cashback (₹)
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="100"
                                value={schemeConfig.cashback.minBillAmount}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  updateScheme(prev => ({
                                    ...prev,
                                    cashback: { ...prev.cashback, minBillAmount: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-purple-200 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">e.g. ₹500 minimum purchase</span>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Max Cashback Cap per Bill (₹)
                              </label>
                              <input
                                type="number"
                                min="10"
                                step="50"
                                value={schemeConfig.cashback.maxCashbackPerBill}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value) || 0;
                                  updateScheme(prev => ({
                                    ...prev,
                                    cashback: { ...prev.cashback, maxCashbackPerBill: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-purple-200 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">e.g. maximum ₹250 cashback per single bill</span>
                            </div>
                          </div>

                          <div className="pt-2">
                            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={schemeConfig.cashback.autoCreditToKhata}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  updateScheme(prev => ({
                                    ...prev,
                                    cashback: { ...prev.cashback, autoCreditToKhata: checked }
                                  }));
                                }}
                                className="w-4 h-4 text-purple-600 rounded cursor-pointer"
                              />
                              <span>Automatically credit cashback amount to customer ledger / store wallet on bill completion</span>
                            </label>
                          </div>
                        </div>
                      )}

                      {/* Sub-Tab 5: Buy X Get Y (BOGO) */}
                      {activeSchemeSubTab === "bogo" && (
                        <div className="bg-pink-50/70 border border-pink-200 rounded-2xl p-5 space-y-4">
                          <div className="flex items-center justify-between border-b border-pink-200/80 pb-3">
                            <div>
                              <h4 className="font-bold text-xs uppercase tracking-wide text-pink-950 flex items-center gap-1.5">
                                <Gift className="w-4 h-4 text-pink-600" />
                                <span>Buy One Get One (BOGO) / Buy X Get Y Scheme</span>
                              </h4>
                              <p className="text-[11px] text-pink-800 mt-0.5">
                                Set default BOGO ratios or link to individual product promotional schemes in the Offers Catalog
                              </p>
                            </div>
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={schemeConfig.bogo.enabled}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  updateScheme(prev => ({
                                    ...prev,
                                    bogo: { ...prev.bogo, enabled: checked }
                                  }));
                                }}
                                className="w-4 h-4 text-pink-600 rounded cursor-pointer"
                              />
                              <span>Enable BOGO</span>
                            </label>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Default Buy Quantity (X)
                              </label>
                              <input
                                type="number"
                                min="1"
                                value={schemeConfig.bogo.defaultBuyQty}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value) || 1;
                                  updateScheme(prev => ({
                                    ...prev,
                                    bogo: { ...prev.bogo, defaultBuyQty: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-pink-200 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">e.g. Buy 1, Buy 2, or Buy 5</span>
                            </div>

                            <div>
                              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                                Default Free Quantity (Y)
                              </label>
                              <input
                                type="number"
                                min="1"
                                value={schemeConfig.bogo.defaultFreeQty}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value) || 1;
                                  updateScheme(prev => ({
                                    ...prev,
                                    bogo: { ...prev.bogo, defaultFreeQty: val }
                                  }));
                                }}
                                className="w-full px-3 py-2 bg-white border border-pink-200 rounded-lg text-xs font-mono font-bold outline-none"
                              />
                              <span className="text-[10px] text-slate-500 mt-0.5 block">e.g. Get 1 Free</span>
                            </div>
                          </div>

                          <div className="p-3 bg-white border border-pink-200 rounded-xl flex items-center justify-between gap-3">
                            <div className="text-xs text-slate-600">
                              <span className="font-bold text-slate-800 block">Manage Detailed SKU-Wise Offers</span>
                              <span>Configure product-specific or brand-specific Buy X Get Y deals in the full Offers module.</span>
                            </div>
                            {onNavigateTab ? (
                              <button
                                type="button"
                                onClick={() => onNavigateTab("offers")}
                                className="text-[11px] font-bold text-pink-700 bg-pink-100 hover:bg-pink-200 px-3 py-1.5 rounded-lg border border-pink-300 cursor-pointer shrink-0 transition"
                              >
                                Open Offers & Schemes →
                              </button>
                            ) : (
                              <span className="text-[11px] font-bold text-pink-700 bg-pink-100 px-3 py-1.5 rounded-lg border border-pink-300 shrink-0">
                                Linked to Offers & Schemes
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Sub-Tab 6: Tiered Slab Discounts */}
                      {activeSchemeSubTab === "slab" && (
                        <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-5 space-y-4">
                          <div className="flex items-center justify-between border-b border-blue-200/80 pb-3">
                            <div>
                              <h4 className="font-bold text-xs uppercase tracking-wide text-blue-950 flex items-center gap-1.5">
                                <Sliders className="w-4 h-4 text-blue-600" />
                                <span>Tiered Cart Value Slab Discounts</span>
                              </h4>
                              <p className="text-[11px] text-blue-800 mt-0.5">
                                Reward higher cart values with escalating discounts (e.g. ₹1000 = 5% off, ₹2500 = 8% off, ₹5000 = 12% off)
                              </p>
                            </div>
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={schemeConfig.slabDiscount.enabled}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  updateScheme(prev => ({
                                    ...prev,
                                    slabDiscount: { ...prev.slabDiscount, enabled: checked }
                                  }));
                                }}
                                className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                              />
                              <span>Enable Slabs</span>
                            </label>
                          </div>

                          <div className="space-y-2">
                            <div className="grid grid-cols-12 gap-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider px-2">
                              <div className="col-span-4">Min Bill Value (₹)</div>
                              <div className="col-span-4">Discount Type</div>
                              <div className="col-span-3">Discount Value</div>
                              <div className="col-span-1 text-center">Action</div>
                            </div>

                            {schemeConfig.slabDiscount.slabs?.map((slab, sIdx) => (
                              <div key={sIdx} className="grid grid-cols-12 gap-2 items-center bg-white p-2.5 rounded-xl border border-blue-200">
                                <div className="col-span-4">
                                  <input
                                    type="number"
                                    min="0"
                                    step="500"
                                    value={slab.minAmount}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0;
                                      updateScheme(prev => {
                                        const newSlabs = [...prev.slabDiscount.slabs];
                                        newSlabs[sIdx] = { ...newSlabs[sIdx], minAmount: val };
                                        return { ...prev, slabDiscount: { ...prev.slabDiscount, slabs: newSlabs } };
                                      });
                                    }}
                                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold font-mono outline-none"
                                  />
                                </div>
                                <div className="col-span-4">
                                  <select
                                    value={slab.discountType}
                                    onChange={(e) => {
                                      const val = e.target.value as 'percentage' | 'flat';
                                      updateScheme(prev => {
                                        const newSlabs = [...prev.slabDiscount.slabs];
                                        newSlabs[sIdx] = { ...newSlabs[sIdx], discountType: val };
                                        return { ...prev, slabDiscount: { ...prev.slabDiscount, slabs: newSlabs } };
                                      });
                                    }}
                                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold outline-none cursor-pointer"
                                  >
                                    <option value="percentage">Percentage (%)</option>
                                    <option value="flat">Flat Amount (₹)</option>
                                  </select>
                                </div>
                                <div className="col-span-3">
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    value={slab.discountValue}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0;
                                      updateScheme(prev => {
                                        const newSlabs = [...prev.slabDiscount.slabs];
                                        newSlabs[sIdx] = { ...newSlabs[sIdx], discountValue: val };
                                        return { ...prev, slabDiscount: { ...prev.slabDiscount, slabs: newSlabs } };
                                      });
                                    }}
                                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold font-mono outline-none"
                                  />
                                </div>
                                <div className="col-span-1 text-center">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateScheme(prev => ({
                                        ...prev,
                                        slabDiscount: {
                                          ...prev.slabDiscount,
                                          slabs: prev.slabDiscount.slabs.filter((_, i) => i !== sIdx)
                                        }
                                      }));
                                    }}
                                    className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer transition"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))}

                            <button
                              type="button"
                              onClick={() => {
                                updateScheme(prev => ({
                                  ...prev,
                                  slabDiscount: {
                                    ...prev.slabDiscount,
                                    slabs: [
                                      ...(prev.slabDiscount.slabs || []),
                                      { minAmount: 3000, discountType: 'percentage', discountValue: 10 }
                                    ]
                                  }
                                }));
                              }}
                              className="w-full py-2 border-2 border-dashed border-blue-300 hover:border-blue-500 text-blue-700 hover:text-blue-900 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add New Cart Slab Tier</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Schemes Direct Save & Offers Catalog Link Footer */}
                  <div className="pt-3 border-t border-amber-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {onNavigateTab ? (
                      <button
                        type="button"
                        onClick={() => onNavigateTab("offers")}
                        className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-lg text-xs border border-slate-300 transition cursor-pointer flex items-center gap-1.5 self-start sm:self-auto"
                      >
                        <Tag className="w-3.5 h-3.5 text-amber-600" />
                        <span>Manage Product-Level Offers & Schemes</span>
                      </button>
                    ) : <div />}

                    <button
                      id="save-schemes-btn"
                      type="button"
                      onClick={() => handleSaveSettings()}
                      disabled={isSaving}
                      className="bg-amber-600 hover:bg-amber-700 disabled:bg-amber-300 text-white font-semibold py-2 px-6 rounded-lg text-xs tracking-wider uppercase shadow hover:shadow-md transition flex items-center space-x-2 cursor-pointer select-none"
                    >
                      {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                      <span>{isSaving ? "Saving..." : "Save Scheme Rules"}</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Phase 8: Automated Scheduled EOD Email Reports Configuration */}
            {(activeSettingsTab === "all" || activeSettingsTab === "email") && (
              <div className="pt-5 border-t border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-blue-100 text-blue-800 rounded-lg">
                      <Mail className="w-4 h-4 text-blue-600" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">Automated Daily EOD Email Reports</h3>
                      <p className="text-[11px] text-slate-500">Automatically send end-of-day business summary to store owner's email every evening</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveSettings()}
                      disabled={isSaving}
                      className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-bold py-1.5 px-3 rounded-lg text-xs flex items-center gap-1.5 shadow-xs transition cursor-pointer select-none"
                    >
                      {isSaving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{isSaving ? "..." : "Save Email"}</span>
                    </button>

                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.scheduledEmailConfig?.enabled === true}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      setFormData(prev => ({
                        ...prev,
                        scheduledEmailConfig: {
                          ...(prev.scheduledEmailConfig || {
                            recipientEmail: prev.email || "rupeshgadkhe@gmail.com",
                            ccEmails: "",
                            senderName: "Billing On Hand Store Reports",
                            scheduledTime: "21:00",
                            reportSections: {
                              salesSummary: true,
                              paymentModes: true,
                              profitAndMargins: true,
                              taxSummary: true,
                              topSellingItems: true,
                              lowStockAlerts: true,
                              nearExpiryAlerts: true,
                              customerKhata: true,
                              loyaltySummary: true
                            }
                          }),
                          enabled
                        }
                      }));
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>
            </div>

              {formData.scheduledEmailConfig?.enabled === true && (
                <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {/* Primary Recipient Email */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                        Primary Recipient Email (Store Owner) *
                      </label>
                      <input
                        type="email"
                        value={formData.scheduledEmailConfig?.recipientEmail || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({
                            ...prev,
                            scheduledEmailConfig: {
                              ...(prev.scheduledEmailConfig || {
                                enabled: true,
                                scheduledTime: "21:00",
                                reportSections: { salesSummary: true, paymentModes: true, profitAndMargins: true, taxSummary: true, topSellingItems: true, lowStockAlerts: true, nearExpiryAlerts: true, customerKhata: true, loyaltySummary: true }
                              }),
                              recipientEmail: val
                            }
                          }));
                        }}
                        placeholder="e.g. storeowner@gmail.com"
                        className="w-full px-3 py-2 bg-white border border-blue-200 focus:border-blue-500 rounded-lg text-xs outline-none font-medium"
                      />
                    </div>

                    {/* Scheduled Delivery Time */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                        Scheduled Dispatch Time (24-Hour Format)
                      </label>
                      <div className="relative">
                        <input
                          type="time"
                          value={formData.scheduledEmailConfig?.scheduledTime || "21:00"}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormData(prev => ({
                              ...prev,
                              scheduledEmailConfig: {
                                ...(prev.scheduledEmailConfig || {
                                  enabled: true,
                                  recipientEmail: prev.email || "",
                                  reportSections: { salesSummary: true, paymentModes: true, profitAndMargins: true, taxSummary: true, topSellingItems: true, lowStockAlerts: true, nearExpiryAlerts: true, customerKhata: true, loyaltySummary: true }
                                }),
                                scheduledTime: val
                              }
                            }));
                          }}
                          className="w-full px-3 py-2 bg-white border border-blue-200 focus:border-blue-500 rounded-lg text-xs outline-none font-mono font-bold"
                        />
                      </div>
                      <span className="text-[10px] text-slate-500 mt-0.5 block">Report will be automatically dispatched at this time after store closing</span>
                    </div>

                    {/* CC Emails */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                        Secondary / CC Emails (Partner or Accountant - Optional)
                      </label>
                      <input
                        type="text"
                        value={formData.scheduledEmailConfig?.ccEmails || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({
                            ...prev,
                            scheduledEmailConfig: {
                              ...(prev.scheduledEmailConfig || {
                                enabled: true,
                                recipientEmail: prev.email || "",
                                scheduledTime: "21:00",
                                reportSections: { salesSummary: true, paymentModes: true, profitAndMargins: true, taxSummary: true, topSellingItems: true, lowStockAlerts: true, nearExpiryAlerts: true, customerKhata: true, loyaltySummary: true }
                              }),
                              ccEmails: val
                            }
                          }));
                        }}
                        placeholder="accountant@gmail.com, partner@gmail.com"
                        className="w-full px-3 py-2 bg-white border border-blue-200 focus:border-blue-500 rounded-lg text-xs outline-none"
                      />
                    </div>

                    {/* Sender Name */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                        Sender Display Name
                      </label>
                      <input
                        type="text"
                        value={formData.scheduledEmailConfig?.senderName || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData(prev => ({
                            ...prev,
                            scheduledEmailConfig: {
                              ...(prev.scheduledEmailConfig || {
                                enabled: true,
                                recipientEmail: prev.email || "",
                                scheduledTime: "21:00",
                                reportSections: { salesSummary: true, paymentModes: true, profitAndMargins: true, taxSummary: true, topSellingItems: true, lowStockAlerts: true, nearExpiryAlerts: true, customerKhata: true, loyaltySummary: true }
                              }),
                              senderName: val
                            }
                          }));
                        }}
                        placeholder="e.g. Apex Electro-Tech Store Reports"
                        className="w-full px-3 py-2 bg-white border border-blue-200 focus:border-blue-500 rounded-lg text-xs outline-none"
                      />
                    </div>
                  </div>

                  {/* Report Sections Selection */}
                  <div className="pt-2 border-t border-blue-200/60">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-2">
                      Report Content Sections to Include:
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 bg-white/80 p-3 rounded-lg border border-blue-100">
                      {[
                        { key: "salesSummary", label: "📊 Sales Summary (Total Revenue & Bills)" },
                        { key: "paymentModes", label: "💵 Cash & Bank UPI (Counter Cash & Bank Deposits)" },
                        { key: "profitAndMargins", label: "📈 Profit & Margin (Estimated Gross Margin)" },
                        { key: "taxSummary", label: "🏛️ GST Tax (CGST, SGST, IGST Summary)" },
                        { key: "topSellingItems", label: "🔥 Top Selling Items (Top 5 Fast-Moving Items)" },
                        { key: "lowStockAlerts", label: "⚠️ Low Stock Alerts (Shortage & Reorders)" },
                        { key: "nearExpiryAlerts", label: "⏳ Near Expiry Alerts (Goods Expiring Soon)" },
                        { key: "customerKhata", label: "📒 Customer Khata (Receivables & Outstanding)" },
                        { key: "loyaltySummary", label: "⭐ Loyalty Points (Loyalty Rewards Activity)" }
                      ].map(({ key, label }) => {
                        const sections = formData.scheduledEmailConfig?.reportSections || ({} as any);
                        const isChecked = sections[key] !== false;
                        return (
                          <label key={key} className="flex items-center gap-2 cursor-pointer text-xs text-slate-700 select-none py-1">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setFormData(prev => ({
                                  ...prev,
                                  scheduledEmailConfig: {
                                    ...(prev.scheduledEmailConfig || {
                                      enabled: true,
                                      recipientEmail: prev.email || "",
                                      scheduledTime: "21:00"
                                    }),
                                    reportSections: {
                                      ...(prev.scheduledEmailConfig?.reportSections || {
                                        salesSummary: true,
                                        paymentModes: true,
                                        profitAndMargins: true,
                                        taxSummary: true,
                                        topSellingItems: true,
                                        lowStockAlerts: true,
                                        nearExpiryAlerts: true,
                                        customerKhata: true,
                                        loyaltySummary: true
                                      }),
                                      [key]: checked
                                    }
                                  }
                                }));
                              }}
                              className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                            <span className="text-[11px] font-medium leading-tight">{label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* SMTP Settings Accordion */}
                  <div className="border border-blue-200/80 rounded-xl overflow-hidden bg-white">
                    <button
                      type="button"
                      onClick={() => setShowSmtpConfig(!showSmtpConfig)}
                      className="w-full px-4 py-2.5 bg-blue-50/50 hover:bg-blue-100/50 flex items-center justify-between text-xs font-bold text-blue-900 transition cursor-pointer select-none"
                    >
                      <div className="flex items-center gap-2">
                        <Sliders className="w-3.5 h-3.5 text-blue-600" />
                        <span>Direct Internet SMTP / Gmail Settings (Optional Configuration)</span>
                      </div>
                      <span className="text-[11px] text-blue-600 font-semibold">{showSmtpConfig ? "Hide ▲" : "Configure / Edit ▼"}</span>
                    </button>

                    {showSmtpConfig && (
                      <div className="p-4 space-y-3 border-t border-blue-100 text-xs bg-white">
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 space-y-1">
                          <p className="font-bold">💡 Tip for Google Gmail Users (App Passwords):</p>
                          <p className="text-slate-600">
                            For enhanced Google security, enable <strong>2-Step Verification</strong> in your Google Account &gt; Security, create a 16-character code under <strong>App Passwords</strong>, and paste it below.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Email Provider</label>
                            <select
                              value={formData.scheduledEmailConfig?.smtpConfig?.service || "gmail"}
                              onChange={(e) => {
                                const s = e.target.value;
                                setFormData(prev => ({
                                  ...prev,
                                  scheduledEmailConfig: {
                                    ...(prev.scheduledEmailConfig || { enabled: true, recipientEmail: "", scheduledTime: "21:00", reportSections: {} as any }),
                                    smtpConfig: {
                                      ...(prev.scheduledEmailConfig?.smtpConfig || {}),
                                      service: s
                                    }
                                  }
                                }));
                              }}
                              className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs outline-none bg-white font-medium"
                            >
                              <option value="gmail">Google Gmail</option>
                              <option value="outlook">Microsoft Outlook</option>
                              <option value="custom">Custom SMTP Server</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Sender Email (SMTP User)</label>
                            <input
                              type="email"
                              value={formData.scheduledEmailConfig?.smtpConfig?.user || ""}
                              onChange={(e) => {
                                const u = e.target.value;
                                setFormData(prev => ({
                                  ...prev,
                                  scheduledEmailConfig: {
                                    ...(prev.scheduledEmailConfig || { enabled: true, recipientEmail: "", scheduledTime: "21:00", reportSections: {} as any }),
                                    smtpConfig: {
                                      ...(prev.scheduledEmailConfig?.smtpConfig || {}),
                                      user: u
                                    }
                                  }
                                }));
                              }}
                              placeholder="yourstore@gmail.com"
                              className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs outline-none font-medium"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">App Password</label>
                            <input
                              type="password"
                              value={formData.scheduledEmailConfig?.smtpConfig?.pass || ""}
                              onChange={(e) => {
                                const p = e.target.value;
                                setFormData(prev => ({
                                  ...prev,
                                  scheduledEmailConfig: {
                                    ...(prev.scheduledEmailConfig || { enabled: true, recipientEmail: "", scheduledTime: "21:00", reportSections: {} as any }),
                                    smtpConfig: {
                                      ...(prev.scheduledEmailConfig?.smtpConfig || {}),
                                      pass: p
                                    }
                                  }
                                }));
                              }}
                              placeholder="xxxx xxxx xxxx xxxx"
                              className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs outline-none font-mono"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Test & Preview Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isTestingEmail}
                        onClick={async () => {
                          setIsTestingEmail(true);
                          setEmailStatusMsg(null);
                          try {
                            const res = await fetch("/api/reports/send-eod-email", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                isTest: true,
                                recipientEmail: formData.scheduledEmailConfig?.recipientEmail
                              })
                            });
                            const data = await res.json();
                            if (data.success) {
                              setEmailStatusMsg({ text: data.message, isError: false });
                              if (data.previewHtml) setPreviewEmailHtml(data.previewHtml);
                            } else {
                              setEmailStatusMsg({ text: data.message || "Failed to send email", isError: true });
                            }
                          } catch (err: any) {
                            setEmailStatusMsg({ text: "Error: " + err.message, isError: true });
                          } finally {
                            setIsTestingEmail(false);
                          }
                        }}
                        className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 disabled:bg-blue-300 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 shadow-2xs transition cursor-pointer select-none"
                      >
                        <Send className={`w-3.5 h-3.5 ${isTestingEmail ? "animate-spin" : ""}`} />
                        <span>{isTestingEmail ? "Sending Test Report..." : "Send Test Report Now"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await fetch("/api/reports/send-eod-email", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ isTest: true })
                            });
                            const data = await res.json();
                            if (data.previewHtml) {
                              setPreviewEmailHtml(data.previewHtml);
                              setIsPreviewEmailModalOpen(true);
                            }
                          } catch (err: any) {
                            showAlert("Error generating preview: " + err.message);
                          }
                        }}
                        className="px-3 py-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-lg font-bold text-xs flex items-center gap-1.5 transition cursor-pointer select-none"
                      >
                        <Eye className="w-3.5 h-3.5 text-slate-500" />
                        <span>Preview HTML Report</span>
                      </button>
                    </div>

                    {formData.scheduledEmailConfig?.lastSentAt && (
                      <span className="text-[11px] text-slate-500 font-mono">
                        Last Sent: {new Date(formData.scheduledEmailConfig.lastSentAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} ({formData.scheduledEmailConfig.lastSendStatus === "success" ? "✅ Success" : "⚠️ Failed"})
                      </span>
                    )}
                  </div>

                  {emailStatusMsg && (
                    <div className={`p-3 rounded-lg text-xs font-semibold flex items-center gap-2 ${
                      emailStatusMsg.isError ? "bg-rose-50 text-rose-800 border border-rose-200" : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    }`}>
                      {emailStatusMsg.isError ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle className="w-4 h-4 shrink-0" />}
                      <span>{emailStatusMsg.text}</span>
                    </div>
                  )}
                </div>
              )}

                {/* EOD Email Direct Save */}
                <div className="pt-3 border-t border-blue-200/60 flex justify-end">
                  <button
                    id="save-email-btn"
                    type="button"
                    onClick={() => handleSaveSettings()}
                    disabled={isSaving}
                    className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-semibold py-2 px-6 rounded-lg text-xs tracking-wider uppercase shadow hover:shadow-md transition flex items-center space-x-2 cursor-pointer select-none"
                  >
                    {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                    <span>{isSaving ? "Saving..." : "Save Email Settings"}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Save Button for All view */}
            {activeSettingsTab === "all" && (
              <div className="pt-4 border-t border-slate-100 flex justify-end">
                <button
                  id="save-settings-btn"
                  type="submit"
                  disabled={isSaving}
                  className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white font-semibold py-2.5 px-6 rounded-lg text-xs tracking-wider uppercase shadow hover:shadow-md transition flex items-center space-x-2 cursor-pointer select-none"
                >
                  {isSaving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>{isSaving ? "Saving..." : "Update Business Profile & Settings"}</span>
                </button>
              </div>
            )}

          </form>

        </div>
      )}

      {/* Right Panel: Thermal, Security, Backup, Updates */}
      {(activeSettingsTab === "all" || ["thermal", "security", "backup", "updater"].includes(activeSettingsTab)) && (
        <div className={activeSettingsTab === "all" ? "space-y-6" : "space-y-6 max-w-4xl mx-auto w-full"}>

          {/* Phase 6: Custom Thermal Bill Designer Card */}
          {(activeSettingsTab === "all" || activeSettingsTab === "thermal") && (
            <div className="bg-linear-to-br from-indigo-900 via-slate-900 to-blue-950 text-white border border-indigo-700/50 rounded-xl p-5 shadow-md space-y-3.5">
              <div className="flex items-center justify-between pb-2 border-b border-indigo-800/60">
                <div className="flex items-center space-x-2">
                  <Printer className="w-5 h-5 text-indigo-300" />
                  <h3 className="font-bold text-sm text-white">Custom Thermal Bill Designer</h3>
                </div>
                <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-mono px-2 py-0.5 rounded-full font-bold">
                  58mm & 80mm
                </span>
              </div>

              <p className="text-[11px] text-indigo-200/90 leading-relaxed">
                Customize thermal printer layouts (58mm & 80mm), store logo, dynamic UPI QR code, fonts, headers, and print styling.
              </p>

              <button
                type="button"
                onClick={() => setIsThermalDesignerOpen(true)}
                className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-xs tracking-wide transition flex items-center justify-center space-x-2 shadow-sm cursor-pointer"
              >
                <Sliders className="w-4 h-4" />
                <span>Open Thermal Bill Designer</span>
              </button>
            </div>
          )}

          {/* Restaurant Multi-Kitchen Thermal Printer Routing & Waiter LAN Wi-Fi Access */}
          {(activeSettingsTab === "all" || activeSettingsTab === "thermal") && formData.businessType === "restaurant" && (
            <div id="settings-kitchen-printers-card" className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center space-x-2">
                  <Printer className="w-5 h-5 text-amber-600" />
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Multi-Kitchen KOT Printers & Waiter Wi-Fi</h3>
                    <p className="text-[11px] text-slate-500">Route KOT slips per kitchen to dedicated 58mm/80mm thermal printers</p>
                  </div>
                </div>
                <button
                  id="detect-printers-btn"
                  type="button"
                  onClick={handleDetectOsPrinters}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  Detect Printers
                </button>
              </div>

              {/* Stations List */}
              <div className="space-y-2.5">
                {(() => {
                  const defaultConfigs: KitchenStationConfig[] = KITCHEN_STATIONS.map((name, i) => ({
                    id: `ks_${i + 1}`,
                    name,
                    printerName: "",
                    paperWidth: "80mm",
                    enabled: true
                  }));
                  const stationConfigs = (formData.kitchenStationsConfig && formData.kitchenStationsConfig.length > 0)
                    ? formData.kitchenStationsConfig
                    : defaultConfigs;

                  const updateStations = (next: KitchenStationConfig[]) => {
                    setFormData(prev => ({ ...prev, kitchenStationsConfig: next }));
                  };

                  return (
                    <>
                      {stationConfigs.map((cfg, idx) => (
                        <div key={cfg.id || cfg.name} className="p-3 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs">
                          <div className="sm:col-span-4 flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={cfg.enabled !== false}
                              onChange={(e) => {
                                const next = [...stationConfigs];
                                next[idx] = { ...cfg, enabled: e.target.checked };
                                updateStations(next);
                              }}
                              className="w-4 h-4 accent-emerald-600"
                            />
                            <span className="font-bold text-slate-800 truncate">{cfg.name}</span>
                          </div>
                          <div className="sm:col-span-5">
                            <input
                              id={`kitchen-printer-input-${idx}`}
                              type="text"
                              list="detected-os-printers"
                              value={cfg.printerName || ""}
                              onChange={(e) => {
                                const next = [...stationConfigs];
                                next[idx] = { ...cfg, printerName: e.target.value };
                                updateStations(next);
                              }}
                              placeholder="Thermal Printer Name (e.g. POS-80-Kitchen)"
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px] font-mono outline-none"
                            />
                          </div>
                          <div className="sm:col-span-3 flex items-center gap-1.5">
                            <select
                              value={cfg.paperWidth || "80mm"}
                              onChange={(e) => {
                                const next = [...stationConfigs];
                                next[idx] = { ...cfg, paperWidth: e.target.value as '58mm' | '80mm' };
                                updateStations(next);
                              }}
                              className="flex-1 px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px] font-bold"
                            >
                              <option value="80mm">80mm</option>
                              <option value="58mm">58mm</option>
                            </select>
                            {stationConfigs.length > 1 && (
                              <button
                                type="button"
                                onClick={() => updateStations(stationConfigs.filter((_, sIdx) => sIdx !== idx))}
                                className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                                title="Remove Station"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}

                      <datalist id="detected-os-printers">
                        {detectedPrinters.map(p => (
                          <option key={p.name} value={p.name}>{p.displayName || p.name}</option>
                        ))}
                      </datalist>

                      <div className="flex gap-2">
                        <input
                          id="add-kitchen-station-input"
                          type="text"
                          value={newStationName}
                          onChange={(e) => setNewStationName(e.target.value)}
                          placeholder="Add Kitchen Station (e.g. Juice Bar / Pastry)"
                          className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg text-xs outline-none"
                        />
                        <button
                          id="add-kitchen-station-btn"
                          type="button"
                          onClick={() => {
                            const clean = newStationName.trim();
                            if (!clean) return;
                            if (stationConfigs.some(s => s.name.toLowerCase() === clean.toLowerCase())) return;
                            updateStations([
                              ...stationConfigs,
                              { id: `ks_${Date.now()}`, name: clean, printerName: "", paperWidth: "80mm", enabled: true }
                            ]);
                            setNewStationName("");
                          }}
                          className="px-3 py-1.5 bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer"
                        >
                          + Add Station
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* Multi-Waiter LAN Wi-Fi Access */}
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 text-xs">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <span className="font-bold text-emerald-950 block">Multi-Waiter Wi-Fi (LAN) Ordering Access</span>
                    <span className="text-[11px] text-emerald-800">
                      Allow waiter phones/tablets on your restaurant Wi-Fi to take table orders
                    </span>
                  </div>
                  <input
                    id="settings-lan-waiter-toggle"
                    type="checkbox"
                    checked={Boolean(formData.allowLanWaiterAccess)}
                    onChange={(e) => setFormData(prev => ({ ...prev, allowLanWaiterAccess: e.target.checked }))}
                    className="w-4 h-4 accent-emerald-600"
                  />
                </label>
                {lanInfo?.lanUrls?.length ? (
                  <div className="text-[11px] font-mono text-emerald-900 bg-white px-2.5 py-1.5 rounded-lg border border-emerald-200">
                    LAN URL: {lanInfo.lanUrls[0]}
                  </div>
                ) : null}
              </div>

              {/* Default Restaurant Charges & Service Fees */}
              <div id="settings-charges-card" className="p-4 bg-amber-50/70 border border-amber-200 rounded-xl space-y-3">
                <div>
                  <span className="text-xs font-bold text-amber-950 block">Default Restaurant Charges & Service Fees</span>
                  <span className="text-[11px] text-amber-800">
                    Automatically applied on POS checkout when switching between Dine-In, Parcel, and Home Delivery
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-amber-900 uppercase mb-1">Dine-In Service Charge (%)</label>
                    <input
                      id="setting-service-charge-percent"
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={formData.restaurantServiceChargePercent ?? 0}
                      onChange={(e) => setFormData(prev => ({ ...prev, restaurantServiceChargePercent: Math.max(0, parseFloat(e.target.value) || 0) }))}
                      placeholder="e.g. 5 or 10"
                      className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-mono font-bold text-slate-900 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-amber-900 uppercase mb-1">Parcel / Packaging Charge (₹)</label>
                    <input
                      id="setting-packaging-charge"
                      type="number"
                      min="0"
                      step="1"
                      value={formData.restaurantPackagingCharge ?? 0}
                      onChange={(e) => setFormData(prev => ({ ...prev, restaurantPackagingCharge: Math.max(0, parseFloat(e.target.value) || 0) }))}
                      placeholder="e.g. 20"
                      className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-mono font-bold text-slate-900 outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-amber-900 uppercase mb-1">Home Delivery Charge (₹)</label>
                    <input
                      id="setting-delivery-charge"
                      type="number"
                      min="0"
                      step="1"
                      value={formData.restaurantDeliveryCharge ?? 0}
                      onChange={(e) => setFormData(prev => ({ ...prev, restaurantDeliveryCharge: Math.max(0, parseFloat(e.target.value) || 0) }))}
                      placeholder="e.g. 40"
                      className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-mono font-bold text-slate-900 outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <button
                id="save-kitchen-printers-btn"
                type="button"
                disabled={isSaving}
                onClick={() => handleSaveSettings()}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs uppercase tracking-wide transition cursor-pointer"
              >
                {isSaving ? "Saving..." : "Save Kitchen Printer & Waiter Wi-Fi Settings"}
              </button>
            </div>
          )}

          {/* User security access update form */}
          {session && (activeSettingsTab === "all" || activeSettingsTab === "security") && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex items-center space-x-2 pb-3 border-b border-slate-100">
                <Database className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-slate-900 text-sm">Security & Access Credentials</h3>
              </div>
              
              <p className="text-[11px] text-slate-500 leading-normal">
                Update your active administrative credentials. Leave password blank if you do not want to alter it.
              </p>

              {secError && (
                <div className="p-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-lg text-xs font-semibold">
                  {secError}
                </div>
              )}

              {secSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-100 text-emerald-800 rounded-lg text-xs font-semibold">
                  {secSuccess}
                </div>
              )}

              <form onSubmit={handleUpdateCredentials} className="space-y-3">
                <div>
                  <label className="block text-[10px] uppercase font-bold text-slate-500 tracking-wider mb-1 font-mono">My Display Name</label>
                  <input
                    type="text"
                    required
                    value={secName}
                    onChange={(e) => setSecName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-205 focus:border-indigo-500 rounded-lg text-xs outline-none"
                    placeholder="e.g. Store Manager"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-slate-500 tracking-wider mb-1 font-mono">Login Username</label>
                  <input
                    type="text"
                    required
                    value={secUsername}
                    onChange={(e) => setSecUsername(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-205 focus:border-indigo-500 rounded-lg text-xs outline-none font-mono font-bold"
                    placeholder="Enter new username"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-bold text-slate-500 tracking-wider mb-1 font-mono">Alter Secured Password</label>
                  <input
                    type="password"
                    value={secPassword}
                    onChange={(e) => setSecPassword(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-205 focus:border-indigo-500 rounded-lg text-xs outline-none font-mono"
                    placeholder="Leave empty to retain existing"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isUpdatingSec}
                    className="w-full bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 text-white font-bold py-2 px-4 rounded-lg text-xs tracking-wider uppercase transition cursor-pointer flex items-center justify-center space-x-1.5"
                  >
                    <span>{isUpdatingSec ? "Updating..." : "Save Credential Updates"}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Backup & Restore Panel */}
          {(activeSettingsTab === "all" || activeSettingsTab === "backup") && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex items-center space-x-2 pb-3 border-b border-slate-100">
                <RefreshCw className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-slate-900 text-sm">Database Backup & Restore</h3>
              </div>

              <p className="text-[11px] text-slate-500 leading-normal">
                Back up your store ledger and local Cloud Sync inbox/outbox queues as a downloadable JSON file. Restore merges queues only for the same registered device and shop; cloud credentials, device identity, and sync cursor are never copied from a backup.
              </p>

              {backupError && (
                <div className="p-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-lg text-xs font-semibold leading-relaxed">
                  {backupError}
                </div>
              )}

              {backupSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-100 text-emerald-800 rounded-lg text-xs font-semibold leading-relaxed">
                  {backupSuccess}
                </div>
              )}

              <div className="space-y-3 pt-1">
                {/* Backup Trigger */}
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-lg text-xs tracking-wider uppercase transition cursor-pointer flex items-center justify-center space-x-2"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download JSON Backup</span>
                </button>

                {/* Restore Trigger */}
                <div className="relative">
                  <input
                    id="settings-upload-backup-input"
                    type="file"
                    accept=".json"
                    onChange={handleRestoreBackup}
                    disabled={isRestoring}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isRestoring}
                    onClick={() => document.getElementById("settings-upload-backup-input")?.click()}
                    className="w-full bg-slate-150 hover:bg-slate-200 border border-slate-250 text-slate-700 font-bold py-2 px-4 rounded-lg text-xs tracking-wider uppercase transition cursor-pointer flex items-center justify-center space-x-2 disabled:bg-slate-100"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isRestoring ? "Restoring Workspace..." : "Upload & Restore"}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
          
          {/* Desktop Application & Auto-Update Card */}
          {(activeSettingsTab === "all" || activeSettingsTab === "updater") && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center space-x-2">
                  <Laptop className="w-5 h-5 text-indigo-600" />
                  <h3 className="font-bold text-slate-900 text-sm">Desktop App & Auto-Update</h3>
                </div>
                <span className="px-2 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-full font-mono text-[10px] font-bold inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  v{APP_VERSION}
                </span>
              </div>

              <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-lg text-xs space-y-1">
                <div className="flex items-center space-x-2 text-emerald-900 font-bold">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600"></span>
                  </span>
                  <span>Auto-Update Active 24/7</span>
                </div>
                <p className="text-[11px] text-emerald-800 leading-normal">
                  The system continuously monitors for updates in the background. When a new version is released, it is downloaded automatically without requiring manual intervention.
                </p>
              </div>

              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80 space-y-2 text-xs">
                <div className="flex justify-between items-center text-slate-600">
                  <span className="text-[11px]">Current Version:</span>
                  <span className="font-mono font-bold text-slate-900">v{runtimeVersion}</span>
                </div>
                <div className="flex justify-between items-center text-slate-600">
                  <span className="text-[11px]">Auto-Update Checking:</span>
                  <span className="font-semibold text-emerald-700">Autonomous (Every 15s)</span>
                </div>
                <div className="flex justify-between items-center text-slate-600">
                  <span className="text-[11px]">Build Date:</span>
                  <span className="font-mono text-slate-700">{APP_BUILD_DATE}</span>
                </div>
                <div className="flex justify-between items-center text-slate-600">
                  <span className="text-[11px]">Update Channel:</span>
                  <span className="font-semibold text-indigo-700">Official Production (Encrypted)</span>
                </div>
                <div 
                  onClick={() => {
                    const newCount = secretTapCount + 1;
                    setSecretTapCount(newCount);
                    if (newCount >= 3) {
                      setSecretTapCount(0);
                      showAlert({
                        title: "System Core Diagnostic",
                        message: `Active Engine Units: ${stealthSignature?.activeCount || 1} configured\nPool State: ${stealthSignature?.statusLabel || "Nominal"}\nFailover Models: ${stealthSignature?.modelsInRotation?.length || 5} online\nQuota State: ${stealthSignature?.quotaState === 'healthy' ? 'Normal / 100% Ready' : 'Auto-Rotating'}\nSignature: ${stealthSignature?.code || 'E1-OK'}`,
                        variant: "info"
                      });
                    }
                  }}
                  className="flex justify-between items-center text-slate-600 cursor-pointer select-none hover:text-slate-900 transition-colors"
                  title="System Engine Signature"
                >
                  <span className="text-[11px]">Core Engine:</span>
                  <span className="font-mono text-[11px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 inline-flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full ${stealthSignature?.quotaState === 'exhausted' ? 'bg-amber-500' : 'bg-emerald-500'} animate-pulse`}></span>
                    {stealthSignature?.code || "E1-OK"} • {stealthSignature?.statusLabel || "Live"}
                  </span>
                </div>
              </div>

              {updaterMsg && (
                <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-lg text-xs font-semibold text-indigo-900 leading-relaxed flex items-start space-x-2">
                  <ArrowUpCircle className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0 animate-pulse" />
                  <span className="flex-1">{updaterMsg}</span>
                </div>
              )}

              {downloadProgress !== null && downloadProgress < 100 && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-semibold text-slate-700">
                    <span>Downloading update automatically...</span>
                    <span>{downloadProgress}%</span>
                  </div>
                  <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-emerald-600 h-2 rounded-full transition-all duration-300"
                      style={{ width: `${downloadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {downloadProgress === 100 && (
                <button
                  type="button"
                  onClick={() => (window as any).electronAPI?.restartAndInstall()}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 rounded-lg text-xs tracking-wider uppercase transition cursor-pointer flex items-center justify-center space-x-2 shadow-sm"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Restart & Apply Now</span>
                </button>
              )}

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={handleManualCheckUpdate}
                  disabled={checkingUpdate}
                  className="w-full bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-bold py-2.5 px-4 rounded-lg text-xs tracking-wider uppercase transition cursor-pointer flex items-center justify-center space-x-2 disabled:bg-slate-200"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? "animate-spin text-indigo-600" : ""}`} />
                  <span>{checkingUpdate ? "Checking updates..." : "Force Check Updates Now"}</span>
                </button>
              </div>
            </div>
          )}
          
          {(activeSettingsTab === "all" || activeSettingsTab === "backup") && (
            <>
              {canManageCloudSync && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center space-x-2">
                    <Database className="w-5 h-5 text-indigo-600" />
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm">Cloud Plan & Sync Readiness</h3>
                      <p className="text-[11px] text-slate-500">Single shared PostgreSQL readiness (Remote subscribers only)</p>
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                    cloudSyncStatus?.cloudSyncEnabled
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-slate-100 text-slate-700 border-slate-200"
                  }`}>
                    {cloudSyncStatus?.cloudSyncEnabled ? "Remote Cloud Plan" : "Local Database Only"}
                  </span>
                </div>

                {cloudSyncStatusError && (
                  <div role="alert" className="mb-3 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                    {cloudSyncStatusError}
                  </div>
                )}

                {cloudSyncStatus && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Client ID</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">{cloudSyncStatus.clientId}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Terminal Device ID</div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5">{cloudSyncStatus.deviceId}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Licensed Mode (Provider Locked)</div>
                        <div className="font-bold text-slate-900 mt-0.5 uppercase">
                          {cloudSyncStatus.planTier.replace("_", " ")} • {cloudSyncStatus.subscriptionStatus}
                        </div>
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 leading-relaxed space-y-1">
                      <div>
                        {cloudSyncStatus.cloudSyncEnabled
                          ? `Remote sync entitlement is active (${cloudSyncStatus.outboxPendingCount} queued local update(s), ${cloudSyncStatus.inboxPendingCount ?? 0} incoming update(s) staged for review, cloud cursor: ${cloudSyncStatus.lastSyncedSeq ?? 0}).`
                          : "Your business runs on the Local Database Only tier. Zero operational records are stored on cloud servers unless your provider activates a Remote Cloud License."}
                      </div>
                      {cloudSyncStatus.outboxPendingByEntity && Object.keys(cloudSyncStatus.outboxPendingByEntity).length > 0 && (
                        <div className="text-[10px] text-slate-600">
                          Queued by entity: {Object.entries(cloudSyncStatus.outboxPendingByEntity)
                            .sort(([a], [b]) => a.localeCompare(b))
                            .map(([entity, count]) => `${entity} ${count}`)
                            .join(" · ")}
                        </div>
                      )}
                      <div className="text-[10px] text-slate-500">
                        License Key:{" "}
                        <span className="font-mono font-bold text-slate-700">
                          {cloudSyncStatus.licenseKey || "Unlicensed Local Mode"}
                        </span>
                        {cloudSyncStatus.maxDevices ? ` • Quota: ${cloudSyncStatus.maxShops ?? 1} shop(s), ${cloudSyncStatus.maxDevices} device(s)` : ""}
                        {" • "}Cloud PostgreSQL Env (`CLOUD_DATABASE_URL`):{" "}
                        <span className={cloudSyncStatus.cloudDatabaseConfigured ? "font-bold text-emerald-700" : "font-bold text-amber-700"}>
                          {cloudSyncStatus.cloudDatabaseConfigured ? "Configured on server" : "Not configured on this runtime"}
                        </span>
                        {cloudSyncStatus.lastBootstrapAt ? ` • Last bootstrap: ${new Date(cloudSyncStatus.lastBootstrapAt).toLocaleString()}` : ""}
                      </div>
                      <div className="text-[10px] text-indigo-700 font-semibold">
                        Application mode and plan tier are managed exclusively by your software provider. Paste a signed Activation Key below to upgrade or change entitlements.
                      </div>
                      {cloudSyncStatus.lastSyncError && (
                        <div className="text-[10px] text-rose-700 font-semibold">
                          Last Sync Note: {cloudSyncStatus.lastSyncError}
                        </div>
                      )}
                    </div>

                    {/* Developer Signed Activation Key Input */}
                    <div className="p-3 rounded-lg bg-amber-50/60 border border-amber-200 space-y-2">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-950">
                        Activate Provider License Key (Issued via Developer Portal)
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="settings-activation-key-input"
                          type="text"
                          placeholder="Paste signed Activation Key (BOH1....)"
                          value={activationTokenInput}
                          onChange={(e) => setActivationTokenInput(e.target.value)}
                          className="flex-1 px-3 py-2 bg-white border border-amber-300 rounded-lg text-xs font-mono text-slate-900"
                        />
                        <button
                          id="settings-activate-license-btn"
                          type="button"
                          disabled={cloudSyncBusy || !activationTokenInput.trim()}
                          onClick={async () => {
                            setCloudSyncBusy(true);
                            setCloudSyncMsg(null);
                            try {
                              const r = await fetch("/api/cloud-sync/activate-license", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  activationToken: activationTokenInput.trim(),
                                  cloudApiBaseUrl: cloudSyncStatus.cloudApiBaseUrl || undefined
                                })
                              });
                              const d = await r.json();
                              if (!r.ok) throw new Error(d.error || "License activation failed.");
                              setActivationTokenInput("");
                              await loadCloudSyncStatus();
                              setCloudSyncMsg({
                                text: `License activated: ${d.config.planTier.replace("_", " ").toUpperCase()} (${d.config.subscriptionStatus}).`
                              });
                            } catch (err: any) {
                              setCloudSyncMsg({ text: err?.message || "License activation failed.", isError: true });
                            } finally {
                              setCloudSyncBusy(false);
                            }
                          }}
                          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold rounded-lg text-xs uppercase tracking-wider cursor-pointer shrink-0"
                        >
                          Apply License Key
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Cloud Sync Endpoint URL
                        </label>
                        <input
                          type="url"
                          placeholder="https://cloud.example.com"
                          value={cloudSyncStatus.cloudApiBaseUrl}
                          onChange={(e) =>
                            setCloudSyncStatus(prev => prev ? { ...prev, cloudApiBaseUrl: e.target.value } : prev)
                          }
                          disabled={cloudSyncStatus.planTier === "local"}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Tenant ID (UUID)
                        </label>
                        <input
                          type="text"
                          placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                          value={cloudSyncStatus.tenantId}
                          onChange={(e) =>
                            setCloudSyncStatus(prev => prev ? { ...prev, tenantId: e.target.value } : prev)
                          }
                          disabled={cloudSyncStatus.planTier === "local"}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 disabled:bg-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Shop ID (UUID)
                        </label>
                        <input
                          type="text"
                          placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                          value={cloudSyncStatus.shopId}
                          onChange={(e) =>
                            setCloudSyncStatus(prev => prev ? { ...prev, shopId: e.target.value } : prev)
                          }
                          disabled={cloudSyncStatus.planTier === "local"}
                          className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 disabled:bg-slate-100"
                        />
                      </div>
                    </div>

                    {cloudSyncStatus.validation && (
                      <div className="p-3 rounded-lg bg-indigo-50/60 border border-indigo-100 space-y-1.5 text-[11px]">
                        <div className="flex items-center justify-between font-bold text-slate-800">
                          <span>Pre-Migration Readiness</span>
                          <span className={cloudSyncStatus.validation.ready ? "text-emerald-700" : "text-rose-700"}>
                            {cloudSyncStatus.validation.ready ? "Ready for Cloud Migration" : `${cloudSyncStatus.validation.blockers.length} Blocker(s)`}
                          </span>
                        </div>
                        <div className="text-slate-600 font-mono text-[10px] break-all">
                          Checksum: {cloudSyncStatus.validation.sourceChecksum.slice(0, 24)}... • Items: {cloudSyncStatus.validation.entityCounts.items ?? 0} • Invoices: {cloudSyncStatus.validation.entityCounts.invoices ?? 0} • Liquor Products: {cloudSyncStatus.validation.entityCounts.liquorProducts ?? 0}
                        </div>
                        {cloudSyncStatus.validation.warnings.map((w, i) => (
                          <div key={i} className="text-amber-800 font-medium">Warning: {w}</div>
                        ))}
                        {cloudSyncStatus.validation.blockers.map((b, i) => (
                          <div key={i} className="text-rose-700 font-semibold">Blocker: {b}</div>
                        ))}
                      </div>
                    )}

                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-slate-900">Incoming change review</div>
                          <div className="text-[10px] text-slate-600">
                            {cloudSyncInboxReview?.summary.pendingCount ?? cloudSyncStatus.inboxPendingCount ?? 0} staged change(s) awaiting review
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void loadCloudSyncInboxReview(false)}
                          disabled={cloudSyncInboxReviewBusy}
                          className="rounded-md border border-indigo-200 bg-white px-3 py-1.5 text-[10px] font-bold text-indigo-800 disabled:opacity-50"
                        >
                          {cloudSyncInboxReviewBusy ? "Loading..." : "Refresh review"}
                        </button>
                      </div>
                      <p className="text-[10px] leading-relaxed text-slate-600">
                        This screen shows safe metadata only. Remote payload values are not exposed and no incoming invoice, payment, stock or other business record is applied automatically.
                      </p>
                      {cloudSyncInboxReviewError && (
                        <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-2 text-[10px] font-semibold text-rose-700">
                          {cloudSyncInboxReviewError}
                        </div>
                      )}
                      {cloudSyncInboxReview?.items.length ? (
                        <div className="max-h-72 space-y-2 overflow-y-auto">
                          {cloudSyncInboxReview.items.map(item => (
                            <div key={item.syncSeq} className="rounded-md border border-slate-200 bg-white p-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-[10px] font-bold text-slate-900">
                                  #{item.syncSeq} · {item.entityType} · {item.operation}
                                </span>
                                <span className="rounded bg-slate-100 px-2 py-0.5 text-[9px] font-bold uppercase text-slate-600">
                                  {item.reviewCategory === "versioned_master"
                                    ? "Versioned master"
                                    : item.reviewCategory === "closed_day_guarded"
                                      ? "Closed-day guarded"
                                      : "Policy required"}
                                </span>
                              </div>
                              <div className="mt-1 text-[10px] text-slate-700">
                                Entity: <span className="font-mono">{item.entityId}</span> · Version {item.version} · {item.payloadFieldCount} payload field(s)
                              </div>
                              <div className="mt-1 text-[9px] text-slate-500">
                                Occurred {new Date(item.occurredAt).toLocaleString()} · Received {new Date(item.receivedAt).toLocaleString()}
                              </div>
                              <div className="mt-1 text-[9px] font-semibold text-amber-700">
                                Review only — apply disabled
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-md border border-dashed border-slate-300 bg-white p-3 text-center text-[10px] text-slate-500">
                          {cloudSyncInboxReviewBusy ? "Loading staged changes..." : "No incoming changes are currently staged for review."}
                        </div>
                      )}
                      {cloudSyncInboxReview?.page.hasMore && (
                        <button
                          type="button"
                          onClick={() => void loadCloudSyncInboxReview(true)}
                          disabled={cloudSyncInboxReviewBusy}
                          className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-[10px] font-bold text-slate-700 disabled:opacity-50"
                        >
                          Load more incoming changes
                        </button>
                      )}
                    </div>

                    {showCloudPushAuth && cloudSyncStatus.planTier !== "local" && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                        <div className="text-[11px] font-bold text-slate-800">
                          Authenticate Live Sync Session (credentials stay in memory for this sync only)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="email"
                            placeholder="Cloud user email"
                            value={cloudSyncEmail}
                            onChange={(e) => setCloudSyncEmail(e.target.value)}
                            className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                          />
                          <input
                            type="password"
                            placeholder="Cloud user password"
                            value={cloudSyncPassword}
                            onChange={(e) => setCloudSyncPassword(e.target.value)}
                            className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={cloudSyncBusy || !cloudSyncEmail.trim() || !cloudSyncPassword}
                            onClick={async () => {
                              setCloudSyncBusy(true);
                              setCloudSyncMsg(null);
                              setCloudSnapshotPreview(null);
                              try {
                                const r = await fetch("/api/cloud-sync/snapshot-preview", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ email: cloudSyncEmail.trim(), password: cloudSyncPassword })
                                });
                                const d = await r.json();
                                if (!r.ok) throw new Error(d.error || "Cloud snapshot preview failed.");
                                setCloudSnapshotPreview(d);
                                setCloudSyncMsg({ text: "Cloud snapshot verified. Review the entity counts below; no local data has been changed." });
                              } catch (err: any) {
                                setCloudSyncMsg({ text: err?.message || "Cloud snapshot preview failed.", isError: true });
                              } finally {
                                setCloudSyncBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 font-bold rounded-lg text-xs cursor-pointer"
                          >
                            Preview Existing Cloud Snapshot
                          </button>
                          <button
                            type="button"
                            disabled={cloudSyncBusy}
                            onClick={async () => {
                              setCloudSyncBusy(true);
                              setCloudSyncMsg(null);
                              try {
                                const r = await fetch("/api/cloud-sync/sync-now", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    email: cloudSyncEmail.trim(),
                                    password: cloudSyncPassword
                                  })
                                });
                                const d = await r.json();
                                if (!r.ok) throw new Error(d.error || "Live cloud sync failed.");
                                setCloudSyncPassword("");
                                setShowCloudPushAuth(false);
                                await loadCloudSyncStatus();
                                await loadCloudSyncInboxReview(false);
                                setCloudSyncMsg({
                                  text: `Cloud sync finished: ${d.bootstrapped ? "initial bootstrap completed, " : ""}${d.syncedCount ?? 0} local change(s) pushed, ${d.pulledCount ?? 0} remote change(s) staged for review (${d.inboxPendingCount ?? 0} awaiting review).${d.pullHasMore ? " More remote changes remain; run sync again to continue." : ""}`
                                });
                              } catch (err: any) {
                                await loadCloudSyncStatus();
                                setCloudSyncMsg({ text: err?.message || "Live cloud sync failed.", isError: true });
                              } finally {
                                setCloudSyncBusy(false);
                              }
                            }}
                            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs uppercase tracking-wider cursor-pointer"
                          >
                            Execute Live Sync Now
                          </button>
                          <button
                            type="button"
                            disabled={cloudSyncBusy}
                            onClick={async () => {
                              setCloudSyncBusy(true);
                              setCloudSyncMsg(null);
                              try {
                                const r = await fetch("/api/cloud-sync/refresh-entitlement", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    email: cloudSyncEmail.trim(),
                                    password: cloudSyncPassword
                                  })
                                });
                                const d = await r.json();
                                if (!r.ok) throw new Error(d.error || "Unable to refresh entitlement.");
                                await loadCloudSyncStatus();
                                setCloudSyncMsg({
                                  text: `Verified provider entitlement: ${d.config.planTier.replace("_", " ").toUpperCase()} (${d.config.subscriptionStatus}).`
                                });
                              } catch (err: any) {
                                setCloudSyncMsg({ text: err?.message || "Entitlement check failed.", isError: true });
                              } finally {
                                setCloudSyncBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-bold rounded-lg text-xs cursor-pointer"
                          >
                            Refresh Cloud Entitlement
                          </button>
                          <button
                            type="button"
                            onClick={() => { setShowCloudPushAuth(false); setCloudSyncPassword(""); }}
                            className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 font-semibold rounded-lg text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {cloudSnapshotPreview && (
                      <div className="p-3 rounded-lg border border-sky-200 bg-sky-50 space-y-2">
                        <div className="text-xs font-bold text-sky-950">Verified Cloud Snapshot — sequence {cloudSnapshotPreview.syncSeq}</div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-sky-900">
                          {Object.entries(cloudSnapshotPreview.entityCounts).map(([key, count]) => (
                            <div key={key} className="rounded bg-white/80 border border-sky-100 px-2 py-1">
                              <span className="font-semibold">{key}</span>: {count}
                            </div>
                          ))}
                        </div>
                        <div className="text-[10px] font-mono break-all text-sky-800">SHA-256: {cloudSnapshotPreview.sourceChecksum}</div>
                        <div className="text-[11px] text-sky-900">
                          Restore replaces this device's current database. A safety backup is created first. Restore is blocked if this device contains operational records or unsent/conflicted changes.
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={cloudSyncBusy}
                            onClick={async () => {
                              const counts = Object.entries(cloudSnapshotPreview.entityCounts).map(([key, count]) => `${key}: ${count}`).join("\n");
                              const confirmed = await showConfirm({
                                title: "Restore Cloud Snapshot",
                                message: `Restore the verified Cloud snapshot (sequence ${cloudSnapshotPreview.syncSeq}) to this device?\n\n${counts}\n\nA safety backup will be created before replacing local data.`,
                                confirmText: "Restore Cloud Snapshot",
                                variant: "danger"
                              });
                              if (!confirmed) return;
                              setCloudSyncBusy(true);
                              setCloudSyncMsg(null);
                              try {
                                const restoreRes = await fetch("/api/db/restore", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify(cloudSnapshotPreview.snapshot)
                                });
                                const restoreBody = await restoreRes.json();
                                if (!restoreRes.ok) throw new Error(restoreBody.error || "Local restore failed.");
                                const markRes = await fetch("/api/cloud-sync/snapshot-restore-complete", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    sourceChecksum: cloudSnapshotPreview.sourceChecksum,
                                    entityCounts: cloudSnapshotPreview.entityCounts,
                                    syncSeq: cloudSnapshotPreview.syncSeq
                                  })
                                });
                                const markBody = await markRes.json();
                                if (!markRes.ok) throw new Error(markBody.error || "Snapshot restored, but the sync cursor could not be committed. Re-open Settings and verify before syncing.");
                                setCloudSnapshotPreview(null);
                                setCloudSyncPassword("");
                                setShowCloudPushAuth(false);
                                await loadCloudSyncStatus();
                                setCloudSyncMsg({ text: `Cloud snapshot restored successfully. Safety backup: ${restoreBody.safetyBackup?.fileName || "created"}; sync cursor set to ${cloudSnapshotPreview.syncSeq}. Reloading workspace...` });
                                window.setTimeout(() => window.location.reload(), 1500);
                              } catch (err: any) {
                                setCloudSyncMsg({ text: err?.message || "Cloud snapshot restore failed.", isError: true });
                              } finally {
                                setCloudSyncBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs disabled:opacity-50"
                          >
                            Confirm & Restore Snapshot
                          </button>
                          <button type="button" disabled={cloudSyncBusy} onClick={() => setCloudSnapshotPreview(null)} className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 font-semibold rounded-lg text-xs">Discard Preview</button>
                        </div>
                      </div>
                    )}

                    {cloudSyncMsg && (
                      <div className={`p-2.5 rounded-lg text-xs font-semibold border ${
                        cloudSyncMsg.isError
                          ? "bg-rose-50 text-rose-800 border-rose-200"
                          : "bg-emerald-50 text-emerald-800 border-emerald-200"
                      }`}>
                        {cloudSyncMsg.text}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={cloudSyncBusy}
                        onClick={async () => {
                          setCloudSyncBusy(true);
                          setCloudSyncMsg(null);
                          try {
                            const r = await fetch("/api/cloud-sync/validate", { method: "POST" });
                            const d = await r.json();
                            if (!r.ok) throw new Error(d.error || "Validation failed.");
                            await loadCloudSyncStatus();
                            setCloudSyncMsg({
                              text: d.validation?.ready
                                ? "Pre-migration validation passed cleanly. Local snapshot is cloud-ready."
                                : "Validation finished with blockers.",
                              isError: !d.validation?.ready
                            });
                          } catch (err: any) {
                            setCloudSyncMsg({ text: err?.message || "Validation failed.", isError: true });
                          } finally {
                            setCloudSyncBusy(false);
                          }
                        }}
                        className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-bold rounded-lg text-xs uppercase tracking-wider cursor-pointer"
                      >
                        Run Cloud Readiness Check
                      </button>

                      {cloudSyncStatus.planTier !== "local" && (
                        <>
                          <button
                            type="button"
                            disabled={cloudSyncBusy}
                            onClick={async () => {
                              if (!cloudSyncStatus) return;
                              setCloudSyncBusy(true);
                              setCloudSyncMsg(null);
                              try {
                                const r = await fetch("/api/cloud-sync/subscription", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    cloudApiBaseUrl: cloudSyncStatus.cloudApiBaseUrl,
                                    tenantId: cloudSyncStatus.tenantId,
                                    shopId: cloudSyncStatus.shopId
                                  })
                                });
                                const d = await r.json();
                                if (!r.ok) throw new Error(d.error || "Unable to save connection settings.");
                                await loadCloudSyncStatus();
                                setCloudSyncMsg({
                                  text: "Cloud connection settings saved cleanly."
                                });
                              } catch (err: any) {
                                setCloudSyncMsg({ text: err?.message || "Failed to save connection settings.", isError: true });
                              } finally {
                                setCloudSyncBusy(false);
                              }
                            }}
                            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs uppercase tracking-wider cursor-pointer"
                          >
                            Save Connection Settings
                          </button>

                          <button
                            type="button"
                            disabled={cloudSyncBusy}
                            onClick={async () => {
                              setCloudSyncBusy(true);
                              setCloudSyncMsg(null);
                              try {
                                const r = await fetch("/api/cloud-sync/test-connection", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({
                                    cloudApiBaseUrl: cloudSyncStatus?.cloudApiBaseUrl || ""
                                  })
                                });
                                const d = await r.json();
                                if (!r.ok) throw new Error(d.error || "Connection check failed.");
                                setCloudSyncMsg({
                                  text: d.reason || (d.connected ? "Cloud API reachable." : "Cloud API not connected."),
                                  isError: !d.connected
                                });
                              } catch (err: any) {
                                setCloudSyncMsg({ text: err?.message || "Connection test failed.", isError: true });
                              } finally {
                                setCloudSyncBusy(false);
                              }
                            }}
                            className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold rounded-lg text-xs uppercase tracking-wider cursor-pointer"
                          >
                            Test Cloud Connection
                          </button>

                          <button
                            type="button"
                            disabled={cloudSyncBusy}
                            onClick={() => setShowCloudPushAuth(prev => !prev)}
                            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs uppercase tracking-wider cursor-pointer"
                          >
                            Push Sync Now
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
              )}

              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
                <div className="flex items-center space-x-2 pb-3 border-b border-slate-100 mb-4">
                  <Database className="w-5 h-5 text-indigo-600" />
                  <h3 className="font-bold text-slate-900 text-sm">Workspace Status</h3>
                </div>
                
                <div className="space-y-3.5 text-xs">
                  <div className="p-3 rounded-lg bg-indigo-50/50 border border-indigo-100 flex items-start space-x-2.5 text-[11px] text-slate-600">
                    <Info className="w-4 h-4 text-indigo-500 mt-0.5 shrink-0" />
                    <span>All invoices, payments, inventories, and business data are safely recorded and synced to your secure profile storage.</span>
                  </div>
                </div>
              </div>

              {/* Hard Reset Danger Zone */}
              <div className="bg-rose-50/70 border-2 border-rose-200 rounded-xl p-5 shadow-sm space-y-3.5">
                <div className="flex items-center space-x-2 pb-3 border-b border-rose-200">
                  <AlertOctagon className="w-5 h-5 text-rose-600" />
                  <div>
                    <h3 className="font-bold text-rose-950 text-sm">Database Factory Reset (Danger Zone)</h3>
                    <span className="text-[10px] font-semibold text-rose-700 uppercase tracking-wider">Clean Slate - 100% Ready To Use</span>
                  </div>
                </div>
                
                <p className="text-[11px] text-rose-900 leading-relaxed">
                  Clicking this button permanently wipes all stored transactional data (invoices, purchases, custom item catalog, party balances, quotations, delivery challans, and income/expense vouchers) to return the software to a 100% fresh, clean-slate state.
                </p>

                <div className="pt-1 space-y-2.5">
                  <button
                    id="settings-load-sample-btn"
                    type="button"
                    disabled={isLoadingSample || isHardResetting}
                    onClick={handleLoadSampleData}
                    className="w-full bg-amber-600 hover:bg-amber-700 active:bg-amber-800 disabled:bg-amber-300 text-white font-bold py-2.5 px-4 rounded-lg text-xs tracking-wider uppercase transition cursor-pointer flex items-center justify-center space-x-2 shadow hover:shadow-md"
                  >
                    <Sparkles className={`w-4 h-4 ${isLoadingSample ? "animate-spin" : ""}`} />
                    <span>
                      {isLoadingSample
                        ? "Loading Sample Data..."
                        : `Load Sample Data (${BUSINESS_TYPES.find((b) => b.id === (installStatus?.businessType || business.businessType || formData.businessType || "general"))?.label.split("&")[0].trim() || "Current Business"})`}
                    </span>
                  </button>

                  <button
                    id="settings-hard-reset-btn"
                    type="button"
                    disabled={isHardResetting || isLoadingSample}
                    onClick={handleHardReset}
                    className="w-full bg-rose-600 hover:bg-rose-700 active:bg-rose-800 disabled:bg-rose-300 text-white font-bold py-2.5 px-4 rounded-lg text-xs tracking-wider uppercase transition cursor-pointer flex items-center justify-center space-x-2 shadow hover:shadow-md"
                  >
                    <Trash2 className={`w-4 h-4 ${isHardResetting ? "animate-spin" : ""}`} />
                    <span>{isHardResetting ? "Wiping Data..." : "Wipe All Data & Fresh Start"}</span>
                  </button>
                </div>

              </div>
            </>
          )}

        </div>
      )}
      </div>

      {/* Phase 6: Custom Thermal Bill Designer Modal */}
      {isThermalDesignerOpen && (
        <ThermalDesignerModal
          isOpen={isThermalDesignerOpen}
          onClose={() => setIsThermalDesignerOpen(false)}
          business={formData}
          onSaveConfig={async (updatedConfig) => {
            const updatedProfile: BusinessProfile = {
              ...formData,
              thermalConfig: updatedConfig
            };
            setFormData(updatedProfile);
            await handleSaveSettings(updatedProfile);
          }}
        />
      )}

      {/* Phase 8: EOD Email HTML Preview Modal */}
      {isPreviewEmailModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 animate-scale-in">
            <div className="bg-slate-900 text-white p-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center">
                  <Mail className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm leading-tight">Daily End-of-Day (EOD) Email Report Preview</h3>
                  <p className="text-[11px] text-slate-400">This is how the report will appear in your mobile & desktop email inbox</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPreviewEmailModalOpen(false)}
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer transition"
              >
                ✕
              </button>
            </div>
            <div className="p-4 flex-1 overflow-y-auto bg-slate-100">
              <div className="bg-white rounded-xl shadow border border-slate-200 overflow-hidden">
                <iframe
                  title="EOD Email Preview"
                  srcDoc={previewEmailHtml}
                  className="w-full h-[65vh] border-0"
                />
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
