'use client';

import { useState } from 'react';
import {
  Plus,
  Download,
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

type ConfirmState =
  | { type: 'role'; user: UserProfile; nextRole: UserRole }
  | { type: 'suspend'; user: UserProfile; nextActive: boolean }
  | { type: 'delete'; user: UserProfile }
  | null;

export function AdminUsersClient({
  initialUsers,
  currentUserId,
}: {
  initialUsers: UserProfile[];
  currentUserId: string;
}) {
  const [users, setUsers] = useState<UserProfile[]>(initialUsers);
  const [modalOpen, setModalOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);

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

  return (
    <div className="space-y-6">
      <PageHeader
        section="Administration"
        titleLead="Users &"
        titleAccent="Backup"
        subtitle="Manage employee accounts, role-based access control, and database JSON backups."
        actions={
          <>
            <a
              href="/api/admin/backup"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Download className="h-4 w-4" /> Download DB Backup
            </a>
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
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">Create Employee Account</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name *</label>
                <input
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Temporary Password *</label>
                <input
                  type="password"
                  minLength={6}
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Role *</label>
                  <select
                    value={form.role_name}
                    onChange={(e) => setForm({ ...form, role_name: e.target.value as UserRole })}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="admin">Administrator</option>
                    <option value="staff">Inventory Staff</option>
                    <option value="viewer">Viewer</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Department</label>
                  <input
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
                  {saving ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Employee Modal */}
      {editUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">Edit Account</h2>
              <button type="button" onClick={() => setEditUser(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleEditSave} className="space-y-4 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name *</label>
                <input
                  required
                  value={editForm.full_name}
                  onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email *</label>
                <input
                  type="email"
                  required
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Role *</label>
                  <select
                    disabled={editUser.id === currentUserId}
                    value={editForm.role_name}
                    onChange={(e) => setEditForm({ ...editForm, role_name: e.target.value as UserRole })}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                  >
                    <option value="admin">Administrator</option>
                    <option value="staff">Inventory Staff</option>
                    <option value="viewer">Viewer</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Department</label>
                  <input
                    value={editForm.department}
                    onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button type="button" onClick={() => setEditUser(null)} className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
    </div>
  );
}
