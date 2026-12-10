'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  ArrowDownToLine,
  ArrowUpFromLine,
  Truck,
  Tags,
  ClipboardList,
  CalendarRange,
  FileBarChart2,
  History,
  Users,
  LogOut,
  Menu,
  X,
  Building2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { UserProfile } from '@/lib/types';
import { cn } from '@/lib/utils';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Overview',
    items: [{ label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard }],
  },
  {
    title: 'Warehouse & Purchasing',
    items: [
      { label: 'Inventory', href: '/inventory', icon: Package },
      { label: 'Purchase Orders', href: '/purchase-orders', icon: ShoppingCart },
      { label: 'Parts In', href: '/parts-in', icon: ArrowDownToLine },
      { label: 'Parts Out', href: '/parts-out', icon: ArrowUpFromLine },
    ],
  },
  {
    title: 'Fleet & Master Data',
    items: [
      { label: 'Vehicle List', href: '/vehicles', icon: Truck },
      { label: 'Parts Lists', href: '/parts-list', icon: ClipboardList },
      { label: 'Categories', href: '/categories', icon: Tags },
      { label: 'Suppliers', href: '/suppliers', icon: Building2 },
    ],
  },
  {
    title: 'Reporting & Audit',
    items: [
      { label: 'Monthly Inventory', href: '/monthly-inventory', icon: CalendarRange },
      { label: 'Reports', href: '/reports', icon: FileBarChart2 },
      { label: 'Activity Logs', href: '/activity-logs', icon: History },
    ],
  },
  {
    title: 'Administration',
    items: [
      { label: 'Users & Backup', href: '/admin/users', icon: Users, adminOnly: true },
    ],
  },
];

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrator',
  staff: 'Inventory Staff',
  viewer: 'Management / Viewer',
};

export function AppShell({
  profile,
  children,
}: {
  profile: UserProfile;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  const sidebarContent = (
    <div className="relative flex h-full flex-col overflow-hidden border-r border-slate-800/80 bg-[#1E2023] text-slate-200">
      {/* Subtle diagonal orange/charcoal accent matching reference */}
      <div
        className="pointer-events-none absolute -bottom-8 -right-8 h-36 w-36 opacity-85"
        style={{
          clipPath: 'polygon(100% 15%, 100% 100%, 15% 100%)',
          background: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
        }}
      />
      <div className="relative z-10 flex h-16 items-center justify-between border-b border-white/[0.08] px-4">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <img
            src="/images/boss-logo.png"
            alt="BossTradingSystem Logo"
            className="h-10 w-14 shrink-0 object-contain"
          />
          <div className="leading-tight">
            <div className="text-sm font-extrabold tracking-wide text-white">
              BOSS <span className="text-[#f97316]">TRADING</span>
            </div>
            <div className="text-[11px] font-medium text-slate-400">
              Inventory &amp; Fleet Ops
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.adminOnly || profile.role_name === 'admin'
          );
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.title}>
              <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.title}
              </div>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const active =
                    pathname === item.href ||
                    (item.href !== '/dashboard' && pathname.startsWith(item.href + '/'));
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={true}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all',
                        active
                          ? 'bg-gradient-to-r from-[#f97316] to-[#ea580c] text-white shadow-[0_4px_14px_rgba(249,115,22,0.38)]'
                          : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="relative z-10 border-t border-white/[0.08] bg-[#191B1E]/95 p-3 backdrop-blur-sm">
        <div className="mb-2.5 flex items-center gap-2.5 rounded-xl bg-white/[0.05] px-3 py-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-[#1E2023]">
            {(profile.full_name?.[0] ?? 'U').toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-white">
              {profile.full_name}
            </div>
            <div className="truncate text-[11px] font-medium text-orange-400">
              {ROLE_LABELS[profile.role_name] ?? profile.role_name}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.03] px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f5f6f8] text-slate-900 lg:h-screen lg:overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative flex min-w-0 flex-1 flex-col lg:h-screen lg:overflow-hidden">
        {/* Subtle top-right industrial diagonal accent matching reference */}
        <div
          className="no-print pointer-events-none absolute right-0 top-0 hidden h-44 w-72 opacity-80 lg:block"
          style={{
            clipPath: 'polygon(35% 0, 100% 0, 100% 100%, 75% 100%)',
            background: 'linear-gradient(135deg, rgba(226,232,240,0.45) 0%, rgba(249,115,22,0.12) 100%)',
          }}
        />
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-2 text-slate-600 hover:bg-slate-100"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold text-slate-900">
            BOSS <span className="text-[#f97316]">TRADING</span>
          </span>
          <span className="rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-700">
            {ROLE_LABELS[profile.role_name]}
          </span>
        </header>

        <main className="no-scrollbar relative z-10 flex-1 overflow-y-auto p-4 md:p-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
