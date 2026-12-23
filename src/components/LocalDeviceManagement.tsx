import React, { useCallback, useEffect, useState } from "react";
import { Copy, RefreshCw, Smartphone, ShieldCheck, Trash2, Wifi } from "lucide-react";
import { useDialog } from "../context/DialogContext.js";

interface LocalDevice {
  deviceId: string;
  username: string;
  label: string;
  createdAt: number;
  lastSeenAt: number;
  revokedAt: number | null;
}

interface PairingCode {
  code: string;
  expiresAt: number;
}

interface LocalDeviceManagementProps {
  activeSession: { username: string; role: string; token: string; permissions?: any } | null;
}

function formatTimestamp(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "Not available";
  return new Date(value).toLocaleString();
}

export default function LocalDeviceManagement({ activeSession }: LocalDeviceManagementProps) {
  const [devices, setDevices] = useState<LocalDevice[]>([]);
  const [label, setLabel] = useState("");
  const [pairing, setPairing] = useState<PairingCode | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { showConfirm } = useDialog();

  const role = activeSession?.role?.toLowerCase();
  const canManage = role === "owner" || role === "admin" ||
    (role === "manager" &&
      activeSession?.permissions?.access_control?.view === true &&
      activeSession?.permissions?.access_control?.update === true);

  const headers = useCallback(() => ({
    ...(activeSession?.token ? { Authorization: `Bearer ${activeSession.token}` } : {})
  }), [activeSession?.token]);

  const loadDevices = useCallback(async () => {
    if (!canManage || !activeSession?.token) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/local-devices", { headers: headers(), cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not load paired devices.");
      if (!Array.isArray(result)) throw new Error("The device registry returned an invalid response.");
      setDevices(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load paired devices.");
    } finally {
      setLoading(false);
    }
  }, [activeSession?.token, canManage, headers]);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  const createPairingCode = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanLabel = label.trim();
    if (cleanLabel.length < 2 || cleanLabel.length > 80) {
      setError("Device name must contain 2 to 80 characters.");
      return;
    }
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/local-devices/pairing", {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ label: cleanLabel }),
        cache: "no-store"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not create a pairing code.");
      if (typeof result.code !== "string" || typeof result.expiresAt !== "number") {
        throw new Error("The server returned an invalid pairing code.");
      }
      setPairing({ code: result.code, expiresAt: result.expiresAt });
      setLabel("");
      setNotice("Pairing code created. Share it only with the device you intend to authorize.");
      await loadDevices();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create a pairing code.");
    } finally {
      setCreating(false);
    }
  };

  const copyPairingCode = async () => {
    if (!pairing) return;
    try {
      await navigator.clipboard.writeText(pairing.code);
      setNotice("Pairing code copied. It can be used once before it expires.");
    } catch {
      setError("Clipboard access is unavailable. Select and copy the pairing code manually.");
    }
  };

  const revokeDevice = async (device: LocalDevice) => {
    const confirmed = await showConfirm({
      title: "Revoke paired device",
      message: `Revoke access for "${device.label}" (${device.username})? Its device-bound sessions will stop working.`,
      confirmText: "Revoke device",
      variant: "danger"
    });
    if (!confirmed) return;
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/local-devices/${encodeURIComponent(device.deviceId)}`, {
        method: "DELETE",
        headers: headers(),
        cache: "no-store"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not revoke this device.");
      setPairing(null);
      setNotice(result.message || "Device access revoked.");
      await loadDevices();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not revoke this device.");
    }
  };

  if (!canManage) return null;

  return (
    <section id="local-device-management" className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Smartphone className="w-5 h-5 text-indigo-600" />
          <div>
            <h3 className="font-bold text-sm text-slate-900">Paired Local Devices</h3>
            <p className="text-[10px] text-slate-500">Issue one-time pairing codes and revoke device-bound sessions.</p>
          </div>
        </div>
        <button type="button" onClick={() => void loadDevices()} disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 disabled:opacity-50">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <div className="p-4 space-y-4">
        <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-3">
          <div className="flex items-center gap-2 mb-2">
            <Wifi className="w-4 h-4 text-indigo-700" />
            <h4 className="text-xs font-bold text-indigo-950">Authorize another device</h4>
          </div>
          <form onSubmit={createPairingCode} className="flex flex-col sm:flex-row gap-2">
            <input value={label} onChange={(event) => setLabel(event.target.value)}
              minLength={2} maxLength={80} required placeholder="Device name (e.g. Counter Tablet)"
              aria-label="Device name" className="min-w-0 flex-1 px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white" />
            <button type="submit" disabled={creating || !activeSession?.token}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold disabled:opacity-50">
              {creating ? "Creating…" : "Generate pairing code"}
            </button>
          </form>
          {pairing && (
            <div className="mt-3 rounded-lg border border-indigo-200 bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-500">One-time code</span>
                <button type="button" onClick={() => void copyPairingCode()} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700">
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
              </div>
              <p className="my-1 font-mono text-xl font-black tracking-widest text-slate-900 select-all">{pairing.code}</p>
              <p className="text-[10px] text-slate-500">Expires: {formatTimestamp(pairing.expiresAt)} · Single use</p>
            </div>
          )}
        </div>

        {error && <p role="alert" className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-800">{notice}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-3">Device</th><th className="py-2 pr-3">User</th>
              <th className="py-2 pr-3">Paired</th><th className="py-2 pr-3">Status</th><th className="py-2 text-right">Action</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {devices.map((device) => {
                const active = device.revokedAt === null;
                return <tr key={device.deviceId}>
                  <td className="py-3 pr-3">
                    <span className="font-semibold text-slate-800">{device.label}</span>
                    <span className="block font-mono text-[9px] text-slate-400">{device.deviceId.slice(0, 20)}…</span>
                  </td>
                  <td className="py-3 pr-3 text-slate-600">{device.username}</td>
                  <td className="py-3 pr-3 text-slate-500">{formatTimestamp(device.createdAt)}</td>
                  <td className="py-3 pr-3">
                    <span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-bold ${active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                      {active ? "Active" : `Revoked · ${formatTimestamp(device.revokedAt || 0)}`}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    {active ? <button type="button" onClick={() => void revokeDevice(device)}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1.5 text-[10px] font-bold text-rose-700 hover:bg-rose-50">
                      <Trash2 className="w-3 h-3" /> Revoke
                    </button> : <span className="text-[10px] text-slate-400">Disabled</span>}
                  </td>
                </tr>;
              })}
              {!loading && devices.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-400">No paired devices yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-start gap-2 text-[10px] text-amber-800 bg-amber-50 border border-amber-100 rounded-lg p-3">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <p>Device pairing is available on this local installation. LAN network access remains disabled until multi-device authorization and network tests are complete.</p>
        </div>
      </div>
    </section>
  );
}
