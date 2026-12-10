import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  Package,
  AlertTriangle,
  XCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  History,
  Bell,
  ClipboardList,
  ShoppingCart,
  Truck,
} from 'lucide-react';
import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fetchAllInventoryItems } from '@/lib/supabase/queries';
import type { InventoryItem } from '@/lib/types';
import { formatDate, formatDateTime, formatNumber, getStockStatus } from '@/lib/utils';
import { StatusBadge } from '@/components/StatusBadge';
import { PageHeader } from '@/components/PageHeader';

export default async function StaffDashboardPage() {
  const profile = await requireAuth(['staff', 'admin']);
  if (profile.role_name === 'viewer') redirect('/viewer/dashboard');

  const supabase = await createClient();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);

  const [
    items,
    { data: monthTxns },
    { data: myLogs },
    { data: openPOs },
    { data: recentPartsIn },
    { data: recentPartsOut },
  ] = await Promise.all([
    fetchAllInventoryItems<InventoryItem>(supabase, '*, category:categories(name)', true),
    supabase
      .from('inventory_transactions')
      .select('quantity_change, processed_by')
      .gte('transaction_date', monthStart),
    supabase
      .from('activity_logs')
      .select('*')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(8),
    supabase
      .from('purchase_orders')
      .select('id, po_number, status, expected_delivery_date, supplier:suppliers(name)')
      .in('status', ['Approved', 'Partially Received'])
      .order('expected_delivery_date', { ascending: true })
      .limit(5),
    supabase
      .from('parts_in')
      .select('id, reference_no, received_date, supplier_name, status')
      .eq('processed_by', profile.id)
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('parts_out')
      .select('id, reference_no, issued_date, assignment_type, requested_by, status')
      .eq('processed_by', profile.id)
      .order('created_at', { ascending: false })
      .limit(5),
  ]);

  const activeItems = items ?? [];
  const lowStock = activeItems.filter((i) => getStockStatus(i) === 'Low Stock');
  const outOfStock = activeItems.filter((i) => getStockStatus(i) === 'Out of Stock');

  const myMonthTxns = (monthTxns ?? []).filter((t) => t.processed_by === profile.id).length;
  const totalInMonth = (monthTxns ?? [])
    .filter((t) => t.quantity_change > 0)
    .reduce((s, t) => s + Number(t.quantity_change), 0);
  const totalOutMonth = (monthTxns ?? [])
    .filter((t) => t.quantity_change < 0)
    .reduce((s, t) => s + Math.abs(Number(t.quantity_change)), 0);

  const staffKpis = [
    { label: 'Active SKUs', value: formatNumber(activeItems.length), icon: Package, tone: 'text-slate-900', href: '/inventory' },
    { label: 'Low Stock Alerts', value: formatNumber(lowStock.length), icon: AlertTriangle, tone: 'text-amber-600', href: '/inventory' },
    { label: 'Out of Stock', value: formatNumber(outOfStock.length), icon: XCircle, tone: 'text-red-600', href: '/inventory' },
    { label: 'Parts In (Month)', value: `+${formatNumber(totalInMonth)}`, icon: ArrowDownToLine, tone: 'text-emerald-700', href: '/parts-in' },
    { label: 'Parts Out (Month)', value: `-${formatNumber(totalOutMonth)}`, icon: ArrowUpFromLine, tone: 'text-red-600', href: '/parts-out' },
    { label: 'My Txns (Month)', value: formatNumber(myMonthTxns), icon: History, tone: 'text-orange-600', href: '/activity-logs' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        section="Inventory Staff Workspace"
        titleLead="Staff"
        titleAccent="Dashboard"
        subtitle={
          <>
            Welcome back, <span className="font-semibold text-white">{profile.full_name}</span>. Process Parts In/Out, monitor stock alerts, and track assigned warehouse tasks.
          </>
        }
        actions={
          <>
            <Link
              href="/parts-in"
              className="rounded-lg border border-slate-600 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              + Record Parts In
            </Link>
            <Link
              href="/parts-out"
              className="rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
            >
              + Issue Parts Out
            </Link>
          </>
        }
      />

      {/* Staff KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {staffKpis.map((k) => {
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

      {/* Staff Quick Tasks + Notifications / Alerts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-3">
            <ClipboardList className="h-4 w-4 text-orange-600" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Daily Staff Operations
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-2.5">
            <Link href="/parts-in" className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:border-orange-400 hover:bg-orange-50/40">
              <span className="flex items-center gap-2"><ArrowDownToLine className="h-4 w-4 text-emerald-600" /> Record Incoming Parts</span>
              <span className="text-orange-600">&rarr;</span>
            </Link>
            <Link href="/parts-out" className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:border-orange-400 hover:bg-orange-50/40">
              <span className="flex items-center gap-2"><ArrowUpFromLine className="h-4 w-4 text-red-600" /> Issue Parts to Fleet</span>
              <span className="text-orange-600">&rarr;</span>
            </Link>
            <Link href="/purchase-orders" className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:border-orange-400 hover:bg-orange-50/40">
              <span className="flex items-center gap-2"><ShoppingCart className="h-4 w-4 text-orange-600" /> Check Approved POs ({(openPOs ?? []).length})</span>
              <span className="text-orange-600">&rarr;</span>
            </Link>
            <Link href="/vehicles" className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:border-orange-400 hover:bg-orange-50/40">
              <span className="flex items-center gap-2"><Truck className="h-4 w-4 text-slate-700" /> View Trucks &amp; Equipment</span>
              <span className="text-orange-600">&rarr;</span>
            </Link>
          </div>
        </div>

        {/* Notifications & Inventory Alerts */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-orange-600" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Inventory Alerts &amp; Incoming PO Notifications
              </h2>
            </div>
            <Link href="/inventory" className="text-xs font-semibold text-orange-600 hover:underline">
              Open Inventory
            </Link>
          </div>
          <div className="space-y-2.5 text-xs">
            {outOfStock.length > 0 && (
              <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-red-900">
                <span><strong>{outOfStock.length}</strong> items are currently <strong>Out of Stock</strong> and cannot be issued until restocked.</span>
                <Link href="/parts-in" className="font-semibold underline">Restock</Link>
              </div>
            )}
            {lowStock.length > 0 && (
              <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-amber-900">
                <span><strong>{lowStock.length}</strong> items have reached or fallen below their minimum stock level.</span>
                <Link href="/inventory" className="font-semibold underline">Review</Link>
              </div>
            )}
            {(openPOs ?? []).length > 0 ? (
              (openPOs ?? []).map((po) => (
                <div key={po.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{po.po_number}</span>
                    <span className="ml-2 text-slate-600">
                      {(po.supplier as { name?: string })?.name ?? 'Supplier'} &bull; Expected: {formatDate(po.expected_delivery_date)}
                    </span>
                  </div>
                  <StatusBadge status={po.status} />
                </div>
              ))
            ) : (
              <p className="py-3 text-center text-slate-400">No pending purchase order deliveries awaiting receiving.</p>
            )}
          </div>
        </div>
      </div>

      {/* Staff Activity History & Own Recent Transactions */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              My Recent Activity History
            </h2>
            <Link href="/activity-logs" className="text-xs font-semibold text-orange-600 hover:underline">
              Full History
            </Link>
          </div>
          {(myLogs ?? []).length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">No personal activity recorded yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {(myLogs ?? []).map((log) => (
                <div key={log.id} className="flex items-center justify-between rounded border border-slate-100 px-3 py-2">
                  <div>
                    <span className="font-mono font-semibold text-orange-700">{log.action}</span>
                    <span className="ml-2 text-slate-700">{log.module}</span>
                    {log.reference_no && <span className="ml-2 font-mono text-slate-500">({log.reference_no})</span>}
                  </div>
                  <span className="text-slate-400">{formatDateTime(log.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              My Recent Parts In / Out
            </h2>
          </div>
          <div className="space-y-2 text-xs">
            {(recentPartsIn ?? []).map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded border border-slate-100 px-3 py-2">
                <div>
                  <span className="font-semibold text-emerald-700">IN</span>{' '}
                  <span className="font-mono font-semibold text-slate-900">{p.reference_no}</span>
                  <span className="ml-2 text-slate-500">{p.supplier_name || 'Direct'}</span>
                </div>
                <StatusBadge status={p.status} />
              </div>
            ))}
            {(recentPartsOut ?? []).map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded border border-slate-100 px-3 py-2">
                <div>
                  <span className="font-semibold text-red-700">OUT</span>{' '}
                  <span className="font-mono font-semibold text-slate-900">{p.reference_no}</span>
                  <span className="ml-2 text-slate-500">{p.assignment_type} &bull; {p.requested_by}</span>
                </div>
                <StatusBadge status={p.status} />
              </div>
            ))}
            {(recentPartsIn ?? []).length === 0 && (recentPartsOut ?? []).length === 0 && (
              <p className="py-6 text-center text-slate-400">No transactions processed by your account yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
