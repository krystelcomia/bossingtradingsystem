'use client';

import { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Search,
  Printer,
  RotateCcw,
  ArrowDownToLine,
  Trash2,
  X,
  Upload,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  Link2,
  Boxes,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type {
  InventoryItem,
  PartsInRecord,
  PurchaseOrder,
  Supplier,
  UserRole,
} from '@/lib/types';
import { formatCurrency, formatDate } from '@/lib/utils';
import { exportToExcel, exportToPdf } from '@/lib/export';
import { StatusBadge } from './StatusBadge';
import { ConfirmDialog } from './ConfirmDialog';
import { PageHeader } from './PageHeader';

interface InLine {
  item_id: string;
  po_item_id: string | null;
  max_qty?: number;
  quantity: number;
  unit_cost: number;
  remarks: string;
}

export function PartsInClient({
  initialRecords,
  openPOs,
  items,
  suppliers,
  userRole,
  initialPoId,
}: {
  initialRecords: PartsInRecord[];
  openPOs: PurchaseOrder[];
  items: InventoryItem[];
  suppliers: Supplier[];
  userRole: UserRole;
  initialPoId: string;
}) {
  const canCreate = userRole === 'admin' || userRole === 'staff';
  const isAdmin = userRole === 'admin';

  const [records, setRecords] = useState<PartsInRecord[]>(initialRecords);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [modalOpen, setModalOpen] = useState(Boolean(initialPoId));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [reverseTarget, setReverseTarget] = useState<PartsInRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const [sourceType, setSourceType] = useState<'Purchase Order' | 'Direct Purchase' | 'Return' | 'Adjustment'>(
    initialPoId ? 'Purchase Order' : 'Purchase Order'
  );
  const [poId, setPoId] = useState(initialPoId);
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [receivedDate, setReceivedDate] = useState(new Date().toISOString().slice(0, 10));
  const [drNo, setDrNo] = useState('');
  const [remarks, setRemarks] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [lines, setLines] = useState<InLine[]>([
    { item_id: items[0]?.id ?? '', po_item_id: null, quantity: 1, unit_cost: items[0]?.unit_cost ?? 0, remarks: '' },
  ]);

  useEffect(() => {
    if (!poId) return;
    const po = openPOs.find((p) => p.id === poId);
    if (!po) return;
    setSupplierId(po.supplier_id);
    setSupplierName(po.supplier?.name ?? '');
    const remaining = (po.items ?? [])
      .filter((l) => Number(l.quantity_ordered) > Number(l.quantity_received))
      .map((l) => ({
        item_id: l.item_id,
        po_item_id: l.id,
        max_qty: Number(l.quantity_ordered) - Number(l.quantity_received),
        quantity: Number(l.quantity_ordered) - Number(l.quantity_received),
        unit_cost: Number(l.unit_cost),
        remarks: '',
      }));
    if (remaining.length > 0) setLines(remaining);
  }, [poId, openPOs]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return records.filter(
      (r) =>
        r.reference_no.toLowerCase().includes(q) ||
        (r.supplier_name ?? '').toLowerCase().includes(q) ||
        (r.delivery_receipt_no ?? '').toLowerCase().includes(q) ||
        (r.purchase_order?.po_number ?? '').toLowerCase().includes(q)
    );
  }, [records, search]);

  const partsInStats = useMemo(() => {
    const total = records.length;
    const confirmed = records.filter((r) => r.status === 'Confirmed').length;
    const poLinked = records.filter((r) => Boolean(r.po_id)).length;
    const totalUnits = records
      .filter((r) => r.status === 'Confirmed')
      .reduce((acc, r) => acc + (r.items ?? []).reduce((s, it) => s + Number(it.quantity), 0), 0);
    return { total, confirmed, poLinked, totalUnits };
  }, [records]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const reload = async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('parts_in')
      .select('*, purchase_order:purchase_orders(po_number), processor:user_profiles!parts_in_processed_by_fkey(full_name), items:parts_in_items(*, item:inventory_items(item_code, name, unit, category:categories(name)))')
      .order('created_at', { ascending: false })
      .limit(100);
    setRecords((data ?? []) as PartsInRecord[]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) return;
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const chosenSupplier = suppliers.find((s) => s.id === supplierId);

      const { data: result, error } = await supabase.rpc('process_parts_in', {
        p_po_id: sourceType === 'Purchase Order' && poId ? poId : null,
        p_supplier_id: supplierId || null,
        p_supplier_name: supplierName || chosenSupplier?.name || null,
        p_received_date: receivedDate,
        p_source_type: sourceType,
        p_delivery_receipt_no: drNo.trim() || null,
        p_remarks: remarks.trim() || null,
        p_idempotency_key: idempotencyKey,
        p_items: lines.map((l) => ({
          item_id: l.item_id,
          po_item_id: l.po_item_id,
          quantity: Number(l.quantity),
          unit_cost: Number(l.unit_cost),
          remarks: l.remarks.trim() || null,
        })),
      });

      if (error) throw error;

      if (receiptFile && result?.id) {
        const path = `parts-in/${result.id}/${Date.now()}-${receiptFile.name}`;
        const { error: upErr } = await supabase.storage.from('attachments').upload(path, receiptFile);
        if (!upErr) {
          await supabase.from('attachments').insert({
            entity_type: 'parts_in',
            entity_id: result.id,
            file_name: receiptFile.name,
            file_path: path,
            file_size: receiptFile.size,
            mime_type: receiptFile.type,
          });
        }
      }

      setFeedback({
        type: 'success',
        msg: result?.duplicate
          ? 'Duplicate submission prevented — transaction already recorded.'
          : `Parts In ${result?.reference_no} confirmed and inventory updated.`,
      });
      setModalOpen(false);
      setIdempotencyKey(crypto.randomUUID());
      setDrNo('');
      setRemarks('');
      setReceiptFile(null);
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Parts In failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReverse = async () => {
    if (!reverseTarget) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('reverse_parts_in', {
        p_parts_in_id: reverseTarget.id,
        p_reason: reverseReason.trim(),
      });
      if (error) throw error;
      setFeedback({ type: 'success', msg: `Parts In ${reverseTarget.reference_no} reversed.` });
      setReverseTarget(null);
      setReverseReason('');
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Reversal failed.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        section="Warehouse & Purchasing"
        titleLead="Parts"
        titleAccent="In"
        subtitle="Receive purchased or returned parts and automatically update warehouse inventory."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToExcel(
                  'parts-in-report',
                  'Parts In',
                  [
                    { header: 'Reference #', key: 'reference_no' },
                    { header: 'Date Received', key: 'received_date' },
                    { header: 'Source', key: 'source_type' },
                    { header: 'PO #', key: 'po_number' },
                    { header: 'Supplier', key: 'supplier_name' },
                    { header: 'DR #', key: 'delivery_receipt_no' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((r) => ({
                    reference_no: r.reference_no,
                    received_date: r.received_date,
                    source_type: r.source_type,
                    po_number: r.purchase_order?.po_number ?? '',
                    supplier_name: r.supplier_name ?? '',
                    delivery_receipt_no: r.delivery_receipt_no ?? '',
                    status: r.status,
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
                  'parts-in-report',
                  'Parts In Report',
                  `Total records: ${filtered.length}`,
                  [
                    { header: 'Reference #', key: 'reference_no' },
                    { header: 'Date', key: 'received_date' },
                    { header: 'Source', key: 'source_type' },
                    { header: 'Supplier', key: 'supplier_name' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((r) => ({
                    reference_no: r.reference_no,
                    received_date: r.received_date,
                    source_type: r.source_type,
                    supplier_name: r.supplier_name ?? '',
                    status: r.status,
                  }))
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
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setIdempotencyKey(crypto.randomUUID());
                  setModalOpen(true);
                }}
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
            <ArrowDownToLine className="h-3.5 w-3.5 shrink-0" /> Total Receipts
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{partsInStats.total}</div>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Confirmed
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-900">{partsInStats.confirmed}</div>
        </div>
        <div className="rounded-xl border border-orange-200/80 bg-orange-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-orange-800">
            <Link2 className="h-3.5 w-3.5 shrink-0" /> PO Linked
          </div>
          <div className="mt-1 text-2xl font-bold text-orange-900">{partsInStats.poLinked}</div>
        </div>
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Boxes className="h-3.5 w-3.5 shrink-0" /> Units Received
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">+{partsInStats.totalUnits}</div>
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

      <div className="no-print rounded-lg border border-slate-200 bg-white p-4">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by PIN #, PO #, DR #, or supplier..."
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-orange-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="print-container overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="hidden items-center gap-3 border-b border-slate-300 p-4 print:flex">
          <img
            src="/images/boss-logo.png"
            alt="BOSS TRADING - Inventory & Fleet Ops"
            className="h-12 w-auto shrink-0 object-contain"
          />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-orange-600">BossTradingSystem</div>
            <h2 className="text-lg font-bold">Parts In (Incoming Stock) Report</h2>
          </div>
        </div>
        <div className="table-scroll max-h-[calc(100vh-370px)] min-h-[240px] overflow-auto print:max-h-none print:overflow-visible">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3">Reference #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Source / PO #</th>
                <th className="px-4 py-3">Supplier / DR #</th>
                <th className="px-4 py-3">Items Received</th>
                <th className="px-4 py-3">Processed By</th>
                <th className="px-4 py-3">Status</th>
                {isAdmin && <th className="no-print px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="px-4 py-14 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center">
                      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-600 ring-8 ring-orange-50/60">
                        <ArrowDownToLine className="h-7 w-7" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">No Parts In Records Found</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {records.length === 0
                          ? 'Record incoming parts from purchase orders, direct purchases, or returns to update inventory.'
                          : 'Try adjusting your search query.'}
                      </p>
                      {canCreate && records.length === 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setIdempotencyKey(crypto.randomUUID());
                            setModalOpen(true);
                          }}
                          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-orange-700"
                        >
                          <Plus className="h-4 w-4" /> Add New Parts In
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                paginated.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">
                      {rec.reference_no}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(rec.received_date)}</td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-slate-800">{rec.source_type}</div>
                      {rec.purchase_order?.po_number && (
                        <div className="font-mono text-orange-700">{rec.purchase_order.po_number}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="text-slate-800">{rec.supplier_name || '—'}</div>
                      {rec.delivery_receipt_no && (
                        <div className="text-slate-500">DR: {rec.delivery_receipt_no}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {(rec.items ?? []).map((it) => (
                        <div key={it.id} className="text-slate-700">
                          <span className="font-semibold">+{it.quantity} {it.item?.unit}</span>{' '}
                          {it.item?.name}{' '}
                          <span className="text-slate-400">({formatCurrency(it.unit_cost)})</span>
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {rec.processor?.full_name ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={rec.status} />
                    </td>
                    {isAdmin && (
                      <td className="no-print px-4 py-3 text-right">
                        {rec.status === 'Confirmed' && (
                          <button
                            type="button"
                            onClick={() => setReverseTarget(rec)}
                            className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                          >
                            <RotateCcw className="h-3 w-3" /> Reverse
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="no-print flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length} records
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

      {/* Record Parts In Modal */}
      {modalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">Record Parts In</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Source Type *</label>
                  <select
                    value={sourceType}
                    onChange={(e) => setSourceType(e.target.value as typeof sourceType)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="Purchase Order">Purchase Order</option>
                    <option value="Direct Purchase">Direct Purchase</option>
                    <option value="Return">Return to Warehouse</option>
                    <option value="Adjustment">Stock Adjustment</option>
                  </select>
                </div>
                {sourceType === 'Purchase Order' ? (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Linked Purchase Order</label>
                    <select
                      value={poId}
                      onChange={(e) => setPoId(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="">Select Approved PO...</option>
                      {openPOs.map((po) => (
                        <option key={po.id} value={po.id}>
                          {po.po_number} — {po.supplier?.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Supplier</label>
                    <select
                      value={supplierId}
                      onChange={(e) => setSupplierId(e.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="">Select Supplier...</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Date Received *</label>
                  <input
                    type="date"
                    required
                    value={receivedDate}
                    onChange={(e) => setReceivedDate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Delivery Receipt / Ref #</label>
                  <input
                    value={drNo}
                    onChange={(e) => setDrNo(e.target.value)}
                    placeholder="DR-2026-0091"
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Supporting Document (Receipt / Invoice)
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50">
                    <Upload className="h-4 w-4 text-slate-400" />
                    <span className="truncate">{receiptFile ? receiptFile.name : 'Attach PDF or image...'}</span>
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      className="hidden"
                      onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase text-slate-600">Items Received</span>
                  <button
                    type="button"
                    onClick={() =>
                      setLines([
                        ...lines,
                        { item_id: items[0]?.id ?? '', po_item_id: null, quantity: 1, unit_cost: items[0]?.unit_cost ?? 0, remarks: '' },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Item
                  </button>
                </div>

                <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                  {lines.map((line, idx) => (
                    <div key={idx} className="grid grid-cols-12 items-center gap-2">
                      <div className="col-span-5">
                        <select
                          value={line.item_id}
                          disabled={Boolean(line.po_item_id)}
                          onChange={(e) => {
                            const found = items.find((i) => i.id === e.target.value);
                            setLines(lines.map((l, i) => (i === idx ? { ...l, item_id: e.target.value, unit_cost: found?.unit_cost ?? 0 } : l)));
                          }}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs disabled:bg-slate-100"
                        >
                          {items.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.item_code} — {it.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          min={0.01}
                          max={line.max_qty}
                          step="0.01"
                          value={line.quantity}
                          onChange={(e) =>
                            setLines(lines.map((l, i) => (i === idx ? { ...l, quantity: Number(e.target.value) } : l)))
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-right"
                        />
                        {line.max_qty !== undefined && (
                          <div className="text-[10px] text-slate-500 text-right">Max PO rem: {line.max_qty}</div>
                        )}
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={line.unit_cost}
                          onChange={(e) =>
                            setLines(lines.map((l, i) => (i === idx ? { ...l, unit_cost: Number(e.target.value) } : l)))
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs text-right"
                        />
                      </div>
                      <div className="col-span-1 text-right">
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                            className="text-red-500 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Remarks</label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">
                  {saving ? 'Confirming...' : 'Confirm Parts In'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(reverseTarget)}
        title="Reverse Parts In Transaction"
        message={`Reverse ${reverseTarget?.reference_no}? This will deduct the received quantities back out of inventory and log the reversal.`}
        confirmLabel="Reverse Transaction"
        variant="danger"
        loading={saving}
        reasonRequired
        reason={reverseReason}
        onReasonChange={setReverseReason}
        onConfirm={handleReverse}
        onCancel={() => {
          setReverseTarget(null);
          setReverseReason('');
        }}
      />
    </div>
  );
}
