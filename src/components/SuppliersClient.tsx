'use client';

import { useState, useMemo } from 'react';
import { Plus, Search, Edit2, Archive, RotateCcw, Building2, X, CheckCircle2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Supplier, UserRole } from '@/lib/types';
import { StatusBadge } from './StatusBadge';
import { PageHeader } from './PageHeader';

export function SuppliersClient({
  initialSuppliers,
  userRole,
}: {
  initialSuppliers: Supplier[];
  userRole: UserRole;
}) {
  const canEdit = userRole === 'admin' || userRole === 'staff';
  const [suppliers, setSuppliers] = useState<Supplier[]>(initialSuppliers);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const [form, setForm] = useState({
    code: '',
    name: '',
    contact_person: '',
    phone: '',
    email: '',
    address: '',
    tin: '',
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return suppliers.filter((s) => {
      if (!showArchived && s.is_archived) return false;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.contact_person ?? '').toLowerCase().includes(q)
      );
    });
  }, [suppliers, search, showArchived]);

  const reload = async () => {
    const supabase = createClient();
    const { data } = await supabase.from('suppliers').select('*').order('name');
    setSuppliers((data ?? []) as Supplier[]);
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ code: '', name: '', contact_person: '', phone: '', email: '', address: '', tin: '', notes: '' });
    setModalOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setForm({
      code: s.code,
      name: s.name,
      contact_person: s.contact_person ?? '',
      phone: s.phone ?? '',
      email: s.email ?? '',
      address: s.address ?? '',
      tin: s.tin ?? '',
      notes: s.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const payload = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        contact_person: form.contact_person.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        tin: form.tin.trim() || null,
        notes: form.notes.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from('suppliers').update(payload).eq('id', editing.id);
        if (error) throw error;
        setFeedback({ type: 'success', msg: `Supplier "${payload.name}" updated.` });
      } else {
        const { error } = await supabase.from('suppliers').insert(payload);
        if (error) throw error;
        setFeedback({ type: 'success', msg: `Supplier "${payload.name}" added.` });
      }
      setModalOpen(false);
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (s: Supplier) => {
    const supabase = createClient();
    const { error } = await supabase
      .from('suppliers')
      .update({ is_archived: !s.is_archived })
      .eq('id', s.id);
    if (error) {
      setFeedback({ type: 'error', msg: error.message });
    } else {
      await reload();
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        section="Fleet & Master Data"
        titleLead="Parts"
        titleAccent="Suppliers"
        subtitle="Manage parts vendors, contact details, and preferred suppliers for purchase orders."
        actions={
          canEdit ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
            >
              <Plus className="h-4 w-4" />
              Add New
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Building2 className="h-3.5 w-3.5 shrink-0" /> Total Suppliers
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{suppliers.length}</div>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Active Vendors
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-900">{suppliers.filter((s) => !s.is_archived).length}</div>
        </div>
        <div className="rounded-xl border border-slate-200/90 bg-slate-50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Archive className="h-3.5 w-3.5 shrink-0" /> Archived
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-700">{suppliers.filter((s) => s.is_archived).length}</div>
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

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search suppliers..."
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-orange-500 focus:outline-none"
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
          />
          Show archived
        </label>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-scroll max-h-[calc(100vh-370px)] min-h-[240px] overflow-auto print:max-h-none print:overflow-visible">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Supplier Name</th>
                <th className="px-4 py-3">Contact Person</th>
                <th className="px-4 py-3">Phone / Email</th>
                <th className="px-4 py-3">Status</th>
                {canEdit && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} className="px-4 py-14 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center">
                      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-600 ring-8 ring-orange-50/60">
                        <Building2 className="h-7 w-7" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">No Suppliers Found</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {suppliers.length === 0
                          ? 'Register parts vendors and preferred suppliers for purchase orders.'
                          : 'Try adjusting your search query.'}
                      </p>
                      {canEdit && suppliers.length === 0 && (
                        <button
                          type="button"
                          onClick={openCreate}
                          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-orange-700"
                        >
                          <Plus className="h-4 w-4" /> Add New Supplier
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">{s.code}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{s.name}</td>
                    <td className="px-4 py-3 text-slate-600">{s.contact_person || '—'}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{s.phone || '—'}</div>
                      <div className="text-slate-400">{s.email || ''}</div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={s.is_archived ? 'Retired' : 'Available'} />
                    </td>
                    {canEdit && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleArchive(s)}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          >
                            {s.is_archived ? (
                              <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Archive className="h-3.5 w-3.5 text-amber-600" />
                            )}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                {editing ? 'Edit Supplier' : 'Add Supplier'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Code *</label>
                <input
                  required
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="SUP-005"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Supplier Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Contact Person</label>
                <input
                  value={form.contact_person}
                  onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">TIN / Tax ID</label>
                <input
                  value={form.tin}
                  onChange={(e) => setForm({ ...form, tin: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Address</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
                  {saving ? 'Saving...' : 'Save Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
