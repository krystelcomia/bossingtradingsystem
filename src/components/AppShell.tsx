'use client';

import { useState, useEffect, useRef } from 'react';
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
  Clock,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { UserProfile, UserRole } from '@/lib/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  INACTIVITY_EXPIRED_MESSAGE,
  INACTIVITY_TIMEOUT_MS,
} from '@/lib/session-security';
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
  const [liveProfile, setLiveProfile] = useState<UserProfile>(profile);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [sessionExpiredOpen, setSessionExpiredOpen] = useState(false);
  const [sessionExpiredLoading, setSessionExpiredLoading] = useState(false);
  const sessionExpiredRef = useRef(false);
  const lastActivityRef = useRef<number>(Date.now());

  useEffect(() => {
    setLiveProfile(profile);
  }, [profile]);

  useEffect(() => {
    const onProfileUpdated = (event: Event) => {
      const updated = (event as CustomEvent<UserProfile>).detail;
      if (updated && updated.id === profile.id) {
        setLiveProfile(updated);
      }
    };
    window.addEventListener('boss:profile-updated', onProfileUpdated);

    const supabase = createClient();
    let active = true;

    const triggerInactivityExpiration = () => {
      if (sessionExpiredRef.current) return;
      sessionExpiredRef.current = true;
      setSessionExpiredOpen(true);
      // Immediately invalidate backend session & cookies without redirecting yet
      void fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    };

    const recordActivity = () => {
      if (sessionExpiredRef.current) return;
      lastActivityRef.current = Date.now();
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
      'pointerdown',
    ];
    for (const evt of activityEvents) {
      window.addEventListener(evt, recordActivity, { passive: true });
    }

    const verifyActiveSession = async () => {
      if (!active || sessionExpiredRef.current) return;
      if (Date.now() - lastActivityRef.current >= INACTIVITY_TIMEOUT_MS) {
        triggerInactivityExpiration();
        return;
      }
      try {
        const res = await fetch('/api/auth/session', { cache: 'no-store' });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { reason?: string };
          if (data.reason === 'session_expired') {
            triggerInactivityExpiration();
          } else {
            await supabase.auth.signOut();
            window.location.assign('/login?reason=session_conflict');
          }
        }
      } catch {
        // Ignore transient network errors during background poll
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void verifyActiveSession();
      }
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    const intervalId = window.setInterval(verifyActiveSession, 5000);

    const channel = supabase
      .channel(`profile_sync_${profile.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'user_profiles',
          filter: `id=eq.${profile.id}`,
        },
        async (payload) => {
          const next = payload.new as UserProfile;
          if (!next) return;
          if (next.is_active === false) {
            await supabase.auth.signOut();
            router.push('/login');
            router.refresh();
            return;
          }
          // Check if profile update was triggered by a simultaneous session conflict
          void verifyActiveSession();
          setLiveProfile((prev) => {
            if (prev.role_name !== next.role_name) {
              router.refresh();
            }
            return { ...prev, ...next };
          });
        }
      )
      .subscribe();

    return () => {
      active = false;
      window.clearInterval(intervalId);
      for (const evt of activityEvents) {
        window.removeEventListener(evt, recordActivity);
      }
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('boss:profile-updated', onProfileUpdated);
      supabase.removeChannel(channel);
    };
  }, [profile.id, router]);

  const handleConfirmSessionExpired = async () => {
    setSessionExpiredLoading(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // Proceed to login even if cleanup request fails
    } finally {
      window.location.assign('/login?reason=session_expired');
    }
  };

  const dashboardHref =
    liveProfile.role_name === 'admin'
      ? '/dashboard'
      : liveProfile.role_name === 'staff'
      ? '/staff/dashboard'
      : '/viewer/dashboard';

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      const supabase = createClient();
      await supabase.auth.signOut();
      setSignOutOpen(false);
      window.location.assign('/login');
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
            item.roles.includes(liveProfile.role_name)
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
            {liveProfile.full_name}
          </div>
          <div className="truncate text-xs text-slate-400">{liveProfile.email}</div>
          <span className="mt-1.5 inline-block rounded bg-orange-500/20 px-2 py-0.5 text-[11px] font-semibold text-orange-300">
            {ROLE_LABELS[liveProfile.role_name] ?? liveProfile.role_name}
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
            {ROLE_LABELS[liveProfile.role_name]}
          </span>
        </header>

        <main className="no-scrollbar flex-1 overflow-y-auto p-4 md:p-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
      <BossChatWidget profile={liveProfile} />

      <ConfirmDialog
        open={signOutOpen}
        title="Confirm Sign Out"
        message="Are you sure you want to sign out?"
        confirmLabel="Yes, Sign Out"
        variant="primary"
        loading={signingOut}
        onConfirm={handleSignOut}
        onCancel={() => setSignOutOpen(false)}
      />

      {sessionExpiredOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="session-expired-title"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="h-1.5 w-full bg-gradient-to-r from-orange-400 to-orange-600" />
            <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-orange-600">
                <Clock className="h-5 w-5" />
              </div>
              <h3 id="session-expired-title" className="text-base font-bold text-slate-900">
                Session Expired
              </h3>
            </div>
            <div className="px-5 py-4 text-sm leading-relaxed text-slate-600">
              {INACTIVITY_EXPIRED_MESSAGE}
            </div>
            <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={handleConfirmSessionExpired}
                disabled={sessionExpiredLoading}
                className="inline-flex min-w-[96px] items-center justify-center rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500 disabled:opacity-60"
              >
                {sessionExpiredLoading ? 'Signing Out...' : 'OK'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
