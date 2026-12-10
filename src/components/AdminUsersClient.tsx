'use client';

import { useState } from 'react';
import { Plus, Download, Users, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { UserProfile, UserRole } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import { StatusBadge } from './StatusBadge';

export function AdminUsersClient({
  initialUsers,
  currentUserId,
}: {
  initialUsers: UserProfile[];
  currentUserId: string;
}) {
  const [users, setUsers] = useState<UserProfile[]>(initialUsers);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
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
      setFeedback({ type: 'success', msg: `User ${form.email} created.` });
      setModalOpen(false);
      setForm({ full_name: '', email: '', password: '', role_name: 'staff', department: '' });
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Error creating user.' });
    } finally {
      setSaving(false);
    }
  };

  const updateUser = async (id: string, patch: { role_name?: UserRole; is_active?: boolean }) => {
    setFeedback(null);
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...patch }),
    });
    const json = await res.json();
    if (!res.ok) {
      setFeedback({ type: 'error', msg: json.error || 'Failed to update user.' });
    } else {
      setFeedback({ type: 'success', msg: 'User updated.' });
      await reload();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">User Management &amp; Backup</h1>
          <p className="text-sm text-slate-500">
            Manage employee accounts, role-based access control, and database JSON backups.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/admin/backup"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" /> Download DB Backup
          </a>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700"
          >
            <Plus className="h-4 w-4" /> Add Employee Account
          </button>
        </div>
      </div>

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
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-900">{u.full_name}</td>
                    <td className="px-4 py-3 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3">
                      <select
                        value={u.role_name}
                        disabled={u.id === currentUserId}
                        onChange={(e) => updateUser(u.id, { role_name: e.target.value as UserRole })}
                        className="rounded border border-slate-300 px-2 py-1 text-xs disabled:bg-slate-100"
                      >
                        <option value="admin">Administrator</option>
                        <option value="staff">Inventory Staff</option>
                        <option value="viewer">Management / Viewer</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.is_active ? 'Available' : 'Unavailable'} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{formatDate(u.created_at)}</td>
                    <td className="px-4 py-3 text-right">
                      {u.id !== currentUserId && (
                        <button
                          type="button"
                          onClick={() => updateUser(u.id, { is_active: !u.is_active })}
                          className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          {u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold">Create Employee Account</h2>
              <button type="button" onClick={() => setModalOpen(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name *</label>
                <input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email *</label>
                <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Temporary Password *</label>
                <input type="password" minLength={6} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Role *</label>
                <select value={form.role_name} onChange={(e) => setForm({ ...form, role_name: e.target.value as UserRole })} className="w-full rounded border border-slate-300 px-3 py-2 text-sm">
                  <option value="admin">Administrator</option>
                  <option value="staff">Inventory Staff</option>
                  <option value="viewer">Management / Viewer</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white">
                  {saving ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
