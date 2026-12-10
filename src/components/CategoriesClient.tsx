'use client';

import { useState, useMemo } from 'react';
import { Plus, Search, Edit2, Archive, RotateCcw, Tags, X, FileSpreadsheet, FileText, Printer, CheckCircle2, Package } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Category, UserRole } from '@/lib/types';
import { exportToExcel, exportToPdf, printReport } from '@/lib/export';
import { ConfirmDialog } from './ConfirmDialog';
import { StatusBadge } from './StatusBadge';
import { PageHeader } from './PageHeader';
import {
  FormModal,
  FormSection,
  FORM_CANCEL_BTN_CLS,
  FORM_FOOTER_CLS,
  FORM_INPUT_CLS,
  FORM_LABEL_CLS,
  FORM_SUBMIT_BTN_CLS,
} from './FormModal';

export function CategoriesClient({
  initialCategories,
  userRole,
}: {
  initialCategories: Category[];
  userRole: UserRole;
}) {
  const isAdmin = userRole === 'admin';
  const [categories, setCategories] = useState<Category[]>(initialCategories);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<Category | null>(null);

  const filtered = useMemo(() => {
    return categories.filter((c) => {
      if (!showArchived && c.is_archived) return false;
      const q = search.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [categories, search, showArchived]);

  const reload = async () => {
    const supabase = createClient();
    const { data: cats } = await supabase.from('categories').select('*').order('name');
    const { data: items } = await supabase.from('inventory_items').select('id, category_id, is_archived');
    const countMap = new Map<string, number>();
    (items ?? []).forEach((it) => {
      if (!it.is_archived) countMap.set(it.category_id, (countMap.get(it.category_id) ?? 0) + 1);
    });
    setCategories((cats ?? []).map((c) => ({ ...c, item_count: countMap.get(c.id) ?? 0 })));
  };

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setName('');
    setDescription('');
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setCode(cat.code);
    setName(cat.name);
    setDescription(cat.description ?? '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      if (editing) {
        const { error } = await supabase
          .from('categories')
          .update({
            code: code.trim().toUpperCase(),
            name: name.trim(),
            description: description.trim() || null,
          })
          .eq('id', editing.id);
        if (error) throw error;
        setFeedback({ type: 'success', msg: `Category "${name}" updated.` });
      } else {
        const { error } = await supabase.from('categories').insert({
          code: code.trim().toUpperCase(),
          name: name.trim(),
          description: description.trim() || null,
        });
        if (error) throw error;
        setFeedback({ type: 'success', msg: `Category "${name}" created.` });
      }
      setModalOpen(false);
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!confirmTarget) return;
    if (!confirmTarget.is_archived && (confirmTarget.item_count ?? 0) > 0) {
      setFeedback({
        type: 'error',
        msg: `Cannot archive "${confirmTarget.name}" because ${confirmTarget.item_count} active inventory item(s) belong to it.`,
      });
      setConfirmTarget(null);
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('categories')
        .update({ is_archived: !confirmTarget.is_archived })
        .eq('id', confirmTarget.id);
      if (error) throw error;
      setFeedback({
        type: 'success',
        msg: `Category "${confirmTarget.name}" ${confirmTarget.is_archived ? 'restored' : 'archived'}.`,
      });
      setConfirmTarget(null);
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
        section="Fleet & Master Data"
        titleLead="Inventory"
        titleAccent="Categories"
        subtitle="Organize parts and equipment supplies into standardized inventory categories."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToExcel(
                  'Inventory Categories',
                  'Categories',
                  [
                    { header: 'Code', key: 'code' },
                    { header: 'Category Name', key: 'name' },
                    { header: 'Description', key: 'description' },
                    { header: 'Active Items', key: 'item_count' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((c) => ({
                    code: c.code,
                    name: c.name,
                    description: c.description ?? '',
                    item_count: c.item_count ?? 0,
                    status: c.is_archived ? 'Archived' : 'Active',
                  }))
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" /> Excel
            </button>
            <button
              type="button"
              onClick={() =>
                exportToPdf(
                  'Inventory Categories',
                  'Inventory Categories',
                  `Total categories: ${filtered.length}`,
                  [
                    { header: 'Code', key: 'code' },
                    { header: 'Category Name', key: 'name' },
                    { header: 'Description', key: 'description' },
                    { header: 'Active Items', key: 'item_count' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((c) => ({
                    code: c.code,
                    name: c.name,
                    description: c.description ?? '',
                    item_count: c.item_count ?? 0,
                    status: c.is_archived ? 'Archived' : 'Active',
                  }))
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <FileText className="h-4 w-4 text-red-400" /> PDF
            </button>
            <button
              type="button"
              onClick={() =>
                printReport(
                  'Inventory Categories',
                  `Total categories: ${filtered.length}`,
                  [
                    { header: 'Code', key: 'code' },
                    { header: 'Category Name', key: 'name' },
                    { header: 'Description', key: 'description' },
                    { header: 'Active Items', key: 'item_count' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((c) => ({
                    code: c.code,
                    name: c.name,
                    description: c.description ?? '',
                    item_count: c.item_count ?? 0,
                    status: c.is_archived ? 'Archived' : 'Active',
                  })),
                  'portrait'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Printer className="h-4 w-4" /> Print
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
              >
                <Plus className="h-4 w-4" />
                Add New
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Tags className="h-3.5 w-3.5 shrink-0" /> Total Categories
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{categories.length}</div>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Active Categories
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-900">{categories.filter((c) => !c.is_archived).length}</div>
        </div>
        <div className="rounded-xl border border-orange-200/80 bg-orange-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-orange-800">
            <Package className="h-3.5 w-3.5 shrink-0" /> Categorized Items
          </div>
          <div className="mt-1 text-2xl font-bold text-orange-900">
            {categories.reduce((acc, c) => acc + (c.item_count ?? 0), 0)}
          </div>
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
            placeholder="Search categories..."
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
          Show archived categories
        </label>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-scroll max-h-[calc(100vh-370px)] min-h-[240px] overflow-auto print:max-h-none print:overflow-visible">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Category Name</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Active Items</th>
                <th className="px-4 py-3">Status</th>
                {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="px-4 py-14 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center">
                      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-600 ring-8 ring-orange-50/60">
                        <Tags className="h-7 w-7" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">No Categories Found</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {categories.length === 0
                          ? 'Create categories to organize your parts, fluids, filters, and supplies.'
                          : 'Try adjusting your search query.'}
                      </p>
                      {isAdmin && categories.length === 0 && (
                        <button
                          type="button"
                          onClick={openCreate}
                          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-orange-700"
                        >
                          <Plus className="h-4 w-4" /> Add New Category
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((cat) => (
                  <tr key={cat.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                      {cat.code}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{cat.name}</td>
                    <td className="px-4 py-3 text-slate-600">{cat.description || '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-800">
                      {cat.item_count ?? 0}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={cat.is_archived ? 'Retired' : 'Available'} />
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(cat)}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Edit"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmTarget(cat)}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title={cat.is_archived ? 'Restore' : 'Archive'}
                          >
                            {cat.is_archived ? (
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

      <FormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        icon={<Tags className="h-6 w-6" />}
        eyebrow="Master Data • Categories"
        titleLead={editing ? 'Edit' : 'Add New'}
        titleAccent="Category"
        subtitle={
          editing
            ? 'Update category code, display name, or description.'
            : 'Create a new inventory category to organize parts and supplies.'
        }
        maxWidth="md"
      >
        <form onSubmit={handleSave}>
          <div className="p-6">
            <FormSection title="Category Details" icon={<Tags className="h-3.5 w-3.5" />}>
              <div className="space-y-4">
                <div>
                  <label className={FORM_LABEL_CLS}>Category Code *</label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="e.g. CAT-ENG"
                    className={`${FORM_INPUT_CLS} uppercase`}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Category Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Engine & Drivetrain"
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Description</label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Optional notes about parts in this category..."
                    className={FORM_INPUT_CLS}
                  />
                </div>
              </div>
            </FormSection>
          </div>
          <div className={FORM_FOOTER_CLS}>
            <button type="button" onClick={() => setModalOpen(false)} className={FORM_CANCEL_BTN_CLS}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={FORM_SUBMIT_BTN_CLS}>
              <Tags className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Category'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={confirmTarget?.is_archived ? 'Restore Category' : 'Archive Category'}
        message={
          confirmTarget?.is_archived
            ? `Restore "${confirmTarget?.name}" so it can be assigned to parts again?`
            : `Archive "${confirmTarget?.name}"? Categories with active items cannot be archived.`
        }
        confirmLabel={confirmTarget?.is_archived ? 'Restore' : 'Archive'}
        variant="warning"
        loading={saving}
        onConfirm={handleToggleArchive}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
}
