'use client';

import { useState, useEffect, useCallback } from 'react';
import { FileSpreadsheet, FileText, Printer, Search, FileBarChart2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { Category } from '@/lib/types';
import { formatCurrency, formatDate, getStockStatus } from '@/lib/utils';
import { exportToExcel, exportToPdf, printReport, type ExportColumn } from '@/lib/export';
import { PageHeader } from './PageHeader';

type ReportType =
  | 'current_inventory'
  | 'low_stock'
  | 'out_of_stock'
  | 'purchase_orders'
  | 'parts_in'
  | 'parts_out'
  | 'vehicles_equipment'
  | 'rentals'
  | 'maintenance'
  | 'monthly_inventory';

const REPORT_OPTIONS: Array<{ id: ReportType; label: string }> = [
  { id: 'current_inventory', label: 'Current Inventory Report' },
  { id: 'low_stock', label: 'Low Stock Report' },
  { id: 'out_of_stock', label: 'Out of Stock Report' },
  { id: 'purchase_orders', label: 'Purchase Order Report' },
  { id: 'parts_in', label: 'Parts In Report' },
  { id: 'parts_out', label: 'Parts Out Report' },
  { id: 'vehicles_equipment', label: 'Vehicle & Equipment Report' },
  { id: 'rentals', label: 'Heavy Equipment Rental Report' },
  { id: 'maintenance', label: 'Maintenance History Report' },
  { id: 'monthly_inventory', label: 'Monthly Inventory Report' },
];

export function ReportsClient({ categories }: { categories: Category[] }) {
  const [reportType, setReportType] = useState<ReportType>('current_inventory');
  const [categoryId, setCategoryId] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [columns, setColumns] = useState<ExportColumn[]>([]);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);

  const runReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    const supabase = createClient();

    try {
      if (reportType === 'current_inventory' || reportType === 'low_stock' || reportType === 'out_of_stock') {
        let query = supabase
          .from('inventory_items')
          .select('*, category:categories(name)')
          .eq('is_archived', false)
          .order('name');
        if (categoryId !== 'ALL') query = query.eq('category_id', categoryId);
        const { data } = await query;

        const mapped = (data ?? [])
          .map((i) => ({
            code: i.item_code,
            name: i.name,
            category: (i.category as { name?: string })?.name ?? '—',
            qty: i.quantity_on_hand,
            min: i.min_stock_level,
            unit: i.unit,
            cost: formatCurrency(i.unit_cost),
            status: getStockStatus(i),
          }))
          .filter((r) => {
            if (reportType === 'low_stock') return r.status === 'Low Stock';
            if (reportType === 'out_of_stock') return r.status === 'Out of Stock';
            return true;
          });

        setColumns([
          { header: 'Code', key: 'code' },
          { header: 'Item Name', key: 'name' },
          { header: 'Category', key: 'category' },
          { header: 'On Hand', key: 'qty' },
          { header: 'Min Level', key: 'min' },
          { header: 'Unit', key: 'unit' },
          { header: 'Unit Cost', key: 'cost' },
          { header: 'Status', key: 'status' },
        ]);
        setRows(mapped);
      } else if (reportType === 'purchase_orders') {
        let query = supabase
          .from('purchase_orders')
          .select('*, supplier:suppliers(name)')
          .order('order_date', { ascending: false });
        if (dateFrom) query = query.gte('order_date', dateFrom);
        if (dateTo) query = query.lte('order_date', dateTo);
        const { data } = await query;
        setColumns([
          { header: 'PO Number', key: 'po_number' },
          { header: 'Supplier', key: 'supplier' },
          { header: 'Order Date', key: 'order_date' },
          { header: 'Expected', key: 'expected' },
          { header: 'Total', key: 'total' },
          { header: 'Status', key: 'status' },
        ]);
        setRows(
          (data ?? []).map((p) => ({
            po_number: p.po_number,
            supplier: (p.supplier as { name?: string })?.name ?? '—',
            order_date: formatDate(p.order_date),
            expected: formatDate(p.expected_delivery_date),
            total: formatCurrency(p.total_amount),
            status: p.status,
          }))
        );
      } else if (reportType === 'parts_in') {
        let query = supabase
          .from('parts_in')
          .select('*, purchase_order:purchase_orders(po_number)')
          .order('received_date', { ascending: false });
        if (dateFrom) query = query.gte('received_date', dateFrom);
        if (dateTo) query = query.lte('received_date', dateTo);
        const { data } = await query;
        setColumns([
          { header: 'Ref #', key: 'ref' },
          { header: 'Date', key: 'date' },
          { header: 'Source', key: 'source' },
          { header: 'PO #', key: 'po' },
          { header: 'Supplier', key: 'supplier' },
          { header: 'DR #', key: 'dr' },
          { header: 'Status', key: 'status' },
        ]);
        setRows(
          (data ?? []).map((p) => ({
            ref: p.reference_no,
            date: formatDate(p.received_date),
            source: p.source_type,
            po: (p.purchase_order as { po_number?: string })?.po_number ?? '—',
            supplier: p.supplier_name ?? '—',
            dr: p.delivery_receipt_no ?? '—',
            status: p.status,
          }))
        );
      } else if (reportType === 'parts_out') {
        let query = supabase
          .from('parts_out')
          .select('*, vehicle:vehicles(asset_code, name), equipment:equipment(asset_code, name)')
          .order('issued_date', { ascending: false });
        if (dateFrom) query = query.gte('issued_date', dateFrom);
        if (dateTo) query = query.lte('issued_date', dateTo);
        const { data } = await query;
        setColumns([
          { header: 'Ref #', key: 'ref' },
          { header: 'Date', key: 'date' },
          { header: 'Assignment', key: 'assignment' },
          { header: 'Unit', key: 'unit' },
          { header: 'Requested By', key: 'req' },
          { header: 'Purpose', key: 'purpose' },
          { header: 'Status', key: 'status' },
        ]);
        setRows(
          (data ?? []).map((p) => ({
            ref: p.reference_no,
            date: formatDate(p.issued_date),
            assignment: p.assignment_type,
            unit:
              (p.vehicle as { name?: string })?.name ??
              (p.equipment as { name?: string })?.name ??
              '—',
            req: p.requested_by,
            purpose: p.purpose,
            status: p.status,
          }))
        );
      } else if (reportType === 'vehicles_equipment') {
        const [{ data: v }, { data: eq }] = await Promise.all([
          supabase.from('vehicles').select('*').eq('is_archived', false),
          supabase.from('equipment').select('*').eq('is_archived', false),
        ]);
        setColumns([
          { header: 'Code', key: 'code' },
          { header: 'Category', key: 'cat' },
          { header: 'Name', key: 'name' },
          { header: 'Type', key: 'type' },
          { header: 'Brand/Model', key: 'bm' },
          { header: 'Status', key: 'status' },
        ]);
        setRows([
          ...(v ?? []).map((x) => ({
            code: x.asset_code,
            cat: 'Company Truck',
            name: x.name,
            type: x.vehicle_type,
            bm: [x.brand, x.model].filter(Boolean).join(' ') || '—',
            status: x.status,
          })),
          ...(eq ?? []).map((x) => ({
            code: x.asset_code,
            cat: 'Heavy Equipment',
            name: x.name,
            type: x.equipment_type,
            bm: [x.brand, x.model].filter(Boolean).join(' ') || '—',
            status: x.status,
          })),
        ]);
      } else if (reportType === 'rentals') {
        let query = supabase
          .from('equipment_rentals')
          .select('*, equipment:equipment(asset_code, name)')
          .order('rental_date', { ascending: false });
        if (dateFrom) query = query.gte('rental_date', dateFrom);
        if (dateTo) query = query.lte('rental_date', dateTo);
        const { data } = await query;
        setColumns([
          { header: 'Rental #', key: 'no' },
          { header: 'Equipment', key: 'eq' },
          { header: 'Customer', key: 'cust' },
          { header: 'Rental Date', key: 'start' },
          { header: 'Expected Return', key: 'end' },
          { header: 'Total', key: 'total' },
          { header: 'Status', key: 'status' },
        ]);
        setRows(
          (data ?? []).map((r) => ({
            no: r.rental_no,
            eq: (r.equipment as { name?: string })?.name ?? '—',
            cust: r.customer_name,
            start: formatDate(r.rental_date),
            end: formatDate(r.expected_return_date),
            total: formatCurrency(r.total_amount),
            status: r.status,
          }))
        );
      } else if (reportType === 'maintenance') {
        let query = supabase
          .from('maintenance_records')
          .select('*, vehicle:vehicles(name), equipment:equipment(name)')
          .order('start_date', { ascending: false });
        if (dateFrom) query = query.gte('start_date', dateFrom);
        if (dateTo) query = query.lte('start_date', dateTo);
        const { data } = await query;
        setColumns([
          { header: 'Record #', key: 'no' },
          { header: 'Unit', key: 'unit' },
          { header: 'Type', key: 'type' },
          { header: 'Description', key: 'desc' },
          { header: 'Start Date', key: 'start' },
          { header: 'Cost', key: 'cost' },
          { header: 'Status', key: 'status' },
        ]);
        setRows(
          (data ?? []).map((m) => ({
            no: m.record_no,
            unit:
              (m.vehicle as { name?: string })?.name ??
              (m.equipment as { name?: string })?.name ??
              '—',
            type: m.maintenance_type,
            desc: m.description,
            start: formatDate(m.start_date),
            cost: formatCurrency(m.cost),
            status: m.status,
          }))
        );
      } else if (reportType === 'monthly_inventory') {
        const now = new Date();
        const { data } = await supabase
          .from('monthly_inventory_snapshots')
          .select('*, item:inventory_items(item_code, name, unit)')
          .eq('year', now.getFullYear())
          .eq('month', now.getMonth() + 1);
        setColumns([
          { header: 'Code', key: 'code' },
          { header: 'Item', key: 'name' },
          { header: 'Beginning', key: 'beg' },
          { header: 'Parts In', key: 'inQty' },
          { header: 'Parts Out', key: 'outQty' },
          { header: 'Ending', key: 'end' },
        ]);
        setRows(
          (data ?? []).map((s) => ({
            code: (s.item as { item_code?: string })?.item_code ?? '—',
            name: (s.item as { name?: string })?.name ?? '—',
            beg: s.beginning_qty,
            inQty: s.parts_in_qty,
            outQty: s.parts_out_qty,
            end: s.ending_qty,
          }))
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load report data.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [reportType, categoryId, dateFrom, dateTo]);

  useEffect(() => {
    runReport();
  }, [runReport]);

  const filteredRows = rows.filter((r) =>
    !search.trim()
      ? true
      : Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(search.toLowerCase()))
  );

  const reportTitle = REPORT_OPTIONS.find((o) => o.id === reportType)?.label ?? 'Report';

  return (
    <div className="space-y-6">
      <PageHeader
        section="Reporting & Audit"
        titleLead="Reports"
        titleAccent="Center"
        subtitle="Generate, filter, print, and export operational reports to Excel or PDF."
        actions={
          <>
            <button
              type="button"
              onClick={() => exportToExcel(reportTitle, reportTitle, columns, filteredRows)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" /> Export Excel
            </button>
            <button
              type="button"
              onClick={() => exportToPdf(reportTitle, reportTitle, 'BOSS TRADING Report', columns, filteredRows)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <FileText className="h-4 w-4 text-red-400" /> Export PDF
            </button>
            <button
              type="button"
              onClick={() =>
                printReport(
                  reportTitle,
                  `Filtered records: ${filteredRows.length}`,
                  columns,
                  filteredRows
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
            >
              <Printer className="h-4 w-4" /> Print
            </button>
          </>
        }
      />

      <div className="no-print grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-semibold text-slate-600">Report Type</label>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value as ReportType)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            {REPORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">Category</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">From Date</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">To Date</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <div className="relative sm:col-span-5">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search within report results..."
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      <div className="print-container overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <img
            src="/images/boss-logo.png"
            alt="BossTradingSystem Logo"
            className="hidden h-10 w-14 shrink-0 object-contain print:block"
          />
          <div>
            <div className="hidden text-[10px] font-bold uppercase tracking-wider text-orange-600 print:block">
              BossTradingSystem
            </div>
            <h2 className="text-sm font-bold text-slate-900">{reportTitle}</h2>
          </div>
        </div>
        <div className="table-scroll max-h-[calc(100vh-360px)] min-h-[240px] overflow-auto print:max-h-none print:overflow-visible">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 uppercase text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className="px-4 py-3">{c.header}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {error ? (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="px-4 py-8 text-center text-red-600">
                    {error}
                  </td>
                </tr>
              ) : loading ? (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="px-4 py-8 text-center text-slate-500">
                    Loading report data...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="px-4 py-10 text-center text-slate-500">
                    <FileBarChart2 className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                    No records match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {columns.map((c) => (
                      <td key={c.key} className="px-4 py-2.5 text-slate-800">
                        {String(row[c.key] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
