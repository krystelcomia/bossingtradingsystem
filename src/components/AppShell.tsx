'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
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
import type { UserProfile, UserRole } from '@/lib/types';
import { cn } from '@/lib/utils';

const BossChatWidget = dynamic(
  () => import('./BossChatWidget').then((m) => m.BossChatWidget),
  { ssr: false }
);

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Overview',
    items: [
      { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, roles: ['admin', 'staff', 'viewer'] },
    ],
  },
  {
    title: 'Warehouse & Purchasing',
    items: [
      { label: 'Inventory', href: '/inventory', icon: Package, roles: ['admin', 'staff', 'viewer'] },
      { label: 'Purchase Orders', href: '/purchase-orders', icon: ShoppingCart, roles: ['admin', 'staff', 'viewer'] },
      { label: 'Parts In', href: '/parts-in', icon: ArrowDownToLine, roles: ['admin', 'staff'] },
      { label: 'Parts Out', href: '/parts-out', icon: ArrowUpFromLine, roles: ['admin', 'staff'] },
    ],
  },
  {
    title: 'Fleet & Master Data',
    items: [
      { label: 'Vehicle List', href: '/vehicles', icon: Truck, roles: ['admin', 'staff', 'viewer'] },
      { label: 'Parts Lists', href: '/parts-list', icon: ClipboardList, roles: ['admin', 'staff', 'viewer'] },
      { label: 'Categories', href: '/categories', icon: Tags, roles: ['admin', 'viewer'] },
      { label: 'Suppliers', href: '/suppliers', icon: Building2, roles: ['admin', 'viewer'] },
    ],
  },
  {
    title: 'Reporting & Audit',
    items: [
      { label: 'Monthly Inventory', href: '/monthly-inventory', icon: CalendarRange, roles: ['admin', 'viewer'] },
      { label: 'Reports', href: '/reports', icon: FileBarChart2, roles: ['admin', 'viewer'] },
      { label: 'Activity Logs', href: '/activity-logs', icon: History, roles: ['admin', 'staff'] },
    ],
  },
  {
    title: 'Administration',
    items: [
      { label: 'Users & Backup', href: '/admin/users', icon: Users, roles: ['admin'] },
    ],
  },
];

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrator',
  staff: 'Inventory Staff',
  viewer: 'Viewer',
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
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const dashboardHref =
    profile.role_name === 'admin'
      ? '/dashboard'
      : profile.role_name === 'staff'
      ? '/staff/dashboard'
      : '/viewer/dashboard';

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      setSignOutOpen(false);
      router.push('/login');
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#121418] text-slate-200 border-r border-slate-800/80">
      <div className="flex min-h-[76px] items-center justify-between gap-1.5 border-b border-slate-700/70 px-2 py-2.5">
        <Link
          href={dashboardHref}
          className="flex min-w-0 flex-1 items-center justify-center gap-1"
        >
          <img
            src="/images/boss-logo.png"
            alt="BossTradingSystem Icon"
            className="h-12 w-auto shrink-0 object-contain sm:h-[54px]"
          />
          <img
            src="/images/boss-wordmark.png"
            alt="BOSS TRADING - Inventory & Fleet Ops"
            className="h-12 w-auto min-w-0 max-w-[156px] object-contain object-left sm:h-[52px] sm:max-w-[160px]"
          />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) =>
            item.roles.includes(profile.role_name)
          );
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.title}>
              <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.title}
              </div>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const href = item.href === '/dashboard' ? dashboardHref : item.href;
                  const label =
                    item.href === '/activity-logs' && profile.role_name === 'staff'
                      ? 'Activity History'
                      : item.label;
                  const active =
                    pathname === href ||
                    (href !== '/dashboard' && pathname.startsWith(href + '/'));
                  const Icon = item.icon;
                  return (
                    <Link
                      key={href}
                      href={href}
                      prefetch={true}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all',
                        active
                          ? 'bg-gradient-to-r from-orange-600 to-orange-500 text-white shadow-[0_4px_14px_rgba(234,88,12,0.35)]'
                          : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-700/70 p-3">
        <div className="mb-2.5 rounded-md bg-[#2A2F36] px-3 py-2">
          <div className="truncate text-sm font-semibold text-white">
            {profile.full_name}
          </div>
          <div className="truncate text-xs text-slate-400">{profile.email}</div>
          <span className="mt-1.5 inline-block rounded bg-orange-500/20 px-2 py-0.5 text-[11px] font-semibold text-orange-300">
            {ROLE_LABELS[profile.role_name] ?? profile.role_name}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSignOutOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-600 bg-transparent px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-900 lg:h-screen lg:overflow-hidden">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 border-r border-slate-800 lg:block">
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
      <div className="flex min-w-0 flex-1 flex-col lg:h-screen lg:overflow-hidden">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-2 text-slate-600 hover:bg-slate-100"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold text-slate-900">BOSS TRADING SYSTEM</span>
          <span className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
            {ROLE_LABELS[profile.role_name]}
          </span>
        </header>

        <main className="no-scrollbar flex-1 overflow-y-auto p-4 md:p-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
      <BossChatWidget profile={profile} />

      {/* Sign Out Confirmation Dialog */}
      {signOutOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl">
            <div className="relative flex items-center justify-between gap-3 border-b border-slate-800 bg-gradient-to-r from-[#14171c] via-[#1b1f26] to-[#232830] px-6 py-4 text-white">
              <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-amber-400 via-orange-500 to-orange-600" />
              <div className="flex items-center gap-3.5 pl-1">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-gradient-to-br from-orange-500/25 via-amber-500/15 to-orange-600/25 text-orange-400 shadow-[0_0_18px_rgba(249,115,22,0.2)]">
                  <LogOut className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-amber-400/95">
                    BOSS TRADING • Session
                  </div>
                  <h3 className="bg-gradient-to-r from-white via-[#fdba74] to-[#f97316] bg-clip-text text-lg font-bold tracking-tight text-transparent">
                    Sign Out
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSignOutOpen(false)}
                disabled={signingOut}
                aria-label="Close sign out confirmation"
                className="rounded-lg border border-slate-700/80 bg-slate-800/70 p-1.5 text-slate-300 transition hover:border-orange-500/40 hover:bg-slate-700 hover:text-white disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-6 py-5">
              <p className="text-sm font-medium text-slate-800">
                Are you sure you want to sign out?
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Signed in as <span className="font-semibold text-slate-700">{profile.email}</span>
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50/80 px-6 py-4">
              <button
                type="button"
                onClick={() => setSignOutOpen(false)}
                disabled={signingOut}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-orange-600 to-orange-500 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:from-orange-500 hover:to-amber-500 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                {signingOut ? 'Signing Out...' : 'Yes, Sign Out'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
