'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Plus,
  Search,
  Eye,
  CheckCircle2,
  XCircle,
  Printer,
  Trash2,
  ShoppingCart,
  ArrowDownToLine,
  X,
  FileSpreadsheet,
  FileText,
  Clock,
  PackageCheck,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { InventoryItem, PurchaseOrder, PurchaseOrderStatus, Supplier, UserRole } from '@/lib/types';
import { formatCurrency, formatDate } from '@/lib/utils';
import { exportToExcel, exportToPdf, printReport } from '@/lib/export';
import { StatusBadge } from './StatusBadge';
import {
  FormModal,
  FormSection,
  FORM_CANCEL_BTN_CLS,
  FORM_FOOTER_CLS,
  FORM_INPUT_CLS,
  FORM_LABEL_CLS,
  FORM_SUBMIT_BTN_CLS,
} from './FormModal';
import { ConfirmDialog } from './ConfirmDialog';
import { PageHeader } from './PageHeader';

interface DraftLine {
  item_id: string;
  description: string;
  quantity_ordered: number;
  unit_cost: number;
}

export function PurchaseOrdersClient({
  initialOrders,
  suppliers,
  items,
  userRole,
  userId,
}: {
  initialOrders: PurchaseOrder[];
  suppliers: Supplier[];
  items: InventoryItem[];
  userRole: UserRole;
  userId: string;
}) {
  const canCreate = userRole === 'admin' || userRole === 'staff';
  const isAdmin = userRole === 'admin';

  const [orders, setOrders] = useState<PurchaseOrder[]>(initialOrders);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [createOpen, setCreateOpen] = useState(false);
  const [viewOrder, setViewOrder] = useState<PurchaseOrder | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const [confirmAction, setConfirmAction] = useState<{
    order: PurchaseOrder;
    action: 'approve' | 'cancel' | 'submit';
  } | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().slice(0, 10));
  const [expectedDate, setExpectedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitImmediately, setSubmitImmediately] = useState(true);
  const [lines, setLines] = useState<DraftLine[]>([
    { item_id: items[0]?.id ?? '', description: '', quantity_ordered: 1, unit_cost: items[0]?.unit_cost ?? 0 },
  ]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return orders.filter((po) => {
      if (statusFilter !== 'ALL' && po.status !== statusFilter) return false;
      return (
        po.po_number.toLowerCase().includes(q) ||
        (po.supplier?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const poStats = useMemo(() => {
    const total = orders.length;
    const pending = orders.filter((o) => o.status === 'Draft' || o.status === 'Pending Approval').length;
    const approved = orders.filter((o) => o.status === 'Approved' || o.status === 'Partially Received').length;
    const received = orders.filter((o) => o.status === 'Fully Received').length;
    return { total, pending, approved, received };
  }, [orders]);

  const draftSubtotal = useMemo(
    () => lines.reduce((acc, l) => acc + Number(l.quantity_ordered || 0) * Number(l.unit_cost || 0), 0),
    [lines]
  );

  const reload = async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('purchase_orders')
      .select('*, supplier:suppliers(id, code, name, contact_person, phone, address), items:purchase_order_items(*, item:inventory_items(id, item_code, name, unit))')
      .order('created_at', { ascending: false });
    setOrders((data ?? []) as PurchaseOrder[]);
  };

  const addLine = () => {
    const first = items[0];
    setLines([
      ...lines,
      { item_id: first?.id ?? '', description: '', quantity_ordered: 1, unit_cost: first?.unit_cost ?? 0 },
    ]);
  };

  const updateLine = (idx: number, patch: Partial<DraftLine>) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const next = { ...l, ...patch };
        if (patch.item_id) {
          const found = items.find((it) => it.id === patch.item_id);
          if (found) next.unit_cost = found.unit_cost;
        }
        return next;
      })
    );
  };

  const handleCreatePO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId || lines.length === 0) return;
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { data: poNumber, error: refErr } = await supabase.rpc('generate_ref_no', {
        p_prefix: 'PO',
        p_seq_name: 'po_number_seq',
      });
      if (refErr) throw refErr;

      const status: PurchaseOrderStatus = submitImmediately ? 'Pending Approval' : 'Draft';
      const { data: po, error: poErr } = await supabase
        .from('purchase_orders')
        .insert({
          po_number: poNumber,
          supplier_id: supplierId,
          order_date: orderDate,
          expected_delivery_date: expectedDate || null,
          status,
          subtotal: draftSubtotal,
          tax_amount: 0,
          total_amount: draftSubtotal,
          notes: notes.trim() || null,
          created_by: userId,
        })
        .select()
        .single();
      if (poErr) throw poErr;

      const lineRows = lines.map((l) => ({
        purchase_order_id: po.id,
        item_id: l.item_id,
        description: l.description.trim() || null,
        quantity_ordered: Number(l.quantity_ordered),
        unit_cost: Number(l.unit_cost),
      }));

      const { error: lineErr } = await supabase.from('purchase_order_items').insert(lineRows);
      if (lineErr) throw lineErr;

      await supabase.from('activity_logs').insert({
        user_id: userId,
        action: 'PO_CREATED',
        module: 'Purchase Orders',
        entity_type: 'purchase_orders',
        entity_id: po.id,
        reference_no: poNumber,
        new_values: { total_amount: draftSubtotal, status },
      });

      setFeedback({ type: 'success', msg: `Purchase Order ${poNumber} created (${status}).` });
      setCreateOpen(false);
      setNotes('');
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed to create PO.' });
    } finally {
      setSaving(false);
    }
  };

  const executeStatusAction = async () => {
    if (!confirmAction) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { order, action } = confirmAction;
      if (action === 'approve') {
        const { error } = await supabase
          .from('purchase_orders')
          .update({ status: 'Approved', approved_by: userId, approved_at: new Date().toISOString() })
          .eq('id', order.id);
        if (error) throw error;
        await supabase.from('activity_logs').insert({
          user_id: userId,
          action: 'PO_APPROVED',
          module: 'Purchase Orders',
          entity_type: 'purchase_orders',
          entity_id: order.id,
          reference_no: order.po_number,
        });
        setFeedback({ type: 'success', msg: `${order.po_number} approved.` });
      } else if (action === 'submit') {
        const { error } = await supabase
          .from('purchase_orders')
          .update({ status: 'Pending Approval' })
          .eq('id', order.id);
        if (error) throw error;
        setFeedback({ type: 'success', msg: `${order.po_number} submitted for approval.` });
      } else if (action === 'cancel') {
        const { error } = await supabase
          .from('purchase_orders')
          .update({
            status: 'Cancelled',
            cancelled_by: userId,
            cancelled_at: new Date().toISOString(),
            cancel_reason: cancelReason.trim() || null,
          })
          .eq('id', order.id);
        if (error) throw error;
        await supabase.from('activity_logs').insert({
          user_id: userId,
          action: 'PO_CANCELLED',
          module: 'Purchase Orders',
          entity_type: 'purchase_orders',
          entity_id: order.id,
          reference_no: order.po_number,
          remarks: cancelReason,
        });
        setFeedback({ type: 'success', msg: `${order.po_number} cancelled.` });
      }
      setConfirmAction(null);
      setCancelReason('');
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
        section="Warehouse & Purchasing"
        titleLead="Purchase"
        titleAccent="Orders"
        subtitle="Create, approve, track outstanding orders, and link deliveries to Parts In."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToExcel(
                  'Purchase Orders',
                  'Purchase Orders',
                  [
                    { header: 'PO Number', key: 'po_number' },
                    { header: 'Supplier', key: 'supplier' },
                    { header: 'Order Date', key: 'order_date' },
                    { header: 'Expected Delivery', key: 'expected_delivery_date' },
                    { header: 'Total Amount', key: 'total_amount' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((o) => ({
                    po_number: o.po_number,
                    supplier: o.supplier?.name ?? '',
                    order_date: o.order_date,
                    expected_delivery_date: o.expected_delivery_date ?? '',
                    total_amount: o.total_amount,
                    status: o.status,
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
                  'Purchase Orders',
                  'Purchase Orders Report',
                  `Total orders: ${filtered.length}`,
                  [
                    { header: 'PO Number', key: 'po_number' },
                    { header: 'Supplier', key: 'supplier' },
                    { header: 'Order Date', key: 'order_date' },
                    { header: 'Total Amount', key: 'total_amount' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((o) => ({
                    po_number: o.po_number,
                    supplier: o.supplier?.name ?? '',
                    order_date: o.order_date,
                    total_amount: o.total_amount,
                    status: o.status,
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
                  'Purchase Orders',
                  `Total orders: ${filtered.length}`,
                  [
                    { header: 'PO Number', key: 'po_number' },
                    { header: 'Supplier', key: 'supplier' },
                    { header: 'Order Date', key: 'order_date' },
                    { header: 'Expected Delivery', key: 'expected_delivery_date' },
                    { header: 'Total Amount', key: 'total_amount' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((o) => ({
                    po_number: o.po_number,
                    supplier: o.supplier?.name ?? '',
                    order_date: o.order_date,
                    expected_delivery_date: o.expected_delivery_date ?? '',
                    total_amount: o.total_amount,
                    status: o.status,
                  })),
                  'portrait'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Printer className="h-4 w-4" /> Print
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
              >
                <Plus className="h-4 w-4" />
                Add New
              </button>
            )}
          </>
        }
      />

      {/* Summary Statistics */}
      <div className="no-print grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <ShoppingCart className="h-3.5 w-3.5 shrink-0" /> Total Purchase Orders
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{poStats.total}</div>
        </div>
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-800">
            <Clock className="h-3.5 w-3.5 shrink-0" /> Pending / Draft
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-900">{poStats.pending}</div>
        </div>
        <div className="rounded-xl border border-orange-200/80 bg-orange-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-orange-800">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Approved / In Progress
          </div>
          <div className="mt-1 text-2xl font-bold text-orange-900">{poStats.approved}</div>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
            <PackageCheck className="h-3.5 w-3.5 shrink-0" /> Fully Received
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-900">{poStats.received}</div>
        </div>
      </div>

      {feedback && (
        <div
          className={`no-print rounded-md border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="no-print flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by PO # or supplier..."
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-orange-500 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
        >
          <option value="ALL">All Statuses</option>
          <option value="Draft">Draft</option>
          <option value="Pending Approval">Pending Approval</option>
          <option value="Approved">Approved</option>
          <option value="Partially Received">Partially Received</option>
          <option value="Fully Received">Fully Received</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      <div className="no-print overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-scroll max-h-[calc(100vh-370px)] min-h-[240px] overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3">PO Number</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Order Date</th>
                <th className="px-4 py-3">Expected Delivery</th>
                <th className="px-4 py-3 text-right">Total Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-14 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center">
                      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-600 ring-8 ring-orange-50/60">
                        <ShoppingCart className="h-7 w-7" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">No Purchase Orders Found</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {orders.length === 0
                          ? 'Create your first purchase order to track supplier orders and incoming deliveries.'
                          : 'Try adjusting your search or status filter.'}
                      </p>
                      {canCreate && orders.length === 0 && (
                        <button
                          type="button"
                          onClick={() => setCreateOpen(true)}
                          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-orange-700"
                        >
                          <Plus className="h-4 w-4" /> Add New Purchase Order
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                paginated.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">
                      {po.po_number}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {po.supplier?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(po.order_date)}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(po.expected_delivery_date)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      {formatCurrency(po.total_amount)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={po.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewOrder(po)}
                          className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                          title="View / Print PO"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {isAdmin && po.status === 'Pending Approval' && (
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ order: po, action: 'approve' })}
                            className="rounded border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                            title="Approve PO"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canCreate && (po.status === 'Approved' || po.status === 'Partially Received') && (
                          <Link
                            href={`/parts-in?po_id=${po.id}`}
                            className="inline-flex items-center gap-1 rounded border border-orange-200 bg-orange-50 px-2 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-100"
                            title="Receive Items in Parts In"
                          >
                            <ArrowDownToLine className="h-3 w-3" /> Receive
                          </Link>
                        )}
                        {isAdmin && ['Draft', 'Pending Approval', 'Approved'].includes(po.status) && (
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ order: po, action: 'cancel' })}
                            className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                            title="Cancel PO"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="no-print flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length} orders
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(safePage - 1)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(safePage + 1)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create PO Modal */}
      <FormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        icon={<ShoppingCart className="h-6 w-6" />}
        eyebrow="Procurement • Purchase Order"
        titleLead="Create"
        titleAccent="Purchase Order"
        subtitle="Select a supplier, set expected delivery dates, and add line items for procurement."
        maxWidth="3xl"
      >
        <form onSubmit={handleCreatePO}>
          <div className="space-y-4 p-6">
            <FormSection
              title="Supplier & Schedule"
              icon={<Clock className="h-3.5 w-3.5" />}
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className={FORM_LABEL_CLS}>Supplier *</label>
                  <select
                    required
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className={FORM_INPUT_CLS}
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Order Date *</label>
                  <input
                    type="date"
                    required
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Expected Delivery</label>
                  <input
                    type="date"
                    value={expectedDate}
                    onChange={(e) => setExpectedDate(e.target.value)}
                    className={FORM_INPUT_CLS}
                  />
                </div>
              </div>
            </FormSection>

            <FormSection
              title="Order Items"
              icon={<PackageCheck className="h-3.5 w-3.5" />}
              action={
                <button
                  type="button"
                  onClick={addLine}
                  className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-white px-2.5 py-1 text-xs font-semibold text-orange-700 transition hover:bg-orange-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Item
                </button>
              }
            >
              <div className="space-y-2.5">
                {lines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2 rounded-lg border border-slate-200/80 bg-white p-2.5">
                    <div className="col-span-12 sm:col-span-5">
                      <select
                        value={line.item_id}
                        onChange={(e) => updateLine(idx, { item_id: e.target.value })}
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                      >
                        {items.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.item_code} — {it.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-6 sm:col-span-2">
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        value={line.quantity_ordered}
                        onChange={(e) => updateLine(idx, { quantity_ordered: Number(e.target.value) })}
                        placeholder="Qty"
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right text-xs text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                      />
                    </div>
                    <div className="col-span-6 sm:col-span-2">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={line.unit_cost}
                        onChange={(e) => updateLine(idx, { unit_cost: Number(e.target.value) })}
                        placeholder="Cost"
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right text-xs text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                      />
                    </div>
                    <div className="col-span-10 text-right text-xs font-bold text-slate-800 sm:col-span-2">
                      {formatCurrency(line.quantity_ordered * line.unit_cost)}
                    </div>
                    <div className="col-span-2 text-right sm:col-span-1">
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                          className="rounded p-1.5 text-red-500 transition hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Amount</span>
                <span className="rounded-lg bg-orange-50 px-3 py-1 text-sm font-bold text-orange-700">
                  {formatCurrency(draftSubtotal)}
                </span>
              </div>
            </FormSection>

            <FormSection title="Notes & Approval" icon={<FileText className="h-3.5 w-3.5" />}>
              <div className="space-y-3">
                <div>
                  <label className={FORM_LABEL_CLS}>Notes / Terms</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Payment terms, delivery instructions, or special notes..."
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={submitImmediately}
                    onChange={(e) => setSubmitImmediately(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                  />
                  Submit immediately for Administrator approval (otherwise save as Draft)
                </label>
              </div>
            </FormSection>
          </div>

          <div className={FORM_FOOTER_CLS}>
            <button type="button" onClick={() => setCreateOpen(false)} className={FORM_CANCEL_BTN_CLS}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={FORM_SUBMIT_BTN_CLS}>
              <ShoppingCart className="h-4 w-4" />
              {saving ? 'Creating...' : 'Create Purchase Order'}
            </button>
          </div>
        </form>
      </FormModal>

      {/* Printable PO Document View */}
      {viewOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px] print:static print:bg-white print:p-0">
          <div className="print-container max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl print:max-h-none print:w-full print:rounded-none print:border-0 print:shadow-none">
            <div className="no-print relative flex items-center justify-between gap-4 border-b border-slate-800 bg-gradient-to-r from-[#14171c] via-[#1b1f26] to-[#232830] px-6 py-4 text-white">
              <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-amber-400 via-orange-500 to-orange-600" />
              <div className="flex items-center gap-3.5 pl-1">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-gradient-to-br from-orange-500/25 via-amber-500/15 to-orange-600/25 text-orange-400">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-amber-400/95">
                    Procurement • Document Preview
                  </div>
                  <h2 className="bg-gradient-to-r from-white via-[#fdba74] to-[#f97316] bg-clip-text text-lg font-bold tracking-tight text-transparent">
                    Purchase Order Document
                  </h2>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!viewOrder) return;
                    printReport(
                      `Purchase Order — ${viewOrder.po_number}`,
                      `Supplier: ${viewOrder.supplier?.name ?? '—'} • Order Date: ${formatDate(viewOrder.order_date)} • Status: ${viewOrder.status}`,
                      [
                        { header: 'Item Code', key: 'item_code' },
                        { header: 'Part Description', key: 'name' },
                        { header: 'Qty Ordered', key: 'qty' },
                        { header: 'Unit Cost', key: 'unit_cost' },
                        { header: 'Subtotal', key: 'subtotal' },
                      ],
                      (viewOrder.items ?? []).map((it) => ({
                        item_code: it.item?.item_code ?? '',
                        name: it.item?.name ?? '',
                        qty: `${it.quantity_ordered} ${it.item?.unit ?? ''}`.trim(),
                        unit_cost: it.unit_cost,
                        subtotal: it.subtotal,
                      })),
                      'portrait'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-600 to-orange-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:from-orange-500 hover:to-amber-500"
                >
                  <Printer className="h-3.5 w-3.5" /> Print PO
                </button>
                <button type="button" onClick={() => setViewOrder(null)} className="rounded-lg border border-slate-700/80 bg-slate-800/70 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="p-6 print:p-0">

            <div className="space-y-6">
              <div className="flex items-start justify-between border-b border-slate-300 pb-4">
                <div className="flex items-center gap-3">
                  <img
                    src="/images/boss-logo.png"
                    alt="BossTradingSystem Logo"
                    className="h-12 w-16 shrink-0 object-contain"
                  />
                  <div>
                    <h3 className="text-xl font-bold text-slate-900">PURCHASE ORDER</h3>
                    <p className="text-xs text-slate-500">BossTradingSystem — Heavy Equipment &amp; Fleet Operations</p>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-lg font-bold text-slate-900">{viewOrder.po_number}</div>
                  <StatusBadge status={viewOrder.status} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs font-semibold uppercase text-slate-500">Supplier</div>
                  <div className="font-bold text-slate-900">{viewOrder.supplier?.name}</div>
                  <div className="text-xs text-slate-600">{viewOrder.supplier?.address}</div>
                  <div className="text-xs text-slate-600">{viewOrder.supplier?.phone}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-600">Order Date: <strong>{formatDate(viewOrder.order_date)}</strong></div>
                  <div className="text-xs text-slate-600">Expected Delivery: <strong>{formatDate(viewOrder.expected_delivery_date)}</strong></div>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300 text-left text-xs">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="border border-slate-300 px-3 py-2">Code</th>
                    <th className="border border-slate-300 px-3 py-2">Part / Item</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Ordered</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Received</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Unit Cost</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {(viewOrder.items ?? []).map((it) => (
                    <tr key={it.id}>
                      <td className="border border-slate-300 px-3 py-2 font-mono">{it.item?.item_code}</td>
                      <td className="border border-slate-300 px-3 py-2">{it.item?.name}</td>
                      <td className="border border-slate-300 px-3 py-2 text-right">
                        {it.quantity_ordered} {it.item?.unit}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-right">{it.quantity_received}</td>
                      <td className="border border-slate-300 px-3 py-2 text-right">{formatCurrency(it.unit_cost)}</td>
                      <td className="border border-slate-300 px-3 py-2 text-right font-semibold">{formatCurrency(it.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-between text-sm">
                <div className="text-xs text-slate-600">Notes: {viewOrder.notes || '—'}</div>
                <div className="text-right font-bold text-slate-900">
                  Total Amount: {formatCurrency(viewOrder.total_amount)}
                </div>
              </div>
            </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.action === 'approve'
            ? 'Approve Purchase Order'
            : confirmAction?.action === 'cancel'
            ? 'Cancel Purchase Order'
            : 'Submit Purchase Order'
        }
        message={
          confirmAction?.action === 'approve'
            ? `Approve ${confirmAction.order.po_number} for ${formatCurrency(confirmAction.order.total_amount)}?`
            : `Cancel ${confirmAction?.order.po_number}? Cancelled orders cannot be received.`
        }
        confirmLabel={confirmAction?.action === 'approve' ? 'Approve PO' : 'Cancel PO'}
        variant={confirmAction?.action === 'cancel' ? 'danger' : 'primary'}
        loading={saving}
        reasonRequired={confirmAction?.action === 'cancel'}
        reason={cancelReason}
        onReasonChange={confirmAction?.action === 'cancel' ? setCancelReason : undefined}
        onConfirm={executeStatusAction}
        onCancel={() => {
          setConfirmAction(null);
          setCancelReason('');
        }}
      />
    </div>
  );
}
