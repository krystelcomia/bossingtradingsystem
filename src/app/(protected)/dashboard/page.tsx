import Link from 'next/link';
import {
  Package,
  Boxes,
  AlertTriangle,
  XCircle,
  ShoppingCart,
  ArrowDownToLine,
  ArrowUpFromLine,
  Truck,
  Tractor,
  CalendarCheck,
  Wrench,
} from 'lucide-react';
import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fetchAllInventoryItems } from '@/lib/supabase/queries';
import type { InventoryItem } from '@/lib/types';
import { formatCurrency, formatDate, formatNumber, getStockStatus } from '@/lib/utils';
import { StatusBadge } from '@/components/StatusBadge';

export default async function DashboardPage() {
  const profile = await requireAuth();
  const supabase = await createClient();

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);

  const [
    items,
    { data: pendingPOs },
    { data: monthTxns },
    { data: vehicles },
    { data: equipment },
    { data: recentTxns },
    { data: recentPartsIn },
    { data: recentPartsOut },
    { data: activeRentals },
  ] = await Promise.all([
    fetchAllInventoryItems<InventoryItem>(supabase, '*, category:categories(name)', true),
    supabase
      .from('purchase_orders')
      .select('*, supplier:suppliers(name)')
      .in('status', ['Draft', 'Pending Approval', 'Approved', 'Partially Received'])
      .order('created_at', { ascending: false }),
    supabase
      .from('inventory_transactions')
      .select('transaction_type, quantity_change')
      .gte('transaction_date', monthStart),
    supabase.from('vehicles').select('id, status').eq('is_archived', false),
    supabase.from('equipment').select('id, status').eq('is_archived', false),
    supabase
      .from('inventory_transactions')
      .select('*, item:inventory_items(item_code, name, unit)')
      .order('created_at', { ascending: false })
      .limit(8),
    supabase
      .from('parts_in')
      .select('id, reference_no, received_date, supplier_name, source_type, status')
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('parts_out')
      .select('id, reference_no, issued_date, assignment_type, requested_by, status')
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('equipment_rentals')
      .select('*, equipment:equipment(asset_code, name)')
      .in('status', ['Active', 'Overdue'])
      .order('expected_return_date', { ascending: true })
      .limit(6),
  ]);

  const invItems = items ?? [];
  const totalItems = invItems.length;
  const totalAvailableStock = invItems.reduce(
    (s, i) => s + Math.max(0, Number(i.quantity_on_hand) - Number(i.quantity_reserved)),
    0
  );
  const lowStockItems = invItems.filter((i) => getStockStatus(i) === 'Low Stock');
  const outOfStockItems = invItems.filter((i) => getStockStatus(i) === 'Out of Stock');
  const inStockCount = Math.max(0, totalItems - lowStockItems.length - outOfStockItems.length);

  const totalPartsInMonth = (monthTxns ?? [])
    .filter((t) => t.quantity_change > 0)
    .reduce((s, t) => s + Number(t.quantity_change), 0);
  const totalPartsOutMonth = (monthTxns ?? [])
    .filter((t) => t.quantity_change < 0)
    .reduce((s, t) => s + Math.abs(Number(t.quantity_change)), 0);

  const registeredTrucks = (vehicles ?? []).length;
  const registeredEquipment = (equipment ?? []).length;
  const equipmentRented = (equipment ?? []).filter((e) => e.status === 'Rented').length;
  const equipmentMaintenance = (equipment ?? []).filter((e) => e.status === 'Under Maintenance').length;

  const maxBar = Math.max(totalPartsInMonth, totalPartsOutMonth, 1);

  const kpis = [
    { label: 'Total Inventory Items', value: formatNumber(totalItems), icon: Package, tone: 'text-slate-900', badge: 'bg-slate-900 text-white', href: '/inventory' },
    { label: 'Total Available Stock', value: formatNumber(totalAvailableStock), icon: Boxes, tone: 'text-emerald-700', badge: 'bg-emerald-50 text-emerald-700', href: '/inventory' },
    { label: 'Low Stock Items', value: formatNumber(lowStockItems.length), icon: AlertTriangle, tone: 'text-amber-600', badge: 'bg-amber-50 text-amber-600', href: '/inventory' },
    { label: 'Out of Stock Items', value: formatNumber(outOfStockItems.length), icon: XCircle, tone: 'text-red-600', badge: 'bg-red-50 text-red-600', href: '/inventory' },
    { label: 'Pending Purchase Orders', value: formatNumber((pendingPOs ?? []).length), icon: ShoppingCart, tone: 'text-orange-600', badge: 'bg-orange-50 text-orange-600', href: '/purchase-orders' },
    { label: 'Parts In (This Month)', value: `+${formatNumber(totalPartsInMonth)}`, icon: ArrowDownToLine, tone: 'text-emerald-700', badge: 'bg-emerald-50 text-emerald-700', href: '/parts-in' },
    { label: 'Parts Out (This Month)', value: `-${formatNumber(totalPartsOutMonth)}`, icon: ArrowUpFromLine, tone: 'text-red-600', badge: 'bg-red-50 text-red-600', href: '/parts-out' },
    { label: 'Registered Trucks', value: formatNumber(registeredTrucks), icon: Truck, tone: 'text-slate-900', badge: 'bg-slate-100 text-slate-800', href: '/vehicles' },
    { label: 'Registered Equipment', value: formatNumber(registeredEquipment), icon: Tractor, tone: 'text-slate-900', badge: 'bg-slate-100 text-slate-800', href: '/vehicles' },
    { label: 'Equipment Rented', value: formatNumber(equipmentRented), icon: CalendarCheck, tone: 'text-orange-600', badge: 'bg-orange-50 text-orange-600', href: '/vehicles' },
    { label: 'Under Maintenance', value: formatNumber(equipmentMaintenance), icon: Wrench, tone: 'text-red-600', badge: 'bg-red-50 text-red-600', href: '/vehicles' },
  ];

  return (
    <div className="space-y-5">
      {/* Industrial Charcoal & Orange Hero Header */}
      <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-gradient-to-r from-[#14171c] via-[#1b1f26] to-[#232830] px-6 py-5 text-white shadow-md">
        <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-orange-400 to-orange-600" />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="hidden h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/75 p-1 ring-1 ring-orange-500/30 sm:flex">
              <img
                src="/images/boss-logo.jpg"
                alt="BossTradingSystem Logo"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-orange-400">
                <span>BossTradingSystem</span>
                <span className="text-slate-500">&bull;</span>
                <span className="text-slate-300">Live Operations</span>
              </div>
              <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-white">
                Operations <span className="text-orange-500">Dashboard</span>
              </h1>
              <p className="mt-0.5 text-xs text-slate-300 sm:text-sm">
                Welcome back, <span className="font-semibold text-white">{profile.full_name}</span>. Real-time warehouse stock, purchasing, and fleet overview.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {profile.role_name !== 'viewer' && (
              <>
                <Link
                  href="/parts-in"
                  className="rounded-lg border border-slate-600 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                >
                  + Parts In
                </Link>
                <Link
                  href="/parts-out"
                  className="rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
                >
                  + Parts Out
                </Link>
              </>
            )}
            <Link
              href="/reports"
              className="rounded-lg border border-slate-700 bg-[#111317] px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-orange-500/60 hover:text-white"
            >
              View Reports
            </Link>
          </div>
        </div>
      </div>

      {/* 11 Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <Link
              key={k.label}
              href={k.href}
              className="group rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs transition-all hover:border-orange-400 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 group-hover:text-slate-700">
                  {k.label}
                </span>
                <span className={`rounded-lg p-1.5 ${k.badge}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className={`mt-2 text-2xl font-bold tracking-tight ${k.tone}`}>{k.value}</div>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Monthly Inventory Summary & Stock Health */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Monthly Stock Movement
            </h2>
            <Link href="/monthly-inventory" className="text-xs font-semibold text-orange-600 hover:underline">
              Full Report
            </Link>
          </div>
          <div className="space-y-4">
            <div>
              <div className="mb-1 flex justify-between text-xs font-semibold">
                <span className="text-slate-600">Parts In (This Month)</span>
                <span className="text-emerald-700">+{formatNumber(totalPartsInMonth)}</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-600"
                  style={{ width: `${Math.round((totalPartsInMonth / maxBar) * 100)}%` }}
                />
              </div>
            </div>
            <div>
              <div className="mb-1 flex justify-between text-xs font-semibold">
                <span className="text-slate-600">Parts Out (This Month)</span>
                <span className="text-red-600">-{formatNumber(totalPartsOutMonth)}</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-orange-600"
                  style={{ width: `${Math.round((totalPartsOutMonth / maxBar) * 100)}%` }}
                />
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
                <span>Stock Health ({totalItems} SKUs)</span>
                <span className="text-slate-800">
                  {totalItems > 0 ? Math.round((inStockCount / totalItems) * 100) : 0}% Healthy
                </span>
              </div>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="bg-emerald-600"
                  style={{ width: `${totalItems > 0 ? (inStockCount / totalItems) * 100 : 0}%` }}
                />
                <div
                  className="bg-amber-500"
                  style={{ width: `${totalItems > 0 ? (lowStockItems.length / totalItems) * 100 : 0}%` }}
                />
                <div
                  className="bg-red-600"
                  style={{ width: `${totalItems > 0 ? (outOfStockItems.length / totalItems) * 100 : 0}%` }}
                />
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-slate-500">
                <span>In Stock: <strong className="text-slate-800">{inStockCount}</strong></span>
                <span>Low: <strong className="text-amber-700">{lowStockItems.length}</strong></span>
                <span>Out: <strong className="text-red-700">{outOfStockItems.length}</strong></span>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-2.5 text-xs text-slate-500">
              Net Monthly Movement:{' '}
              <strong className="text-slate-900">
                {totalPartsInMonth - totalPartsOutMonth >= 0 ? '+' : ''}
                {formatNumber(totalPartsInMonth - totalPartsOutMonth)} units
              </strong>
            </div>
          </div>
        </div>

        {/* Low Stock & Out of Stock Alerts */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Low Stock &amp; Out of Stock Alerts
              </h2>
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                {outOfStockItems.length} Out
              </span>
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                {lowStockItems.length} Low
              </span>
            </div>
            <Link href="/inventory" className="text-xs font-semibold text-orange-600 hover:underline">
              View Inventory
            </Link>
          </div>
          {[...outOfStockItems, ...lowStockItems].length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              All inventory items are above minimum stock levels.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2">Code</th>
                    <th className="py-2">Item</th>
                    <th className="py-2 text-right">On Hand</th>
                    <th className="py-2 text-right">Min</th>
                    <th className="py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...outOfStockItems, ...lowStockItems].slice(0, 6).map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 font-mono font-semibold">{item.item_code}</td>
                      <td className="py-2 font-medium text-slate-800">{item.name}</td>
                      <td className="py-2 text-right font-bold">{item.quantity_on_hand} {item.unit}</td>
                      <td className="py-2 text-right text-slate-500">{item.min_stock_level}</td>
                      <td className="py-2 text-right"><StatusBadge status={getStockStatus(item)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recent Inventory Transactions */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">
              Recent Inventory Transactions
            </h2>
            <Link href="/activity-logs" className="text-xs font-semibold text-orange-600 hover:underline">
              Activity Logs
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2">Ref #</th>
                  <th className="py-2">Item</th>
                  <th className="py-2 text-right">Change</th>
                  <th className="py-2 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(recentTxns ?? []).length === 0 ? (
                  <tr><td colSpan={4} className="py-6 text-center text-slate-400">No recent transactions.</td></tr>
                ) : (
                  (recentTxns ?? []).map((t) => (
                    <tr key={t.id}>
                      <td className="py-2 font-mono font-semibold">{t.reference_no}</td>
                      <td className="py-2 text-slate-800">{(t.item as { name?: string })?.name}</td>
                      <td className={`py-2 text-right font-bold ${t.quantity_change >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                        {t.quantity_change >= 0 ? `+${t.quantity_change}` : t.quantity_change}
                      </td>
                      <td className="py-2 text-right text-slate-500">{formatDate(t.transaction_date)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pending Purchase Orders */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">
              Pending Purchase Orders
            </h2>
            <Link href="/purchase-orders" className="text-xs font-semibold text-orange-600 hover:underline">
              All POs
            </Link>
          </div>
          <div className="overflow-x-auto">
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
                {(pendingPOs ?? []).length === 0 ? (
                  <tr><td colSpan={4} className="py-6 text-center text-slate-400">No pending purchase orders.</td></tr>
                ) : (
                  (pendingPOs ?? []).slice(0, 6).map((po) => (
                    <tr key={po.id}>
                      <td className="py-2 font-mono font-semibold">{po.po_number}</td>
                      <td className="py-2 text-slate-800">{(po.supplier as { name?: string })?.name}</td>
                      <td className="py-2 text-right font-semibold">{formatCurrency(po.total_amount)}</td>
                      <td className="py-2 text-right"><StatusBadge status={po.status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Parts In & Parts Out */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">Recent Parts In</h2>
            <Link href="/parts-in" className="text-xs font-semibold text-orange-600 hover:underline">View All</Link>
          </div>
          <div className="space-y-2 text-xs">
            {(recentPartsIn ?? []).length === 0 ? (
              <p className="py-4 text-center text-slate-400">No Parts In records yet.</p>
            ) : (
              (recentPartsIn ?? []).map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded border border-slate-100 px-3 py-2">
                  <div>
                    <span className="font-mono font-semibold text-slate-900">{p.reference_no}</span>
                    <span className="ml-2 text-slate-500">{p.supplier_name || p.source_type}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400">{formatDate(p.received_date)}</span>
                    <StatusBadge status={p.status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">Recent Parts Out</h2>
            <Link href="/parts-out" className="text-xs font-semibold text-orange-600 hover:underline">View All</Link>
          </div>
          <div className="space-y-2 text-xs">
            {(recentPartsOut ?? []).length === 0 ? (
              <p className="py-4 text-center text-slate-400">No Parts Out records yet.</p>
            ) : (
              (recentPartsOut ?? []).map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded border border-slate-100 px-3 py-2">
                  <div>
                    <span className="font-mono font-semibold text-slate-900">{p.reference_no}</span>
                    <span className="ml-2 text-slate-500">{p.assignment_type} • {p.requested_by}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400">{formatDate(p.issued_date)}</span>
                    <StatusBadge status={p.status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Equipment Rental Overview */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">
            Active Equipment Rentals
          </h2>
          <Link href="/vehicles" className="text-xs font-semibold text-orange-600 hover:underline">
            Manage Fleet &amp; Rentals
          </Link>
        </div>
        {(activeRentals ?? []).length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-400">No active equipment rentals.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2">Rental #</th>
                  <th className="py-2">Equipment</th>
                  <th className="py-2">Customer</th>
                  <th className="py-2">Site</th>
                  <th className="py-2">Expected Return</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(activeRentals ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 font-mono font-semibold">{r.rental_no}</td>
                    <td className="py-2 font-medium text-slate-900">
                      {(r.equipment as { asset_code?: string; name?: string })?.asset_code} —{' '}
                      {(r.equipment as { name?: string })?.name}
                    </td>
                    <td className="py-2">{r.customer_name}</td>
                    <td className="py-2 text-slate-500">{r.project_site || '—'}</td>
                    <td className="py-2">{formatDate(r.expected_return_date)}</td>
                    <td className="py-2 text-right"><StatusBadge status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
