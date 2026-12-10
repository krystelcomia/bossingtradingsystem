import Link from 'next/link';
import {
  Package,
  Boxes,
  AlertTriangle,
  XCircle,
  ShoppingCart,
  CalendarCheck,
  Eye,
} from 'lucide-react';
import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fetchAllInventoryItems } from '@/lib/supabase/queries';
import type { InventoryItem } from '@/lib/types';
import { formatCurrency, formatNumber, getStockStatus } from '@/lib/utils';
import { StatusBadge } from '@/components/StatusBadge';
import { PageHeader } from '@/components/PageHeader';

export default async function ViewerDashboardPage() {
  const profile = await requireAuth(['viewer', 'admin']);
  const supabase = await createClient();

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);

  const [items, { data: pendingPOs }, { data: monthTxns }, { data: activeRentals }] =
    await Promise.all([
      fetchAllInventoryItems<InventoryItem>(supabase, '*, category:categories(name)', true),
      supabase
        .from('purchase_orders')
        .select('*, supplier:suppliers(name)')
        .in('status', ['Draft', 'Pending Approval', 'Approved', 'Partially Received'])
        .order('created_at', { ascending: false })
        .limit(6),
      supabase
        .from('inventory_transactions')
        .select('quantity_change')
        .gte('transaction_date', monthStart),
      supabase
        .from('equipment_rentals')
        .select('id')
        .in('status', ['Active', 'Overdue']),
    ]);

  const invItems = items ?? [];
  const totalAvailable = invItems.reduce(
    (s, i) => s + Math.max(0, Number(i.quantity_on_hand) - Number(i.quantity_reserved)),
    0
  );
  const lowStock = invItems.filter((i) => getStockStatus(i) === 'Low Stock');
  const outOfStock = invItems.filter((i) => getStockStatus(i) === 'Out of Stock');

  const inMonth = (monthTxns ?? [])
    .filter((t) => t.quantity_change > 0)
    .reduce((s, t) => s + Number(t.quantity_change), 0);
  const outMonth = (monthTxns ?? [])
    .filter((t) => t.quantity_change < 0)
    .reduce((s, t) => s + Math.abs(Number(t.quantity_change)), 0);

  const kpis = [
    { label: 'Total Inventory Items', value: formatNumber(invItems.length), icon: Package, tone: 'text-slate-900', href: '/inventory' },
    { label: 'Available Stock', value: formatNumber(totalAvailable), icon: Boxes, tone: 'text-emerald-700', href: '/inventory' },
    { label: 'Low Stock Items', value: formatNumber(lowStock.length), icon: AlertTriangle, tone: 'text-amber-600', href: '/inventory' },
    { label: 'Out of Stock Items', value: formatNumber(outOfStock.length), icon: XCircle, tone: 'text-red-600', href: '/inventory' },
    { label: 'Pending POs', value: formatNumber((pendingPOs ?? []).length), icon: ShoppingCart, tone: 'text-orange-600', href: '/purchase-orders' },
    { label: 'Active Rentals', value: formatNumber((activeRentals ?? []).length), icon: CalendarCheck, tone: 'text-slate-900', href: '/vehicles' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        section="Management / Viewer Portal"
        titleLead="Viewer"
        titleAccent="Dashboard"
        subtitle={
          <>
            Welcome, <span className="font-semibold text-white">{profile.full_name}</span>. Read-only executive overview of stock levels, purchase orders, and reports.
          </>
        }
        actions={
          <Link
            href="/reports"
            className="rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
          >
            Open Reports Center
          </Link>
        }
      />

      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
        <Eye className="h-4 w-4 text-orange-600" />
        <span>
          <strong>Read-Only Access:</strong> Viewer accounts can inspect summaries, inventory, purchase orders, fleet records, and reports, and cannot create, edit, or delete records.
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <Link
              key={k.label}
              href={k.href}
              className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs transition-all hover:border-orange-400 hover:shadow-md"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <Icon className={`h-3.5 w-3.5 shrink-0 ${k.tone}`} />
                <span className="truncate">{k.label}</span>
              </div>
              <div className={`mt-2 text-2xl font-bold ${k.tone}`}>{k.value}</div>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Monthly Stock Movement
            </h2>
            <Link href="/monthly-inventory" className="text-xs font-semibold text-orange-600 hover:underline">
              Monthly Report
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-4 text-center">
            <div className="rounded-lg bg-emerald-50 p-4">
              <div className="text-xs font-semibold uppercase text-emerald-800">Parts In</div>
              <div className="mt-1 text-2xl font-bold text-emerald-700">+{formatNumber(inMonth)}</div>
            </div>
            <div className="rounded-lg bg-red-50 p-4">
              <div className="text-xs font-semibold uppercase text-red-800">Parts Out</div>
              <div className="mt-1 text-2xl font-bold text-red-700">-{formatNumber(outMonth)}</div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Pending Purchase Orders
            </h2>
            <Link href="/purchase-orders" className="text-xs font-semibold text-orange-600 hover:underline">
              View All
            </Link>
          </div>
          {(pendingPOs ?? []).length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">No pending purchase orders.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2">PO #</th>
                  <th className="py-2">Supplier</th>
                  <th className="py-2 text-right">Total</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(pendingPOs ?? []).map((po) => (
                  <tr key={po.id}>
                    <td className="py-2 font-mono font-semibold">{po.po_number}</td>
                    <td className="py-2">{(po.supplier as { name?: string })?.name ?? '—'}</td>
                    <td className="py-2 text-right font-semibold">{formatCurrency(po.total_amount)}</td>
                    <td className="py-2 text-right"><StatusBadge status={po.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
