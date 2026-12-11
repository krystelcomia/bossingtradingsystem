'use client';

import { useState, useMemo } from 'react';
import { CalendarRange, RefreshCw, FileSpreadsheet, FileText, Printer, Search, Plus, Eye, X, ArrowDownToLine, ArrowUpFromLine, Boxes } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { fetchAllRows } from '@/lib/supabase/queries';
import type {
  Category,
  InventoryItem,
  InventoryTransaction,
  MonthlySnapshot,
  PartsInRecord,
  PartsOutRecord,
  PurchaseOrder,
  UserRole,
  Vehicle,
} from '@/lib/types';
import { formatDate, formatNumber } from '@/lib/utils';
import {
  exportMonthlyModulesExcel,
  exportToExcel,
  exportToPdf,
  printReport,
  type MonthlyModuleSheet,
} from '@/lib/export';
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

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function MonthlyInventoryClient({
  initialSnapshots,
  categories,
  items: initialItems,
  initialYear,
  initialMonth,
  userRole,
}: {
  initialSnapshots: MonthlySnapshot[];
  categories: Category[];
  items: InventoryItem[];
  initialYear: number;
  initialMonth: number;
  userRole: UserRole;
}) {
  const canGenerate = userRole === 'admin' || userRole === 'staff';
  const [year, setYear] = useState(initialYear);
  const [month, setMonth] = useState(initialMonth);
  const [snapshots, setSnapshots] = useState<MonthlySnapshot[]>(initialSnapshots);
  const [items, setItems] = useState<InventoryItem[]>(initialItems);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [loading, setLoading] = useState(false);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Adjustment / Reconciliation modal state
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjItemId, setAdjItemId] = useState(initialItems[0]?.id ?? '');
  const [adjNewQty, setAdjNewQty] = useState(String(initialItems[0]?.quantity_on_hand ?? 0));
  const [adjDate, setAdjDate] = useState(new Date().toISOString().slice(0, 10));
  const [adjReason, setAdjReason] = useState('');
  const [adjSaving, setAdjSaving] = useState(false);

  // Row detail modal state
  const [detailRow, setDetailRow] = useState<MonthlySnapshot | null>(null);
  const [detailTxns, setDetailTxns] = useState<InventoryTransaction[]>([]);
  const [loadingTxns, setLoadingTxns] = useState(false);

  const loadMonth = async (y: number, m: number) => {
    setLoading(true);
    const supabase = createClient();
    const { data } = await supabase
      .from('monthly_inventory_snapshots')
      .select('*, item:inventory_items(item_code, name, unit, category_id, category:categories(name))')
      .eq('year', y)
      .eq('month', m);
    setSnapshots((data ?? []) as MonthlySnapshot[]);
    setLoading(false);
  };

  const openAdjustment = () => {
    const first = items[0];
    setAdjItemId(first?.id ?? '');
    setAdjNewQty(String(first?.quantity_on_hand ?? 0));
    setAdjDate(new Date().toISOString().slice(0, 10));
    setAdjReason('');
    setAdjOpen(true);
  };

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdjSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/inventory/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          item_id: adjItemId,
          new_quantity: Number(adjNewQty),
          adjustment_date: adjDate,
          reason: adjReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Adjustment failed.');

      const supabase = createClient();
      const { data: freshItems } = await supabase
        .from('inventory_items')
        .select('id, item_code, name, unit, quantity_on_hand, unit_cost')
        .eq('is_archived', false)
        .order('name');
      if (freshItems) setItems(freshItems as InventoryItem[]);

      await supabase.rpc('generate_monthly_snapshot', { p_year: year, p_month: month });
      await loadMonth(year, month);
      setAdjOpen(false);
      setFeedback({
        type: 'success',
        msg: `Reconciliation ${json.reference_no} saved (Stock adjusted from ${json.previous_quantity} to ${json.new_quantity}).`,
      });
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Adjustment failed.' });
    } finally {
      setAdjSaving(false);
    }
  };

  const openDetails = async (row: MonthlySnapshot) => {
    setDetailRow(row);
    setLoadingTxns(true);
    const startStr = `${year}-${String(month).padStart(2, '0')}-01`;
    const endDate = new Date(year, month, 0).toISOString().slice(0, 10);
    const supabase = createClient();
    const { data } = await supabase
      .from('inventory_transactions')
      .select('*')
      .eq('item_id', row.item_id)
      .gte('transaction_date', startStr)
      .lte('transaction_date', endDate)
      .order('transaction_date', { ascending: false });
    setDetailTxns((data ?? []) as InventoryTransaction[]);
    setLoadingTxns(false);
  };

  const handleGenerate = async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { data: count, error } = await supabase.rpc('generate_monthly_snapshot', {
        p_year: year,
        p_month: month,
      });
      if (error) throw error;
      await loadMonth(year, month);
      setFeedback({
        type: 'success',
        msg: `Monthly inventory summary generated for ${MONTHS[month - 1]} ${year} (${count} items).`,
      });
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Generation failed.' });
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateMonthlyReports = async () => {
    setGeneratingReport(true);
    setFeedback(null);
    try {
      const supabase = createClient();

      // Refresh snapshot from latest verified transactions if user has write access
      if (canGenerate) {
        const { error: rpcError } = await supabase.rpc('generate_monthly_snapshot', {
          p_year: year,
          p_month: month,
        });
        if (rpcError) throw rpcError;
      }

      const startStr = `${year}-${String(month).padStart(2, '0')}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const endStr = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

      const [
        allSnapshots,
        allInventoryItems,
        allPurchaseOrders,
        allPartsIn,
        allPartsOut,
        allVehicles,
      ] = await Promise.all([
        fetchAllRows<MonthlySnapshot>((from, to) =>
          supabase
            .from('monthly_inventory_snapshots')
            .select('*, item:inventory_items(item_code, name, unit, category_id, category:categories(name))')
            .eq('year', year)
            .eq('month', month)
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllRows<InventoryItem>((from, to) =>
          supabase
            .from('inventory_items')
            .select('*, category:categories(id, code, name), preferred_supplier:suppliers(id, code, name)')
            .eq('is_archived', false)
            .order('item_code', { ascending: true })
            .range(from, to)
        ),
        fetchAllRows<PurchaseOrder>((from, to) =>
          supabase
            .from('purchase_orders')
            .select('*, supplier:suppliers(name), items:purchase_order_items(quantity_ordered, item:inventory_items(item_code, name, unit))')
            .gte('order_date', startStr)
            .lte('order_date', endStr)
            .order('order_date', { ascending: false })
            .range(from, to)
        ),
        fetchAllRows<PartsInRecord>((from, to) =>
          supabase
            .from('parts_in')
            .select('*, purchase_order:purchase_orders(po_number), items:parts_in_items(quantity, item:inventory_items(item_code, name, unit))')
            .gte('received_date', startStr)
            .lte('received_date', endStr)
            .order('received_date', { ascending: false })
            .range(from, to)
        ),
        fetchAllRows<PartsOutRecord>((from, to) =>
          supabase
            .from('parts_out')
            .select('*, vehicle:vehicles(asset_code, name, plate_number), equipment:equipment(asset_code, name), items:parts_out_items(quantity, item:inventory_items(item_code, name, unit))')
            .gte('issued_date', startStr)
            .lte('issued_date', endStr)
            .order('issued_date', { ascending: false })
            .range(from, to)
        ),
        fetchAllRows<Vehicle>((from, to) =>
          supabase
            .from('vehicles')
            .select('*')
            .eq('is_archived', false)
            .order('asset_code', { ascending: true })
            .range(from, to)
        ),
      ]);

      setSnapshots(allSnapshots);

      const snapshotByItemId = new Map<string, MonthlySnapshot>();
      for (const snap of allSnapshots) {
        if (snap.item_id && !snapshotByItemId.has(snap.item_id)) {
          snapshotByItemId.set(snap.item_id, snap);
        }
      }

      const getStockStatus = (qty: number, min: number) =>
        qty <= 0 ? 'Out of Stock' : qty <= min ? 'Low Stock' : 'In Stock';

      const inventoryRows = allInventoryItems.map((item) => {
        const snap = snapshotByItemId.get(item.id);
        return {
          item_code: item.item_code,
          name: item.name,
          category: item.category?.name ?? 'Uncategorized',
          unit: item.unit,
          beginning_qty: snap ? Number(snap.beginning_qty) : Number(item.quantity_on_hand),
          parts_in_qty: snap ? Number(snap.parts_in_qty) : 0,
          parts_out_qty: snap ? Number(snap.parts_out_qty) : 0,
          ending_qty: snap ? Number(snap.ending_qty) : Number(item.quantity_on_hand),
          quantity_on_hand: Number(item.quantity_on_hand),
          min_stock_level: Number(item.min_stock_level),
          unit_cost: Number(item.unit_cost),
          status: getStockStatus(Number(item.quantity_on_hand), Number(item.min_stock_level)),
        };
      });

      const poRows = allPurchaseOrders.map((po) => {
        const itemsSummary = (po.items ?? [])
          .map((li) => `${li.item?.item_code ?? ''} ${li.item?.name ?? ''} (${li.quantity_ordered} ${li.item?.unit ?? ''})`.trim())
          .filter(Boolean)
          .join('; ');
        return {
          po_number: po.po_number,
          order_date: po.order_date,
          expected_delivery_date: po.expected_delivery_date ?? '',
          supplier: po.supplier?.name ?? '',
          items_summary: itemsSummary || '—',
          total_amount: Number(po.total_amount) || 0,
          status: po.status,
          notes: po.notes ?? '',
        };
      });

      const partsInRows = allPartsIn.map((rec) => {
        const lineItems = rec.items ?? [];
        const totalQty = lineItems.reduce((sum, li) => sum + (Number(li.quantity) || 0), 0);
        const itemsSummary = lineItems
          .map((li) => `${li.item?.item_code ?? ''} ${li.item?.name ?? ''} (+${li.quantity} ${li.item?.unit ?? ''})`.trim())
          .filter(Boolean)
          .join('; ');
        return {
          reference_no: rec.reference_no,
          received_date: rec.received_date,
          source_type: rec.source_type,
          po_number: rec.purchase_order?.po_number ?? '',
          supplier_name: rec.supplier_name ?? '',
          delivery_receipt_no: rec.delivery_receipt_no ?? '',
          items_summary: itemsSummary || '—',
          total_qty: totalQty,
          status: rec.status,
        };
      });

      const partsOutRows = allPartsOut.map((rec) => {
        const lineItems = rec.items ?? [];
        const totalQty = lineItems.reduce((sum, li) => sum + (Number(li.quantity) || 0), 0);
        const itemsSummary = lineItems
          .map((li) => `${li.item?.item_code ?? ''} ${li.item?.name ?? ''} (-${li.quantity} ${li.item?.unit ?? ''})`.trim())
          .filter(Boolean)
          .join('; ');
        const assignedUnit = rec.vehicle
          ? `${rec.vehicle.asset_code} — ${rec.vehicle.name}${rec.vehicle.plate_number ? ` (${rec.vehicle.plate_number})` : ''}`
          : rec.equipment
          ? `${rec.equipment.asset_code} — ${rec.equipment.name}`
          : '—';
        return {
          reference_no: rec.reference_no,
          issued_date: rec.issued_date,
          assignment_type: rec.assignment_type,
          assigned_unit: assignedUnit,
          requested_by: rec.requested_by,
          approved_by: rec.approved_by ?? '',
          purpose: rec.purpose,
          items_summary: itemsSummary || '—',
          total_qty: totalQty,
          status: rec.status,
        };
      });

      const vehicleRows = allVehicles.map((v) => ({
        asset_code: v.asset_code,
        name: v.name,
        vehicle_type: v.vehicle_type,
        brand: v.brand ?? '',
        model: v.model ?? '',
        plate_number: v.plate_number ?? '',
        serial_number: v.serial_number ?? '',
        status: v.status,
      }));

      const partsListRows = allInventoryItems.map((item) => ({
        item_code: item.item_code,
        name: item.name,
        category: item.category?.name ?? 'Uncategorized',
        description: item.description ?? '',
        unit: item.unit,
        preferred_supplier: item.preferred_supplier?.name ?? '',
        unit_cost: Number(item.unit_cost) || 0,
        location: item.location ?? '',
      }));

      const periodLabel = `${MONTHS[month - 1]} ${year}`;
      const sheets: MonthlyModuleSheet[] = [
        {
          sheetName: 'Inventory',
          title: 'Monthly Report — Inventory',
          subtitle: 'Warehouse & Purchasing',
          columns: [
            { header: 'Item Code', key: 'item_code' },
            { header: 'Item Name', key: 'name' },
            { header: 'Category', key: 'category' },
            { header: 'Unit', key: 'unit' },
            { header: 'Beginning Inv', key: 'beginning_qty' },
            { header: 'Parts In', key: 'parts_in_qty' },
            { header: 'Parts Out', key: 'parts_out_qty' },
            { header: 'Ending Inv', key: 'ending_qty' },
            { header: 'On Hand', key: 'quantity_on_hand' },
            { header: 'Min Stock', key: 'min_stock_level' },
            { header: 'Unit Cost', key: 'unit_cost' },
            { header: 'Status', key: 'status' },
          ],
          rows: inventoryRows,
          sumKeys: ['beginning_qty', 'parts_in_qty', 'parts_out_qty', 'ending_qty', 'quantity_on_hand'],
        },
        {
          sheetName: 'Purchase Orders',
          title: 'Monthly Report — Purchase Orders',
          subtitle: 'Warehouse & Purchasing',
          columns: [
            { header: 'PO Number', key: 'po_number' },
            { header: 'Order Date', key: 'order_date' },
            { header: 'Expected Delivery', key: 'expected_delivery_date' },
            { header: 'Supplier', key: 'supplier' },
            { header: 'Items', key: 'items_summary' },
            { header: 'Total Amount', key: 'total_amount' },
            { header: 'Status', key: 'status' },
            { header: 'Notes', key: 'notes' },
          ],
          rows: poRows,
          sumKeys: ['total_amount'],
        },
        {
          sheetName: 'Parts In',
          title: 'Monthly Report — Parts In',
          subtitle: 'Warehouse & Purchasing',
          columns: [
            { header: 'Reference #', key: 'reference_no' },
            { header: 'Date Received', key: 'received_date' },
            { header: 'Source', key: 'source_type' },
            { header: 'PO #', key: 'po_number' },
            { header: 'Supplier', key: 'supplier_name' },
            { header: 'DR #', key: 'delivery_receipt_no' },
            { header: 'Items Received', key: 'items_summary' },
            { header: 'Total Qty', key: 'total_qty' },
            { header: 'Status', key: 'status' },
          ],
          rows: partsInRows,
          sumKeys: ['total_qty'],
        },
        {
          sheetName: 'Parts Out',
          title: 'Monthly Report — Parts Out',
          subtitle: 'Warehouse & Purchasing',
          columns: [
            { header: 'Reference #', key: 'reference_no' },
            { header: 'Issued Date', key: 'issued_date' },
            { header: 'Assignment', key: 'assignment_type' },
            { header: 'Assigned Unit', key: 'assigned_unit' },
            { header: 'Requested By', key: 'requested_by' },
            { header: 'Approved By', key: 'approved_by' },
            { header: 'Purpose', key: 'purpose' },
            { header: 'Items Issued', key: 'items_summary' },
            { header: 'Total Qty', key: 'total_qty' },
            { header: 'Status', key: 'status' },
          ],
          rows: partsOutRows,
          sumKeys: ['total_qty'],
        },
        {
          sheetName: 'Vehicle List',
          title: 'Monthly Report — Vehicle List',
          subtitle: 'Fleet & Master Data',
          columns: [
            { header: 'Asset Code', key: 'asset_code' },
            { header: 'Name', key: 'name' },
            { header: 'Type', key: 'vehicle_type' },
            { header: 'Brand', key: 'brand' },
            { header: 'Model', key: 'model' },
            { header: 'Plate #', key: 'plate_number' },
            { header: 'Serial #', key: 'serial_number' },
            { header: 'Status', key: 'status' },
          ],
          rows: vehicleRows,
        },
        {
          sheetName: 'Parts Lists',
          title: 'Monthly Report — Parts Lists',
          subtitle: 'Fleet & Master Data',
          columns: [
            { header: 'Item Code', key: 'item_code' },
            { header: 'Item Name', key: 'name' },
            { header: 'Category', key: 'category' },
            { header: 'Description', key: 'description' },
            { header: 'Unit', key: 'unit' },
            { header: 'Preferred Supplier', key: 'preferred_supplier' },
            { header: 'Unit Cost', key: 'unit_cost' },
            { header: 'Location', key: 'location' },
          ],
          rows: partsListRows,
        },
      ];

      await exportMonthlyModulesExcel(
        `Monthly Reports - ${periodLabel}`,
        periodLabel,
        sheets
      );

      setFeedback({
        type: 'success',
        msg: `Monthly Excel report generated for ${periodLabel} across 6 module worksheets (Inventory, Purchase Orders, Parts In, Parts Out, Vehicle List, Parts Lists).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Failed to generate monthly report.',
      });
    } finally {
      setGeneratingReport(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return snapshots.filter((s) => {
      if (categoryFilter !== 'ALL' && (s.item as { category_id?: string })?.category_id !== categoryFilter) {
        return false;
      }
      return (
        (s.item?.name ?? '').toLowerCase().includes(q) ||
        (s.item?.item_code ?? '').toLowerCase().includes(q)
      );
    });
  }, [snapshots, search, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, r) => ({
        beg: acc.beg + Number(r.beginning_qty),
        inQty: acc.inQty + Number(r.parts_in_qty),
        outQty: acc.outQty + Number(r.parts_out_qty),
        end: acc.end + Number(r.ending_qty),
      }),
      { beg: 0, inQty: 0, outQty: 0, end: 0 }
    );
  }, [filtered]);

  const exportRows = filtered.map((r) => ({
    code: r.item?.item_code ?? '',
    name: r.item?.name ?? '',
    category: r.item?.category?.name ?? '',
    unit: r.item?.unit ?? '',
    beginning: r.beginning_qty,
    parts_in: r.parts_in_qty,
    parts_out: r.parts_out_qty,
    ending: r.ending_qty,
  }));

  const exportCols = [
    { header: 'Item Code', key: 'code' },
    { header: 'Item Name', key: 'name' },
    { header: 'Category', key: 'category' },
    { header: 'Unit', key: 'unit' },
    { header: 'Beginning Inv', key: 'beginning' },
    { header: 'Parts In', key: 'parts_in' },
    { header: 'Parts Out', key: 'parts_out' },
    { header: 'Ending Inv', key: 'ending' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        section="Reporting & Audit"
        titleLead="Monthly"
        titleAccent="Inventory"
        subtitle="Beginning Inventory + Parts In − Parts Out = Ending Inventory from verified transactions."
        actions={
          <div className="flex flex-col items-stretch gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  exportToExcel(
                    `Monthly Inventory - ${MONTHS[month - 1]} ${year}`,
                    `${MONTHS[month - 1]} ${year}`,
                    exportCols,
                    exportRows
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
                    `Monthly Inventory - ${MONTHS[month - 1]} ${year}`,
                    'Monthly Inventory Summary',
                    `${MONTHS[month - 1]} ${year}`,
                    exportCols,
                    exportRows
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
                    'Monthly Inventory Summary',
                    `Period: ${MONTHS[month - 1]} ${year}`,
                    exportCols,
                    exportRows
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <Printer className="h-4 w-4" /> Print
              </button>
              {canGenerate && (
                <button
                  type="button"
                  onClick={openAdjustment}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                >
                  <Plus className="h-4 w-4 text-orange-400" />
                  Add New
                </button>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:items-end">
              {canGenerate && (
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={loading || generatingReport}
                  className="inline-flex min-w-[215px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500 disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                  Generate / Refresh Snapshot
                </button>
              )}
              <button
                type="button"
                onClick={handleGenerateMonthlyReports}
                disabled={generatingReport || loading}
                className="inline-flex min-w-[215px] items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-emerald-500 disabled:opacity-50"
              >
                <FileSpreadsheet className={`h-4 w-4 ${generatingReport ? 'animate-pulse' : ''}`} />
                {generatingReport ? 'Generating Report...' : 'Generate Monthly Reports'}
              </button>
            </div>
          </div>
        }
      />

      <div className="no-print grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <CalendarRange className="h-3.5 w-3.5 shrink-0" /> Beginning Inventory
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{formatNumber(totals.beg)}</div>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
            <ArrowDownToLine className="h-3.5 w-3.5 shrink-0" /> + Parts In
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-900">+{formatNumber(totals.inQty)}</div>
        </div>
        <div className="rounded-xl border border-red-200/80 bg-red-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-red-800">
            <ArrowUpFromLine className="h-3.5 w-3.5 shrink-0" /> - Parts Out
          </div>
          <div className="mt-1 text-2xl font-bold text-red-900">-{formatNumber(totals.outQty)}</div>
        </div>
        <div className="rounded-xl border border-orange-200/80 bg-orange-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-orange-800">
            <Boxes className="h-3.5 w-3.5 shrink-0" /> Ending Inventory
          </div>
          <div className="mt-1 text-2xl font-bold text-orange-900">{formatNumber(totals.end)}</div>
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
        <select
          value={month}
          onChange={(e) => {
            const m = Number(e.target.value);
            setMonth(m);
            loadMonth(year, m);
          }}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          {MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>{m}</option>
          ))}
        </select>
        <select
          value={year}
          onChange={(e) => {
            const y = Number(e.target.value);
            setYear(y);
            loadMonth(y, month);
          }}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          {[initialYear - 1, initialYear, initialYear + 1].map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by item name or code..."
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      <div className="print-container overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="hidden items-center gap-3 border-b border-slate-300 p-4 print:flex">
          <img
            src="/images/boss-logo.png"
            alt="BossTradingSystem Logo"
            className="h-10 w-14 shrink-0 object-contain"
          />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-orange-600">BossTradingSystem</div>
            <h2 className="text-lg font-bold">Monthly Inventory Report — {MONTHS[month - 1]} {year}</h2>
          </div>
        </div>
        <div className="table-scroll max-h-[calc(100vh-400px)] min-h-[240px] overflow-auto print:max-h-none print:overflow-visible">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3">Item Code</th>
                <th className="px-4 py-3">Item Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3 text-right">Beginning</th>
                <th className="px-4 py-3 text-right text-emerald-700">+ Parts In</th>
                <th className="px-4 py-3 text-right text-red-700">- Parts Out</th>
                <th className="px-4 py-3 text-right">Ending</th>
                <th className="no-print px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    <CalendarRange className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                    No snapshot generated for {MONTHS[month - 1]} {year} yet. Click &ldquo;Generate / Refresh Snapshot&rdquo;.
                  </td>
                </tr>
              ) : (
                paginated.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{row.item?.item_code}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{row.item?.name}</td>
                    <td className="px-4 py-3 text-slate-600">{row.item?.category?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{row.item?.unit}</td>
                    <td className="px-4 py-3 text-right">{formatNumber(row.beginning_qty)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-700">+{formatNumber(row.parts_in_qty)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-red-700">-{formatNumber(row.parts_out_qty)}</td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900">{formatNumber(row.ending_qty)}</td>
                    <td className="no-print px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openDetails(row)}
                        className="rounded p-1.5 text-slate-600 hover:bg-slate-100"
                        title="View Monthly Transactions"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {filtered.length > 0 && (
              <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-bold text-slate-900">
                <tr>
                  <td colSpan={4} className="px-4 py-3 text-right uppercase text-xs">Totals:</td>
                  <td className="px-4 py-3 text-right">{formatNumber(totals.beg)}</td>
                  <td className="px-4 py-3 text-right text-emerald-700">+{formatNumber(totals.inQty)}</td>
                  <td className="px-4 py-3 text-right text-red-700">-{formatNumber(totals.outQty)}</td>
                  <td className="px-4 py-3 text-right">{formatNumber(totals.end)}</td>
                  <td className="no-print" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        {totalPages > 1 && (
          <div className="no-print flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length} items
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

      {/* Add Adjustment / Reconciliation Modal */}
      <FormModal
        open={adjOpen}
        onClose={() => setAdjOpen(false)}
        icon={<RefreshCw className="h-6 w-6" />}
        eyebrow="Reporting • Stock Reconciliation"
        titleLead="Record"
        titleAccent="Inventory Adjustment"
        subtitle="Reconcile physical count balances and update monthly inventory snapshots."
        maxWidth="md"
      >
        <form onSubmit={handleSaveAdjustment}>
          <div className="p-6">
            <FormSection title="Adjustment Details" icon={<Boxes className="h-3.5 w-3.5" />}>
              <div className="space-y-4">
                <div>
                  <label className={FORM_LABEL_CLS}>Part / Item *</label>
                  <select
                    required
                    value={adjItemId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setAdjItemId(id);
                      const found = items.find((i) => i.id === id);
                      setAdjNewQty(String(found?.quantity_on_hand ?? 0));
                    }}
                    className={FORM_INPUT_CLS}
                  >
                    {items.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.item_code} — {it.name} (On hand: {it.quantity_on_hand} {it.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={FORM_LABEL_CLS}>Reconciled Qty *</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={adjNewQty}
                      onChange={(e) => setAdjNewQty(e.target.value)}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLS}>Adjustment Date *</label>
                    <input
                      type="date"
                      required
                      value={adjDate}
                      onChange={(e) => setAdjDate(e.target.value)}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Reason / Reconciliation Notes *</label>
                  <textarea
                    rows={3}
                    required
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    placeholder="e.g. Physical stock count reconciliation"
                    className={FORM_INPUT_CLS}
                  />
                </div>
              </div>
            </FormSection>
          </div>
          <div className={FORM_FOOTER_CLS}>
            <button type="button" onClick={() => setAdjOpen(false)} className={FORM_CANCEL_BTN_CLS}>
              Cancel
            </button>
            <button type="submit" disabled={adjSaving} className={FORM_SUBMIT_BTN_CLS}>
              <RefreshCw className="h-4 w-4" />
              {adjSaving ? 'Saving...' : 'Save Adjustment'}
            </button>
          </div>
        </form>
      </FormModal>

      {/* Monthly Item Transaction Details Modal */}
      <FormModal
        open={Boolean(detailRow)}
        onClose={() => setDetailRow(null)}
        icon={<CalendarRange className="h-6 w-6" />}
        eyebrow={`${detailRow?.item?.item_code ?? ''} • ${MONTHS[month - 1]} ${year}`}
        titleLead={detailRow?.item?.name ?? ''}
        subtitle="Monthly stock movement breakdown and verified ledger entries."
        maxWidth="2xl"
      >
        {detailRow && (
          <div className="space-y-4 p-4 sm:p-6">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-center text-xs sm:grid-cols-4">
              <div><span className="block text-slate-500">Beginning</span><strong className="text-sm text-slate-900">{formatNumber(detailRow.beginning_qty)}</strong></div>
              <div><span className="block text-emerald-700">Parts In</span><strong className="text-sm text-emerald-700">+{formatNumber(detailRow.parts_in_qty)}</strong></div>
              <div><span className="block text-red-700">Parts Out</span><strong className="text-sm text-red-700">-{formatNumber(detailRow.parts_out_qty)}</strong></div>
              <div><span className="block text-slate-700">Ending</span><strong className="text-sm text-slate-900">{formatNumber(detailRow.ending_qty)}</strong></div>
            </div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Movements in {MONTHS[month - 1]} {year}</h4>
            {loadingTxns ? (
              <p className="text-sm text-slate-500">Loading transactions...</p>
            ) : detailTxns.length === 0 ? (
              <p className="text-sm text-slate-500">No recorded transactions for this item in this month.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Reference</th>
                      <th className="px-3 py-2 text-right">Change</th>
                      <th className="px-3 py-2">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailTxns.map((t) => (
                      <tr key={t.id}>
                        <td className="px-3 py-2">{formatDate(t.transaction_date)}</td>
                        <td className="px-3 py-2 font-semibold">{t.transaction_type}</td>
                        <td className="px-3 py-2 font-mono">{t.reference_no}</td>
                        <td className={`px-3 py-2 text-right font-semibold ${t.quantity_change >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                          {t.quantity_change >= 0 ? `+${t.quantity_change}` : t.quantity_change}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{t.remarks ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </FormModal>
    </div>
  );
}
