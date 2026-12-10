import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { InventoryItem } from './types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number | null | undefined): string {
  const value = Number(amount ?? 0);
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(val: number | null | undefined): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(Number(val ?? 0));
}

export function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export type StockStatus = 'In Stock' | 'Low Stock' | 'Out of Stock';

export function getStockStatus(item: Pick<InventoryItem, 'quantity_on_hand' | 'min_stock_level'>): StockStatus {
  if (Number(item.quantity_on_hand) <= 0) return 'Out of Stock';
  if (Number(item.quantity_on_hand) <= Number(item.min_stock_level)) return 'Low Stock';
  return 'In Stock';
}

export function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'In Stock':
    case 'Available':
    case 'Approved':
    case 'Fully Received':
    case 'Completed':
    case 'Confirmed':
    case 'Returned':
      return 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30';
    case 'Low Stock':
    case 'Pending Approval':
    case 'Partially Received':
    case 'Under Maintenance':
    case 'In Progress':
    case 'Rented':
    case 'Active':
    case 'Scheduled':
      return 'bg-amber-500/15 text-amber-800 border-amber-500/30';
    case 'Out of Stock':
    case 'Cancelled':
    case 'Reversed':
    case 'Overdue':
    case 'Unavailable':
    case 'Suspended':
      return 'bg-red-500/15 text-red-700 border-red-500/30';
    case 'Draft':
    case 'Retired':
    default:
      return 'bg-slate-500/15 text-slate-700 border-slate-500/30';
  }
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  return (
    Boolean(url) &&
    Boolean(key) &&
    !url.includes('placeholder.supabase.co') &&
    !key.includes('placeholder-anon-key')
  );
}
