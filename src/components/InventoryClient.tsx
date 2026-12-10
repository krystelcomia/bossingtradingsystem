'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Archive,
  RotateCcw,
  Eye,
  Package,
  AlertTriangle,
  X,
  ArrowUpDown,
  FileSpreadsheet,
  FileText,
  Printer,
  Boxes,
  XCircle,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { fetchAllInventoryItems } from '@/lib/supabase/queries';
import type {
  Category,
  InventoryItem,
  InventoryTransaction,
  Supplier,
  UserRole,
} from '@/lib/types';
import { formatCurrency, formatDate, formatNumber, getStockStatus } from '@/lib/utils';
import { exportToExcel, exportToPdf } from '@/lib/export';
import { StatusBadge } from './StatusBadge';
import { ConfirmDialog } from './ConfirmDialog';
import { PageHeader } from './PageHeader';

const UNITS = ['pcs', 'sets', 'liters', 'pails', 'drums', 'boxes', 'meters', 'kg', 'rolls', 'gallons'];

export function InventoryClient({
  mode,
  initialItems,
  categories,
  suppliers,
  userRole,
}: {
  mode: 'inventory' | 'parts-list';
  initialItems: InventoryItem[];
  categories: Category[];
  suppliers: Supplier[];
  userRole: UserRole;
}) {
  const isAdmin = userRole === 'admin';
  const [items, setItems] = useState<InventoryItem[]>(initialItems);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [sortField, setSortField] = useState<'name' | 'item_code' | 'quantity_on_hand'>('item_code');
  const [sortAsc, setSortAsc] = useState(true);
  const [visibleCount, setVisibleCount] = useState(100);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<InventoryItem | null>(null);

  const [detailItem, setDetailItem] = useState<InventoryItem | null>(null);
  const [detailTxns, setDetailTxns] = useState<InventoryTransaction[]>([]);
  const [loadingTxns, setLoadingTxns] = useState(false);

  const [form, setForm] = useState({
    item_code: '',
    name: '',
    category_id: categories[0]?.id ?? '',
    description: '',
    unit: 'pcs',
    min_stock_level: 5,
    preferred_supplier_id: '',
    quantity_on_hand: 0,
    unit_cost: 0,
    location: '',
  });

  const summary = useMemo(() => {
    const active = items.filter((i) => !i.is_archived);
    let totalOnHand = 0;
    let lowStock = 0;
    let outOfStock = 0;
    active.forEach((i) => {
      totalOnHand += Number(i.quantity_on_hand);
      const st = getStockStatus(i);
      if (st === 'Low Stock') lowStock++;
      if (st === 'Out of Stock') outOfStock++;
    });
    return { totalItems: active.length, totalOnHand, lowStock, outOfStock };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return items
      .filter((i) => {
        if (!showArchived && i.is_archived) return false;
        if (categoryFilter !== 'ALL' && i.category_id !== categoryFilter) return false;
        const st = getStockStatus(i);
        if (statusFilter !== 'ALL' && st !== statusFilter) return false;
        return (
          i.name.toLowerCase().includes(q) ||
          i.item_code.toLowerCase().includes(q) ||
          (i.description ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const av = a[sortField];
        const bv = b[sortField];
        if (typeof av === 'number' && typeof bv === 'number') {
          return sortAsc ? av - bv : bv - av;
        }
        return sortAsc
          ? String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: 'base' })
          : String(bv).localeCompare(String(av), undefined, { numeric: true, sensitivity: 'base' });
      });
  }, [items, search, categoryFilter, statusFilter, showArchived, sortField, sortAsc]);

  useEffect(() => {
    setVisibleCount(100);
  }, [search, categoryFilter, statusFilter, showArchived, sortField, sortAsc]);

  useEffect(() => {
    const el = loadMoreRef.current;
    const root = scrollContainerRef.current;
    if (!el || visibleCount >= filtered.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + 120, filtered.length));
        }
      },
      { root, rootMargin: '350px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, filtered.length]);

  const visibleItems = filtered.slice(0, visibleCount);

  const reload = async () => {
    const supabase = createClient();
    const all = await fetchAllInventoryItems<InventoryItem>(supabase);
    setItems(all);
  };

  const openCreate = () => {
    setEditing(null);
    setForm({
      item_code: '',
      name: '',
      category_id: categories.find((c) => !c.is_archived)?.id ?? '',
      description: '',
      unit: 'pcs',
      min_stock_level: 5,
      preferred_supplier_id: '',
      quantity_on_hand: 0,
      unit_cost: 0,
      location: '',
    });
    setModalOpen(true);
  };

  const openEdit = (item: InventoryItem) => {
    setEditing(item);
    setForm({
      item_code: item.item_code,
      name: item.name,
      category_id: item.category_id,
      description: item.description ?? '',
      unit: item.unit,
      min_stock_level: item.min_stock_level,
      preferred_supplier_id: item.preferred_supplier_id ?? '',
      quantity_on_hand: item.quantity_on_hand,
      unit_cost: item.unit_cost,
      location: item.location ?? '',
    });
    setModalOpen(true);
  };

  const openDetails = async (item: InventoryItem) => {
    setDetailItem(item);
    setLoadingTxns(true);
    const supabase = createClient();
    const { data } = await supabase
      .from('inventory_transactions')
      .select('*, processor:user_profiles(full_name)')
      .eq('item_id', item.id)
      .order('created_at', { ascending: false })
      .limit(40);
    setDetailTxns((data ?? []) as InventoryTransaction[]);
    setLoadingTxns(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const codeUpper = form.item_code.trim().toUpperCase();

      const dup = items.find(
        (i) => i.item_code.toUpperCase() === codeUpper && i.id !== editing?.id
      );
      if (dup) {
        throw new Error(`Item code "${codeUpper}" already exists.`);
      }

      const payload = {
        item_code: codeUpper,
        name: form.name.trim(),
        category_id: form.category_id,
        description: form.description.trim() || null,
        unit: form.unit,
        min_stock_level: Number(form.min_stock_level),
        preferred_supplier_id: form.preferred_supplier_id || null,
        unit_cost: Number(form.unit_cost),
        location: form.location.trim() || null,
      };

      if (editing) {
        const { error } = await supabase
          .from('inventory_items')
          .update(payload)
          .eq('id', editing.id);
        if (error) throw error;
        setFeedback({ type: 'success', msg: `Part "${payload.name}" updated.` });
      } else {
        const { error } = await supabase.from('inventory_items').insert({
          ...payload,
          quantity_on_hand: Math.max(0, Number(form.quantity_on_hand)),
        });
        if (error) throw error;
        setFeedback({ type: 'success', msg: `Part "${payload.name}" added.` });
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
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('inventory_items')
        .update({ is_archived: !confirmTarget.is_archived })
        .eq('id', confirmTarget.id);
      if (error) throw error;
      setFeedback({
        type: 'success',
        msg: `"${confirmTarget.name}" ${confirmTarget.is_archived ? 'restored' : 'archived'}.`,
      });
      setConfirmTarget(null);
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Action failed.' });
    } finally {
      setSaving(false);
    }
  };

  const toggleSort = (field: 'name' | 'item_code' | 'quantity_on_hand') => {
    if (sortField === field) setSortAsc(!sortAsc);
    else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        section={mode === 'inventory' ? 'Warehouse & Purchasing' : 'Fleet & Master Data'}
        titleLead={mode === 'inventory' ? 'Inventory' : 'Parts'}
        titleAccent={mode === 'inventory' ? 'Monitoring' : 'Lists'}
        subtitle={
          mode === 'inventory'
            ? 'Real-time stock levels, availability status, low-stock alerts, and item ledger.'
            : 'Master catalog of parts, item codes, units of measurement, minimum stock levels, and preferred suppliers.'
        }
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToExcel(
                  mode === 'inventory' ? 'inventory-monitoring' : 'parts-masterlist',
                  mode === 'inventory' ? 'Inventory' : 'Parts List',
                  [
                    { header: 'Item Code', key: 'item_code' },
                    { header: 'Item Name', key: 'name' },
                    { header: 'Category', key: 'category' },
                    { header: 'Unit', key: 'unit' },
                    { header: 'On Hand', key: 'quantity_on_hand' },
                    { header: 'Min Stock', key: 'min_stock_level' },
                    { header: 'Unit Cost', key: 'unit_cost' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((i) => ({
                    item_code: i.item_code,
                    name: i.name,
                    category: i.category?.name ?? '',
                    unit: i.unit,
                    quantity_on_hand: i.quantity_on_hand,
                    min_stock_level: i.min_stock_level,
                    unit_cost: i.unit_cost,
                    status: getStockStatus(i),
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
                  mode === 'inventory' ? 'inventory-monitoring' : 'parts-masterlist',
                  mode === 'inventory' ? 'Inventory Monitoring Report' : 'Parts Master List',
                  `Total records: ${filtered.length}`,
                  [
                    { header: 'Item Code', key: 'item_code' },
                    { header: 'Item Name', key: 'name' },
                    { header: 'Category', key: 'category' },
                    { header: 'Unit', key: 'unit' },
                    { header: 'On Hand', key: 'quantity_on_hand' },
                    { header: 'Min Stock', key: 'min_stock_level' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((i) => ({
                    item_code: i.item_code,
                    name: i.name,
                    category: i.category?.name ?? '',
                    unit: i.unit,
                    quantity_on_hand: i.quantity_on_hand,
                    min_stock_level: i.min_stock_level,
                    status: getStockStatus(i),
                  })),
                  'landscape'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <FileText className="h-4 w-4 text-red-400" /> PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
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

      {mode === 'inventory' && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-slate-500">
              <Package className="h-3.5 w-3.5 shrink-0" /> Active SKUs
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{summary.totalItems}</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-slate-500">
              <Boxes className="h-3.5 w-3.5 shrink-0" /> Total Units On Hand
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{formatNumber(summary.totalOnHand)}</div>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> Low Stock Items
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-900">{summary.lowStock}</div>
          </div>
          <div className="rounded-lg border border-red-200 bg-red-50/70 p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-red-800">
              <XCircle className="h-3.5 w-3.5 shrink-0" /> Out of Stock
            </div>
            <div className="mt-1 text-2xl font-bold text-red-900">{summary.outOfStock}</div>
          </div>
        </div>
      )}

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

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by item name, part number, or item code..."
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-orange-500 focus:outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
        >
          <option value="ALL">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
        >
          <option value="ALL">All Availability</option>
          <option value="In Stock">In Stock</option>
          <option value="Low Stock">Low Stock</option>
          <option value="Out of Stock">Out of Stock</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="rounded border-slate-300 text-orange-600"
          />
          Archived
        </label>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div
          ref={scrollContainerRef}
          className="table-scroll max-h-[calc(100vh-370px)] min-h-[260px] overflow-auto print:max-h-none print:overflow-visible"
        >
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort('item_code')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Code <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    Item Name <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">
                  <button type="button" onClick={() => toggleSort('quantity_on_hand')} className="inline-flex items-center gap-1 hover:text-slate-900">
                    On Hand <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3 text-right">Min Level</th>
                <th className="px-4 py-3">Unit</th>
                {mode === 'parts-list' ? (
                  <th className="px-4 py-3">Preferred Supplier</th>
                ) : (
                  <th className="px-4 py-3 text-right">Issued Total</th>
                )}
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-14 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center">
                      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-600 ring-8 ring-orange-50/60">
                        <Package className="h-7 w-7" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {items.length === 0 ? 'No Inventory Items Yet' : 'No Matching Items Found'}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {items.length === 0
                          ? 'Add your first part or supply item to begin tracking stock levels and transactions.'
                          : 'Try adjusting your search or filter criteria.'}
                      </p>
                      {isAdmin && items.length === 0 && (
                        <button
                          type="button"
                          onClick={openCreate}
                          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-orange-700"
                        >
                          <Plus className="h-4 w-4" /> Add New Part
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                visibleItems.map((item) => {
                  const stockStatus = getStockStatus(item);
                  const rowHighlight =
                    stockStatus === 'Out of Stock'
                      ? 'bg-red-50/40'
                      : stockStatus === 'Low Stock'
                      ? 'bg-amber-50/40'
                      : '';
                  return (
                    <tr key={item.id} className={`hover:bg-slate-50 ${rowHighlight}`}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                        {item.item_code}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{item.name}</div>
                        {item.description && (
                          <div className="max-w-xs truncate text-xs text-slate-500">{item.description}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{item.category?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900">
                        {formatNumber(item.quantity_on_hand)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500">
                        {formatNumber(item.min_stock_level)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{item.unit}</td>
                      {mode === 'parts-list' ? (
                        <td className="px-4 py-3 text-slate-600">
                          {item.preferred_supplier?.name ?? '—'}
                        </td>
                      ) : (
                        <td className="px-4 py-3 text-right text-slate-600">
                          {formatNumber(item.quantity_issued_total)}
                        </td>
                      )}
                      <td className="px-4 py-3">
                        {item.is_archived ? (
                          <StatusBadge status="Retired" />
                        ) : (
                          <StatusBadge status={stockStatus} />
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetails(item)}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title="View Details & History"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title="Edit"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmTarget(item)}
                                className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                                title={item.is_archived ? 'Restore' : 'Archive'}
                              >
                                {item.is_archived ? (
                                  <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Archive className="h-3.5 w-3.5 text-amber-600" />
                                )}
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
          <div ref={loadMoreRef} className="h-1 w-full" />
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          <span>
            Showing {visibleItems.length} of {filtered.length} items
          </span>
          {visibleCount < filtered.length ? (
            <button
              type="button"
              onClick={() => setVisibleCount(filtered.length)}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
            >
              Show All ({filtered.length})
            </button>
          ) : (
            <span className="font-medium text-slate-500">All records loaded</span>
          )}
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                {editing ? 'Edit Part / Inventory Item' : 'Add New Part'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Item Code *</label>
                <input
                  required
                  value={form.item_code}
                  onChange={(e) => setForm({ ...form, item_code: e.target.value })}
                  placeholder="PRT-1005"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Item Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Category *</label>
                <select
                  required
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                >
                  {categories.filter((c) => !c.is_archived || c.id === form.category_id).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Unit of Measurement *</label>
                <select
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Minimum Stock Level *</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={form.min_stock_level}
                  onChange={(e) => setForm({ ...form, min_stock_level: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Preferred Supplier</label>
                <select
                  value={form.preferred_supplier_id}
                  onChange={(e) => setForm({ ...form, preferred_supplier_id: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                >
                  <option value="">None</option>
                  {suppliers.filter((s) => !s.is_archived).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              {!editing && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Initial Quantity</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.quantity_on_hand}
                    onChange={(e) => setForm({ ...form, quantity_on_hand: Number(e.target.value) })}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Reference Unit Cost (PHP)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.unit_cost}
                  onChange={(e) => setForm({ ...form, unit_cost: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Warehouse Rack / Location</label>
                <input
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="Rack A-01"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
                  {saving ? 'Saving...' : 'Save Part'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Item Details & Transaction History Modal */}
      {detailItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <div className="font-mono text-xs font-semibold text-orange-600">{detailItem.item_code}</div>
                <h2 className="text-lg font-bold text-slate-900">{detailItem.name}</h2>
              </div>
              <button type="button" onClick={() => setDetailItem(null)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-4">
                <div>
                  <div className="text-xs text-slate-500">On Hand</div>
                  <div className="font-bold text-slate-900">{formatNumber(detailItem.quantity_on_hand)} {detailItem.unit}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Min Stock</div>
                  <div className="font-semibold text-slate-800">{formatNumber(detailItem.min_stock_level)} {detailItem.unit}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Unit Cost</div>
                  <div className="font-semibold text-slate-800">{formatCurrency(detailItem.unit_cost)}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Location</div>
                  <div className="font-semibold text-slate-800">{detailItem.location || '—'}</div>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold text-slate-800">Transaction History</h3>
                {loadingTxns ? (
                  <p className="py-4 text-sm text-slate-500">Loading transaction history...</p>
                ) : detailTxns.length === 0 ? (
                  <p className="py-4 text-sm text-slate-500">No recorded stock movements yet.</p>
                ) : (
                  <div className="overflow-x-auto rounded border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Txn #</th>
                          <th className="px-3 py-2">Type</th>
                          <th className="px-3 py-2">Ref #</th>
                          <th className="px-3 py-2 text-right">Change</th>
                          <th className="px-3 py-2 text-right">New Qty</th>
                          <th className="px-3 py-2">By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {detailTxns.map((t) => (
                          <tr key={t.id}>
                            <td className="px-3 py-2">{formatDate(t.transaction_date)}</td>
                            <td className="px-3 py-2 font-mono">{t.transaction_no}</td>
                            <td className="px-3 py-2">{t.transaction_type}</td>
                            <td className="px-3 py-2 font-mono">{t.reference_no}</td>
                            <td className={`px-3 py-2 text-right font-semibold ${t.quantity_change >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                              {t.quantity_change >= 0 ? `+${t.quantity_change}` : t.quantity_change}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold">{t.new_quantity}</td>
                            <td className="px-3 py-2">{t.processor?.full_name ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={confirmTarget?.is_archived ? 'Restore Part' : 'Archive Part'}
        message={
          confirmTarget?.is_archived
            ? `Restore "${confirmTarget?.name}" to active catalog?`
            : `Archive "${confirmTarget?.name}"? Transaction history will be preserved.`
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
