'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Download,
  Upload,
  Database,
  AlertTriangle,
  Loader2,
  Users,
  X,
  Edit2,
  Ban,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { UserProfile, UserRole } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import { StatusBadge } from './StatusBadge';
import { PageHeader } from './PageHeader';
import { ConfirmDialog } from './ConfirmDialog';
import {
  FormModal,
  FormSection,
  FORM_CANCEL_BTN_CLS,
  FORM_FOOTER_CLS,
  FORM_INPUT_CLS,
  FORM_LABEL_CLS,
  FORM_SUBMIT_BTN_CLS,
} from './FormModal';

type ConfirmState =
  | { type: 'role'; user: UserProfile; nextRole: UserRole }
  | { type: 'suspend'; user: UserProfile; nextActive: boolean }
  | { type: 'delete'; user: UserProfile }
  | null;

type BackupPreview = {
  filename: string;
  rawBackup: unknown;
  exportedAt: string | null;
  exportedBy: string | null;
  system: string;
  totalRecords: number;
  totalMissing: number;
  totalExisting: number;
  modules: Array<{
    key: string;
    label: string;
    backupCount: number;
    currentCount: number;
    missingCount: number;
    existingCount: number;
  }>;
};

type ImportResult = {
  success: boolean;
  mode: 'restore_missing' | 'overwrite';
  restored: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: string[];
  moduleResults: Array<{
    key: string;
    label: string;
    restored: number;
    updated: number;
    skipped: number;
    failed: number;
  }>;
};

export function AdminUsersClient({
  initialUsers,
  currentUserId,
}: {
  initialUsers: UserProfile[];
  currentUserId: string;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [users, setUsers] = useState<UserProfile[]>(initialUsers);
  const [modalOpen, setModalOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);

  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [analyzingBackup, setAnalyzingBackup] = useState(false);
  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null);
  const [overwriteConfirmStep, setOverwriteConfirmStep] = useState(false);
  const [importingMode, setImportingMode] = useState<'restore_missing' | 'overwrite' | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role_name: 'staff' as UserRole,
    department: '',
  });

  const [editForm, setEditForm] = useState({
    full_name: '',
    email: '',
    role_name: 'staff' as UserRole,
    department: '',
  });

  const reload = async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('user_profiles')
      .select('*')
      .order('created_at', { ascending: false });
    setUsers((data ?? []) as UserProfile[]);
    router.refresh();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create user.');
      setFeedback({ type: 'success', msg: `Account for ${form.email} created successfully.` });
      setModalOpen(false);
      setForm({ full_name: '', email: '', password: '', role_name: 'staff', department: '' });
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Error creating user.' });
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (u: UserProfile) => {
    setEditUser(u);
    setEditForm({
      full_name: u.full_name,
      email: u.email,
      role_name: u.role_name,
      department: u.department ?? '',
    });
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        id: editUser.id,
        full_name: editForm.full_name,
        email: editForm.email,
        department: editForm.department,
      };
      if (editUser.id !== currentUserId) {
        payload.role_name = editForm.role_name;
      }
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update account.');
      if (json.user) {
        window.dispatchEvent(new CustomEvent('boss:profile-updated', { detail: json.user }));
      }
      setFeedback({ type: 'success', msg: `Account ${editForm.email} updated.` });
      setEditUser(null);
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Error updating user.' });
    } finally {
      setSaving(false);
    }
  };

  const executeConfirm = async () => {
    if (!confirmState) return;
    setSaving(true);
    setFeedback(null);
    try {
      if (confirmState.type === 'role') {
        const res = await fetch('/api/admin/users', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: confirmState.user.id, role_name: confirmState.nextRole }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to update role.');
        setFeedback({ type: 'success', msg: `Role updated for ${confirmState.user.full_name}.` });
      } else if (confirmState.type === 'suspend') {
        const res = await fetch('/api/admin/users', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: confirmState.user.id, is_active: confirmState.nextActive }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to update status.');
        setFeedback({
          type: 'success',
          msg: confirmState.nextActive
            ? `Account ${confirmState.user.email} reactivated.`
            : `Account ${confirmState.user.email} suspended.`,
        });
      } else if (confirmState.type === 'delete') {
        const res = await fetch('/api/admin/users', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: confirmState.user.id }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to delete account.');
        setFeedback({
          type: 'success',
          msg: `Account ${confirmState.user.email} permanently deleted. Historical transactions preserved.`,
        });
      }
      setConfirmState(null);
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Action failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleBackupFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeedback(null);
    setImportResult(null);
    setOverwriteConfirmStep(false);

    if (!file.name.toLowerCase().endsWith('.json')) {
      setFeedback({
        type: 'error',
        msg: 'Invalid file format. Please select a valid .json BOSS TRADING backup file.',
      });
      return;
    }

    setAnalyzingBackup(true);
    try {
      const text = await file.text();
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(text);
      } catch {
        throw new Error('Corrupted JSON file. Unable to parse backup contents.');
      }

      const res = await fetch('/api/admin/backup/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'preview', backup: parsedJson }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Incompatible backup file.');
      }

      setBackupPreview({
        filename: file.name,
        rawBackup: parsedJson,
        exportedAt: json.exportedAt,
        exportedBy: json.exportedBy,
        system: json.system,
        totalRecords: json.totalRecords,
        totalMissing: json.totalMissing,
        totalExisting: json.totalExisting,
        modules: json.modules,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        msg:
          err instanceof Error
            ? err.message
            : 'Failed to read or validate backup file.',
      });
    } finally {
      setAnalyzingBackup(false);
    }
  };

  const triggerAutoPreBackupDownload = async () => {
    try {
      const res = await fetch('/api/admin/backup');
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const now = new Date();
      const datePart = `${now.getFullYear()}-${String(
        now.getMonth() + 1
      ).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const a = document.createElement('a');
      a.href = url;
      a.download = `BOSS Trading Database Backup_${datePart} (Pre-Restore).json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Non-blocking fallback
    }
  };

  const executeBackupImport = async (mode: 'restore_missing' | 'overwrite') => {
    if (!backupPreview) return;
    setImportingMode(mode);
    setFeedback(null);

    try {
      if (mode === 'overwrite') {
        await triggerAutoPreBackupDownload();
      }

      const res = await fetch('/api/admin/backup/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, backup: backupPreview.rawBackup }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Database restore failed.');
      }

      setImportResult(json as ImportResult);
      setOverwriteConfirmStep(false);
      await reload();
      router.refresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        msg:
          err instanceof Error ? err.message : 'Database import failed.',
      });
      setBackupPreview(null);
      setOverwriteConfirmStep(false);
    } finally {
      setImportingMode(null);
    }
  };

  const closeImportModal = () => {
    if (importingMode) return;
    setBackupPreview(null);
    setOverwriteConfirmStep(false);
    setImportResult(null);
  };

  const handleDownloadBackup = async () => {
    if (downloadingBackup) return;
    setDownloadingBackup(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/admin/backup');
      if (!res.ok) {
        let errorMsg = 'Failed to generate database backup.';
        try {
          const json = await res.json();
          if (json?.error) errorMsg = json.error;
        } catch {
          // Non-JSON error response
        }
        throw new Error(errorMsg);
      }

      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') ?? '';
      const match = disposition.match(/filename="([^"]+)"/i);
      const now = new Date();
      const fallbackName = `BOSS Trading Database Backup_${now.getFullYear()}-${String(
        now.getMonth() + 1
      ).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`;
      const filename = match?.[1] || fallbackName;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setFeedback({
        type: 'error',
        msg:
          err instanceof Error
            ? err.message
            : 'Unable to download database backup. Please try again.',
      });
    } finally {
      setDownloadingBackup(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        section="Administration"
        titleLead="Users &"
        titleAccent="Backup"
        subtitle="Manage employee accounts, role-based access control, and database JSON backups."
        actions={
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleBackupFileSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={downloadingBackup}
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {downloadingBackup ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {downloadingBackup ? 'Downloading...' : 'Download DB Backup'}
            </button>
            <button
              type="button"
              disabled={analyzingBackup}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-50"
            >
              {analyzingBackup ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {analyzingBackup ? 'Analyzing...' : 'Import DB File'}
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
            >
              <Plus className="h-4 w-4" /> Add Employee Account
            </button>
          </>
        }
      />

      {feedback && (
        <div
          className={`rounded-md border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-scroll max-h-[calc(100vh-300px)] min-h-[240px] overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <Users className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                    No users found.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.id === currentUserId;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{u.full_name}</div>
                        {u.department && (
                          <div className="text-xs text-slate-500">{u.department}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{u.email}</td>
                      <td className="px-4 py-3">
                        <select
                          value={u.role_name}
                          disabled={isSelf}
                          onChange={(e) =>
                            setConfirmState({
                              type: 'role',
                              user: u,
                              nextRole: e.target.value as UserRole,
                            })
                          }
                          className="rounded border border-slate-300 px-2 py-1 text-xs disabled:bg-slate-100"
                        >
                          <option value="admin">Administrator</option>
                          <option value="staff">Inventory Staff</option>
                          <option value="viewer">Viewer</option>
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={u.is_active ? 'Active' : 'Suspended'}
                          className={
                            u.is_active
                              ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700'
                              : undefined
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{formatDate(u.created_at)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            title="Edit Account"
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Edit2 className="h-3 w-3" /> Edit
                          </button>
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmState({
                                    type: 'suspend',
                                    user: u,
                                    nextActive: !u.is_active,
                                  })
                                }
                                title={u.is_active ? 'Suspend Account' : 'Activate Account'}
                                className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium ${
                                  u.is_active
                                    ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                }`}
                              >
                                {u.is_active ? (
                                  <>
                                    <Ban className="h-3 w-3" /> Suspend
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="h-3 w-3" /> Activate
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmState({ type: 'delete', user: u })}
                                title="Delete Account"
                                className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                              >
                                <Trash2 className="h-3 w-3" /> Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Employee Modal */}
      <FormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        icon={<Users className="h-6 w-6" />}
        eyebrow="Administration • Access Control"
        titleLead="Create"
        titleAccent="Employee Account"
        subtitle="Provision a new employee login with role-based system permissions."
        maxWidth="md"
      >
        <form onSubmit={handleCreate}>
          <div className="space-y-4 p-6">
            <FormSection title="Employee Profile" icon={<Users className="h-3.5 w-3.5" />}>
              <div className="space-y-3.5">
                <div>
                  <label className={FORM_LABEL_CLS}>Full Name *</label>
                  <input
                    required
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    placeholder="e.g. Juan Dela Cruz"
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Email *</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="employee@bosstrading.com"
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Temporary Password *</label>
                  <input
                    type="password"
                    minLength={6}
                    required
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder="Minimum 6 characters"
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={FORM_LABEL_CLS}>Role *</label>
                    <select
                      value={form.role_name}
                      onChange={(e) => setForm({ ...form, role_name: e.target.value as UserRole })}
                      className={FORM_INPUT_CLS}
                    >
                      <option value="admin">Administrator</option>
                      <option value="staff">Inventory Staff</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLS}>Department</label>
                    <input
                      value={form.department}
                      onChange={(e) => setForm({ ...form, department: e.target.value })}
                      placeholder="Warehouse / Fleet"
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                </div>
              </div>
            </FormSection>
          </div>
          <div className={FORM_FOOTER_CLS}>
            <button type="button" onClick={() => setModalOpen(false)} className={FORM_CANCEL_BTN_CLS}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={FORM_SUBMIT_BTN_CLS}>
              <Users className="h-4 w-4" />
              {saving ? 'Creating...' : 'Create User'}
            </button>
          </div>
        </form>
      </FormModal>

      {/* Edit Employee Modal */}
      <FormModal
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        icon={<Edit2 className="h-6 w-6" />}
        eyebrow="Administration • Account Update"
        titleLead="Edit"
        titleAccent="Employee Account"
        subtitle="Update employee details, department assignment, and role permissions."
        maxWidth="md"
      >
        {editUser && (
          <form onSubmit={handleEditSave}>
            <div className="space-y-4 p-6">
              <FormSection title="Account Details" icon={<Users className="h-3.5 w-3.5" />}>
                <div className="space-y-3.5">
                  <div>
                    <label className={FORM_LABEL_CLS}>Full Name *</label>
                    <input
                      required
                      value={editForm.full_name}
                      onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLS}>Email *</label>
                    <input
                      type="email"
                      required
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={FORM_LABEL_CLS}>Role *</label>
                      <select
                        disabled={editUser.id === currentUserId}
                        value={editForm.role_name}
                        onChange={(e) => setEditForm({ ...editForm, role_name: e.target.value as UserRole })}
                        className={FORM_INPUT_CLS}
                      >
                        <option value="admin">Administrator</option>
                        <option value="staff">Inventory Staff</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Department</label>
                      <input
                        value={editForm.department}
                        onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                  </div>
                </div>
              </FormSection>
            </div>
            <div className={FORM_FOOTER_CLS}>
              <button type="button" onClick={() => setEditUser(null)} className={FORM_CANCEL_BTN_CLS}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={FORM_SUBMIT_BTN_CLS}>
                <Edit2 className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </FormModal>

      {/* Confirmation Dialog for Role Change / Suspend / Delete */}
      <ConfirmDialog
        open={Boolean(confirmState)}
        title={
          confirmState?.type === 'delete'
            ? 'Permanently Delete Account'
            : confirmState?.type === 'suspend'
            ? confirmState.nextActive
              ? 'Reactivate Account'
              : 'Suspend Account'
            : 'Change Account Role'
        }
        message={
          confirmState?.type === 'delete'
            ? `Are you sure you want to permanently delete ${confirmState.user.email}? They will no longer be able to log in, while historical transactions and activity logs will remain preserved.`
            : confirmState?.type === 'suspend'
            ? confirmState.nextActive
              ? `Reactivate ${confirmState.user.email} so they can sign in again?`
              : `Suspend ${confirmState.user.email}? They will be blocked from logging in without deleting any historical records.`
            : confirmState?.type === 'role'
            ? `Change ${confirmState.user.full_name}'s role to ${
                confirmState.nextRole === 'admin'
                  ? 'Administrator'
                  : confirmState.nextRole === 'staff'
                  ? 'Inventory Staff'
                  : 'Viewer'
              }?`
            : ''
        }
        confirmLabel={
          confirmState?.type === 'delete'
            ? 'Delete Account'
            : confirmState?.type === 'suspend'
            ? confirmState.nextActive
              ? 'Activate'
              : 'Suspend'
            : 'Confirm Role Change'
        }
        variant={confirmState?.type === 'delete' ? 'danger' : 'warning'}
        loading={saving}
        onConfirm={executeConfirm}
        onCancel={() => setConfirmState(null)}
      />

      {/* Database Import Preview, Options, Progress & Summary Modal */}
      <FormModal
        open={Boolean(backupPreview)}
        onClose={closeImportModal}
        icon={<Database className="h-6 w-6" />}
        eyebrow="Administration • Database Restore"
        titleLead={
          importResult
            ? 'Import'
            : overwriteConfirmStep
            ? 'Confirm'
            : 'Database'
        }
        titleAccent={
          importResult
            ? 'Completed'
            : overwriteConfirmStep
            ? 'Overwrite & Restore'
            : 'Backup Summary'
        }
        subtitle={
          backupPreview
            ? `File: ${backupPreview.filename}`
            : 'Inspect backup contents before restoring.'
        }
        maxWidth="3xl"
      >
        {backupPreview && (
          <div>
            {importingMode ? (
              <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
                <Loader2 className="h-10 w-10 animate-spin text-orange-600" />
                <div className="text-base font-bold text-slate-900">
                  {importingMode === 'overwrite'
                    ? 'Overwriting & Restoring Database...'
                    : 'Restoring Missing Records...'}
                </div>
                <p className="max-w-md text-xs text-slate-500">
                  Processing records in dependency order while preserving foreign keys and data integrity. Please do not close this window.
                </p>
              </div>
            ) : importResult ? (
              <>
                <div className="space-y-4 p-6">
                  <div
                    className={`flex items-start gap-3 rounded-xl border p-4 text-sm ${
                      importResult.failed === 0
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                    <div>
                      <div className="font-bold">
                        {importResult.failed === 0
                          ? 'Database restore completed successfully.'
                          : 'Database restore completed with some errors.'}
                      </div>
                      <div className="mt-0.5 text-xs">
                        Mode:{' '}
                        {importResult.mode === 'overwrite'
                          ? 'Overwrite / Restore Database'
                          : 'Restore Missing Records Only'}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-center">
                      <div className="text-[11px] font-semibold uppercase text-emerald-700">Restored</div>
                      <div className="mt-1 text-xl font-bold text-emerald-800">{importResult.restored}</div>
                    </div>
                    <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-3 text-center">
                      <div className="text-[11px] font-semibold uppercase text-orange-700">Updated</div>
                      <div className="mt-1 text-xl font-bold text-orange-800">{importResult.updated}</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
                      <div className="text-[11px] font-semibold uppercase text-slate-600">Skipped</div>
                      <div className="mt-1 text-xl font-bold text-slate-800">{importResult.skipped}</div>
                    </div>
                    <div className="rounded-xl border border-red-200 bg-red-50/70 p-3 text-center">
                      <div className="text-[11px] font-semibold uppercase text-red-700">Failed</div>
                      <div className="mt-1 text-xl font-bold text-red-800">{importResult.failed}</div>
                    </div>
                  </div>

                  {importResult.errors.length > 0 && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                      <div className="mb-1 font-bold">Error Details:</div>
                      <ul className="list-disc space-y-0.5 pl-4">
                        {importResult.errors.map((err, i) => (
                          <li key={i}>{err}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="max-h-60 overflow-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-100 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Module</th>
                          <th className="px-3 py-2 text-right font-semibold">Restored</th>
                          <th className="px-3 py-2 text-right font-semibold">Updated</th>
                          <th className="px-3 py-2 text-right font-semibold">Skipped</th>
                          <th className="px-3 py-2 text-right font-semibold">Failed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {importResult.moduleResults.map((m) => (
                          <tr key={m.key}>
                            <td className="px-3 py-2 font-medium text-slate-800">{m.label}</td>
                            <td className="px-3 py-2 text-right font-semibold text-emerald-700">{m.restored}</td>
                            <td className="px-3 py-2 text-right font-semibold text-orange-700">{m.updated}</td>
                            <td className="px-3 py-2 text-right text-slate-600">{m.skipped}</td>
                            <td className="px-3 py-2 text-right font-semibold text-red-700">{m.failed}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className={FORM_FOOTER_CLS}>
                  <button
                    type="button"
                    onClick={closeImportModal}
                    className={FORM_SUBMIT_BTN_CLS}
                  >
                    Done &amp; Refresh
                  </button>
                </div>
              </>
            ) : overwriteConfirmStep ? (
              <>
                <div className="space-y-4 p-6">
                  <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                    <div className="space-y-1">
                      <div className="font-bold">
                        Warning: Existing Database Records Will Be Overwritten
                      </div>
                      <p className="text-xs leading-relaxed text-red-800">
                        You are about to overwrite{' '}
                        <strong>{backupPreview.totalExisting}</strong> existing
                        record(s) and restore{' '}
                        <strong>{backupPreview.totalMissing}</strong> missing
                        record(s) from{' '}
                        <span className="font-semibold">{backupPreview.filename}</span>.
                        Any newer edits made after this backup was created may be overwritten.
                      </p>
                      <p className="text-xs font-medium text-red-900">
                        A safety backup of the current database will automatically download before the restore begins.
                      </p>
                    </div>
                  </div>
                </div>
                <div className={FORM_FOOTER_CLS}>
                  <button
                    type="button"
                    onClick={() => setOverwriteConfirmStep(false)}
                    className={FORM_CANCEL_BTN_CLS}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => executeBackupImport('overwrite')}
                    className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    Confirm Overwrite &amp; Restore
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-4 p-6">
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-3">
                    <div>
                      <span className="block text-slate-500">Backup Date &amp; Time</span>
                      <strong className="text-slate-900">
                        {backupPreview.exportedAt
                          ? new Date(backupPreview.exportedAt).toLocaleString()
                          : 'Unknown'}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-slate-500">Exported By</span>
                      <strong className="text-slate-900">
                        {backupPreview.exportedBy || 'Administrator'}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-slate-500">Modules Detected</span>
                      <strong className="text-slate-900">
                        {backupPreview.modules.length} modules
                      </strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
                      <div className="text-[11px] font-semibold uppercase text-slate-500">
                        Total Records
                      </div>
                      <div className="mt-1 text-xl font-bold text-slate-900">
                        {backupPreview.totalRecords}
                      </div>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-center">
                      <div className="text-[11px] font-semibold uppercase text-emerald-700">
                        Missing (Restorable)
                      </div>
                      <div className="mt-1 text-xl font-bold text-emerald-800">
                        {backupPreview.totalMissing}
                      </div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-center">
                      <div className="text-[11px] font-semibold uppercase text-amber-700">
                        Already Exists
                      </div>
                      <div className="mt-1 text-xl font-bold text-amber-800">
                        {backupPreview.totalExisting}
                      </div>
                    </div>
                  </div>

                  {backupPreview.totalExisting > 0 && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <div>
                        <strong>Conflict Notice:</strong>{' '}
                        {backupPreview.totalExisting} record(s) in this backup
                        already exist in the current database. Choose{' '}
                        <strong>Restore Missing Records Only</strong> to keep
                        existing data untouched, or{' '}
                        <strong>Overwrite / Restore Database</strong> to replace
                        them.
                      </div>
                    </div>
                  )}

                  <div className="max-h-56 overflow-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-100 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Module</th>
                          <th className="px-3 py-2 text-right font-semibold">In Backup</th>
                          <th className="px-3 py-2 text-right font-semibold">Current DB</th>
                          <th className="px-3 py-2 text-right font-semibold">Missing (New)</th>
                          <th className="px-3 py-2 text-right font-semibold">Existing (Conflict)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {backupPreview.modules.map((m) => (
                          <tr key={m.key}>
                            <td className="px-3 py-2 font-medium text-slate-800">{m.label}</td>
                            <td className="px-3 py-2 text-right font-semibold text-slate-900">{m.backupCount}</td>
                            <td className="px-3 py-2 text-right text-slate-600">{m.currentCount}</td>
                            <td className="px-3 py-2 text-right font-semibold text-emerald-700">{m.missingCount}</td>
                            <td className="px-3 py-2 text-right font-semibold text-amber-700">{m.existingCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50/80 px-6 py-4">
                  <button
                    type="button"
                    onClick={closeImportModal}
                    className={FORM_CANCEL_BTN_CLS}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={backupPreview.totalMissing === 0}
                    onClick={() => executeBackupImport('restore_missing')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Restore Missing Records Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setOverwriteConfirmStep(true)}
                    className={FORM_SUBMIT_BTN_CLS}
                  >
                    <Database className="h-4 w-4" />
                    Overwrite / Restore Database
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </FormModal>
    </div>
  );
}
