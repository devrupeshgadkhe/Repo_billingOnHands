import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, KeyRound, Plus, RefreshCw, Save, ShieldCheck, Users } from "lucide-react";
import { getJson, patchJson, postJson } from "./cloudApi";

type StaffRole = "manager" | "cashier" | "stock_operator" | "accountant" | "viewer";
type StaffStatus = "active" | "suspended" | "removed";
interface StaffMember {
  user_id: string;
  username: string;
  display_name: string;
  role: StaffRole;
  status: StaffStatus;
  created_at: string;
}

interface AssignableStaffMember {
  user_id: string;
  username: string;
  display_name: string;
  assigned_shop_count: number;
}

const roles: Array<{ value: StaffRole; label: string }> = [
  { value: "manager", label: "Manager" },
  { value: "cashier", label: "Cashier" },
  { value: "stock_operator", label: "Stock Operator" },
  { value: "accountant", label: "Accountant" },
  { value: "viewer", label: "Viewer" }
];

export default function CloudStaff({ tenantId, shopId, canManage }: {
  tenantId: string;
  shopId: string;
  canManage: boolean;
}) {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [assignableStaff, setAssignableStaff] = useState<AssignableStaffMember[]>([]);
  const [assignment, setAssignment] = useState({ userId: "", role: "cashier" as StaffRole });
  const [form, setForm] = useState({ username: "", displayName: "", password: "", role: "cashier" as StaffRole });
  const [resetPasswords, setResetPasswords] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const base = "/api/v2/tenants/" + encodeURIComponent(tenantId) + "/shops/" + encodeURIComponent(shopId) + "/staff";
  const load = async () => {
    try {
      const result = await getJson<{ staff: StaffMember[] }>(base);
      setStaff(result.staff);
      if (canManage) {
        const assignable = await getJson<{ staff: AssignableStaffMember[] }>(base + "/assignable");
        setAssignableStaff(assignable.staff);
        setAssignment(current => ({
          ...current,
          userId: assignable.staff.some(member => member.user_id === current.userId)
            ? current.userId
            : assignable.staff[0]?.user_id || ""
        }));
      } else {
        setAssignableStaff([]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load staff.");
    }
  };

  useEffect(() => { void load(); }, [tenantId, shopId]);

  const createStaff = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      await postJson<{ staff: StaffMember }>(base, form);
      setForm({ username: "", displayName: "", password: "", role: "cashier" });
      setMessage("Employee account created. They can now sign in using their username and password.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to create employee.");
    } finally { setBusy(false); }
  };

  const assignExistingStaff = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!assignment.userId) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await postJson<{ staff: StaffMember }>(
        base + "/" + encodeURIComponent(assignment.userId) + "/assign",
        { role: assignment.role }
      );
      setMessage("Existing employee assigned to this shop. Their username and password remain unchanged.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to assign employee to this shop.");
    } finally { setBusy(false); }
  };

  const updateStaff = async (member: StaffMember) => {
    setBusy(true); setError(""); setMessage("");
    try {
      await patchJson<{ staff: StaffMember }>(base + "/" + encodeURIComponent(member.user_id), {
        role: member.role, status: member.status
      });
      setMessage("Employee role and status updated.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update employee.");
    } finally { setBusy(false); }
  };

  const resetPassword = async (member: StaffMember) => {
    const password = resetPasswords[member.user_id] || "";
    setBusy(true); setError(""); setMessage("");
    try {
      await postJson<{ passwordReset: boolean; sessionsRevoked: boolean }>(
        base + "/" + encodeURIComponent(member.user_id) + "/password",
        { password }
      );
      setResetPasswords(current => ({ ...current, [member.user_id]: "" }));
      setMessage("Password reset successfully. The employee must sign in again on all devices.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to reset employee password.");
    } finally { setBusy(false); }
  };

  return <div className="cw-content space-y-5">
    <div className="cw-section">
      <div><h2>User Access</h2><p>Manage employee logins, shop roles, account status and access rights.</p></div>
      <button className="cw-ghost" onClick={() => void load()} disabled={busy}><RefreshCw size={16}/> Refresh</button>
    </div>
    {error && <div className="cw-error"><AlertCircle size={16}/>{error}<button onClick={() => setError("")}>Dismiss</button></div>}
    {message && <div className="cw-success"><CheckCircle2 size={16}/>{message}<button onClick={() => setMessage("")}>Dismiss</button></div>}
    {canManage && <form className="cw-product-form" onSubmit={createStaff}>
      <div className="flex items-center gap-2"><Plus size={18}/><b>Create employee login</b></div>
      <label>Employee name<input required minLength={2} maxLength={120} value={form.displayName} onChange={e => setForm({ ...form, displayName: e.target.value })}/></label>
      <label>Username<input required minLength={3} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,31}" autoComplete="off" value={form.username} onChange={e => setForm({ ...form, username: e.target.value.toLowerCase() })} placeholder="e.g. cashier01"/></label>
      <label>Initial password<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })}/><small>At least 12 characters. No email address required.</small></label>
      <label>Shop role<select value={form.role} onChange={e => setForm({ ...form, role: e.target.value as StaffRole })}>{roles.map(role => <option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
      <button className="cw-primary" disabled={busy}><Users size={16}/>{busy ? "Saving…" : "Create employee"}</button>
    </form>}
    {canManage && assignableStaff.length > 0 && <form className="cw-product-form" onSubmit={assignExistingStaff}>
      <div className="flex items-center gap-2"><Users size={18}/><b>Assign existing employee to this shop</b></div>
      <p className="text-sm text-slate-500">Select an employee already registered in another shop of this same business. Their login stays the same; this shop gets its own role.</p>
      <label>Employee<select required value={assignment.userId} onChange={e => setAssignment({ ...assignment, userId: e.target.value })}>
        {assignableStaff.map(member => <option key={member.user_id} value={member.user_id}>{member.display_name} (@{member.username}) · {member.assigned_shop_count} other shop(s)</option>)}
      </select></label>
      <label>Role in this shop<select value={assignment.role} onChange={e => setAssignment({ ...assignment, role: e.target.value as StaffRole })}>{roles.map(role => <option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
      <button className="cw-primary" disabled={busy || !assignment.userId}><Users size={16}/>{busy ? "Assigning…" : "Assign employee"}</button>
    </form>}
    <div className="cw-table overflow-x-auto">
      <table><thead><tr><th>Employee</th><th>Username</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{staff.map(member => <tr key={member.user_id}>
          <td>{member.display_name}</td><td className="font-mono">{member.username}</td>
          <td>{canManage ? <select value={member.role} onChange={e => setStaff(rows => rows.map(row => row.user_id === member.user_id ? { ...row, role: e.target.value as StaffRole } : row))}>{roles.map(role => <option key={role.value} value={role.value}>{role.label}</option>)}</select> : roles.find(role => role.value === member.role)?.label || member.role}</td>
          <td>{canManage ? <select value={member.status} onChange={e => setStaff(rows => rows.map(row => row.user_id === member.user_id ? { ...row, status: e.target.value as StaffStatus } : row))}><option value="active">Active</option><option value="suspended">Suspended</option><option value="removed">Removed</option></select> : member.status}</td>
          <td>{canManage && <div className="flex flex-col gap-2 min-w-48">
            <button className="cw-ghost" onClick={() => void updateStaff(member)} disabled={busy}><Save size={14}/> Save role/status</button>
            <div className="flex gap-1"><input type="password" minLength={12} placeholder="New password (12+)" value={resetPasswords[member.user_id] || ""} onChange={e => setResetPasswords(rows => ({ ...rows, [member.user_id]: e.target.value }))}/><button className="cw-ghost" title="Reset password" onClick={() => void resetPassword(member)} disabled={busy || (resetPasswords[member.user_id] || "").length < 12}><KeyRound size={14}/></button></div>
          </div>}</td>
        </tr>)}
        {staff.length === 0 && <tr><td colSpan={5} className="text-center py-8 text-slate-500">No employees have been added to this shop.</td></tr>}</tbody>
      </table>
    </div>
    <div className="cw-security-panel"><ShieldCheck size={20}/><div><b>Secure staff access</b><p>Passwords are stored as Argon2id hashes. Resetting a password revokes the employee's active cloud sessions.</p></div></div>
  </div>;
}
