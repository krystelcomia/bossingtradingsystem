'use client';

import { useState, useEffect } from 'react';
import {
  HardHat,
  Lock,
  Mail,
  AlertCircle,
  Eye,
  EyeOff,
  LogIn,
  Package,
  Truck,
  Wrench,
  BarChart3,
  Loader2,
  Download,
  X,
  CheckCircle2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function BrandLogo() {
  return (
    <div className="relative h-16 w-24 shrink-0 sm:h-20 sm:w-28">
      <img
        src="/images/boss-logo.png"
        alt="BossTradingSystem Official Logo"
        className="h-full w-full object-contain drop-shadow-[0_4px_14px_rgba(0,0,0,0.6)]"
      />
    </div>
  );
}

const FEATURES = [
  { icon: Package, line1: 'Inventory', line2: 'Management' },
  { icon: Truck, line1: 'Fleet & Equipment', line2: 'Tracking' },
  { icon: Wrench, line1: 'Parts & Maintenance', line2: 'Control' },
  { icon: BarChart3, line1: 'Comprehensive', line2: 'Reporting' },
];

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(false);
  const [installingApp, setInstallingApp] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);
  const [showManualGuide, setShowManualGuide] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsStandalone(true);
      return;
    }

    if (window.__bossDeferredPrompt) {
      setDeferredPrompt(window.__bossDeferredPrompt as BeforeInstallPromptEvent);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleGlobalPrompt = (e: Event) => {
      const detail = (e as CustomEvent<BeforeInstallPromptEvent>).detail;
      if (detail) setDeferredPrompt(detail);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setInstallSuccess(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('boss:install-available', handleGlobalPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('boss:app-installed', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('boss:install-available', handleGlobalPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('boss:app-installed', handleAppInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!deferredPrompt || installingApp) return;
    setInstallingApp(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredPrompt(null);
        setInstallSuccess(true);
      }
    } catch {
      // Ignore canceled or unsupported prompt errors
    } finally {
      setInstallingApp(false);
    }
  };

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const isConfigured =
    Boolean(supabaseUrl) && !supabaseUrl.includes('placeholder.supabase.co');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    if (!isConfigured) {
      setError(
        'Supabase is not configured yet. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.'
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (signInError) {
        setError(signInError.message);
        setLoading(false);
        return;
      }

      if (!data.user) {
        setError('Unable to sign in. Please check your credentials and try again.');
        setLoading(false);
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from('user_profiles')
        .select('role_name, is_active')
        .eq('id', data.user.id)
        .single();

      if (profileError || !profile || !profile.is_active) {
        await supabase.auth.signOut();
        setError(
          profileError
            ? 'Unable to verify your account profile. Contact an Administrator.'
            : 'Your account has been suspended or deactivated. Contact an Administrator.'
        );
        setLoading(false);
        return;
      }

      const dest =
        profile.role_name === 'admin'
          ? '/dashboard'
          : profile.role_name === 'staff'
          ? '/staff/dashboard'
          : '/viewer/dashboard';
      window.location.assign(dest);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#0c0e12] text-white">
      {/* Full-screen sunset construction background */}
      <img
        src="/images/login-bg.jpg"
        alt="Construction site heavy equipment at sunset"
        fetchPriority="high"
        loading="eager"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
      />

      {/* Atmospheric contrast overlays */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/75 via-black/25 to-black/85" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/65 via-transparent to-black/80" />

      {/* Right-side diagonal industrial dark + orange geometric overlays */}
      <div
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-[46%] lg:block"
        style={{
          clipPath: 'polygon(30% 0, 100% 0, 100% 100%, 0% 100%)',
          background: 'linear-gradient(145deg, rgba(16,18,23,0.92) 0%, rgba(10,12,16,0.98) 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-[46.6%] lg:block"
        style={{
          clipPath: 'polygon(29.2% 0, 31% 0, 1.8% 100%, 0% 100%)',
          background: 'linear-gradient(180deg, #fb923c 0%, #ea580c 55%, rgba(234,88,12,0.15) 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute bottom-0 right-0 hidden h-64 w-64 lg:block"
        style={{
          clipPath: 'polygon(100% 25%, 100% 100%, 35% 100%)',
          background: 'linear-gradient(135deg, rgba(249,115,22,0.9) 0%, rgba(194,65,12,0.95) 100%)',
        }}
      />
      {/* Subtle gear watermark in top-right */}
      <svg
        viewBox="0 0 200 200"
        className="pointer-events-none absolute -right-14 -top-14 hidden h-64 w-64 text-white/[0.04] lg:block"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M100 18 L112 34 A66 66 0 0 1 130 40 L146 28 L162 42 L154 60 A66 66 0 0 1 164 78 L182 82 L182 104 L164 110 A66 66 0 0 1 154 128 L162 146 L146 160 L130 148 A66 66 0 0 1 112 154 L100 170 L88 154 A66 66 0 0 1 70 148 L54 160 L38 146 L46 128 A66 66 0 0 1 36 110 L18 104 L18 82 L36 78 A66 66 0 0 1 46 60 L38 42 L54 28 L70 40 A66 66 0 0 1 88 34 Z M100 62 A34 34 0 1 0 100 130 A34 34 0 1 0 100 62 Z" />
      </svg>

      {/* Main Content Grid */}
      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1400px] flex-col justify-between px-5 py-8 sm:px-10 lg:flex-row lg:items-center lg:gap-12 lg:px-14">
        {/* LEFT SECTION: Branding + Tagline + Bottom Features */}
        <div className="flex flex-col justify-between lg:min-h-[82vh] lg:w-[56%] lg:py-4">
          <div className="pt-2 sm:pt-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <BrandLogo />
              <div>
                <h1 className="text-3xl font-extrabold italic tracking-tight text-white drop-shadow-md sm:text-5xl">
                  BossTrading<span className="text-[#f97316]">System</span>
                </h1>
                <p className="mt-1 text-[11px] font-semibold uppercase italic tracking-[0.14em] text-slate-200/95 sm:text-sm">
                  Business Inventory &amp; Heavy Equipment Management
                </p>
              </div>
            </div>

            {/* Tagline with glowing orange divider lines */}
            <div className="mt-5 flex max-w-xl items-center gap-4 sm:mt-6">
              <div className="h-[2px] flex-1 bg-gradient-to-r from-transparent via-orange-500 to-orange-400" />
              <span className="text-sm font-medium italic tracking-wide text-slate-100 sm:text-lg">
                Manage. Track. Grow.
              </span>
              <div className="h-[2px] flex-1 bg-gradient-to-l from-transparent via-orange-500 to-orange-400" />
            </div>

            {/* PWA Install App Prompt (Left Side below tagline, above bottom features) */}
            {!isStandalone && !installDismissed && !installSuccess && (
              <div className="mt-5 max-w-md rounded-2xl border border-orange-400/35 bg-gradient-to-br from-[#171b26]/90 via-[#11151e]/92 to-[#0b0e14]/95 p-4 text-white shadow-[0_20px_50px_rgba(0,0,0,0.65),0_0_28px_rgba(249,115,22,0.14)] backdrop-blur-xl">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-orange-400/30 bg-black/45 p-1.5 shadow-inner">
                    <img
                      src="/images/boss-logo.png"
                      alt="BOSS Trading App Icon"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-block rounded-md border border-orange-400/30 bg-orange-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-300">
                        App Available
                      </span>
                      <button
                        type="button"
                        onClick={() => setInstallDismissed(true)}
                        aria-label="Dismiss install prompt"
                        className="rounded-md p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <h2 className="mt-1.5 text-sm font-bold tracking-tight text-white sm:text-base">
                      Install BOSS Trading App
                    </h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
                      Download to your home screen or desktop for fast, app-ready access anytime.
                    </p>

                    {deferredPrompt ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={installingApp}
                          onClick={handleInstallApp}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#ff7a00] to-[#f25c05] px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(249,115,22,0.35)] transition hover:from-[#ff8c1a] hover:to-[#ff6b14] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {installingApp ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          {installingApp ? 'Installing...' : 'Install App'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setInstallDismissed(true)}
                          className="rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                        >
                          Later
                        </button>
                      </div>
                    ) : (
                      <div className="mt-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowManualGuide((v) => !v)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#ff7a00] to-[#f25c05] px-3.5 py-2 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(249,115,22,0.35)] transition hover:from-[#ff8c1a] hover:to-[#ff6b14]"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {showManualGuide ? 'Hide Install Guide' : 'How to Install App'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setInstallDismissed(true)}
                            className="rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                          >
                            Later
                          </button>
                        </div>
                        {showManualGuide && (
                          <p className="rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-[11px] leading-relaxed text-slate-200">
                            In Chrome/Edge, click the <strong className="text-orange-300">Install</strong> icon in the address bar or open <strong className="text-orange-300">Menu (&vellip;) &rarr; Install BOSS TRADING</strong>. On iPhone/iPad Safari, tap <strong className="text-orange-300">Share &rarr; Add to Home Screen</strong>.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {installSuccess && (
              <div className="mt-5 flex max-w-md items-center gap-2.5 rounded-xl border border-emerald-400/35 bg-emerald-950/85 px-4 py-3 text-xs font-medium text-emerald-200 backdrop-blur-md">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>BOSS Trading App has been installed on your device.</span>
              </div>
            )}
          </div>

          {/* Bottom 4 Feature Highlights */}
          <div className="mt-8 grid grid-cols-2 gap-3 rounded-xl bg-black/35 p-3 backdrop-blur-sm sm:grid-cols-4 sm:gap-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none lg:mt-auto">
            {FEATURES.map((feat, idx) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.line1}
                  className={`flex flex-col items-center px-3 py-2 text-center ${
                    idx < FEATURES.length - 1 ? 'sm:border-r sm:border-orange-500/40' : ''
                  }`}
                >
                  <Icon className="mb-1.5 h-6 w-6 text-white drop-shadow" strokeWidth={1.9} />
                  <span className="text-xs font-medium leading-tight text-slate-100 drop-shadow">
                    {feat.line1}
                  </span>
                  <span className="text-xs font-medium leading-tight text-slate-200/90 drop-shadow">
                    {feat.line2}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT SECTION: Glassmorphic Login Card */}
        <div className="mt-8 flex flex-col items-center justify-center lg:mt-0 lg:w-[44%]">
          <div className="w-full max-w-[410px]">
            {!isConfigured && (
              <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-950/70 p-3.5 text-xs text-amber-200 backdrop-blur-md">
                <p className="font-semibold text-amber-300">Supabase Setup Required</p>
                <p className="mt-1 leading-relaxed">
                  Configure <code className="text-white">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                  <code className="text-white">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in{' '}
                  <code className="text-white">.env.local</code> or Vercel Environment Variables.
                </p>
              </div>
            )}

            <div className="rounded-2xl border border-orange-400/35 bg-gradient-to-b from-[#3d2310]/70 via-[#1b1815]/80 to-[#111317]/90 p-7 shadow-[0_24px_60px_rgba(0,0,0,0.75),0_0_45px_rgba(249,115,22,0.14)] backdrop-blur-xl sm:p-9">
              {/* Top Orange Circular Hard-Hat Icon */}
              <div className="flex flex-col items-center text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-b from-[#ff8a1e] to-[#ea580c] text-white shadow-[0_8px_24px_rgba(249,115,22,0.45)] ring-4 ring-orange-500/20">
                  <HardHat className="h-8 w-8" strokeWidth={2.2} />
                </div>
                <h2 className="text-2xl font-bold tracking-tight text-white sm:text-[28px]">
                  Welcome Back!
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  Sign in to your account
                </p>
              </div>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {error && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/60 p-3 text-xs text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email Address"
                    aria-label="Email Address"
                    className="dark-input w-full rounded-lg border border-white/15 bg-black/35 py-3 pl-10 pr-4 text-sm text-white placeholder-slate-400 transition-colors focus:border-orange-500 focus:bg-black/50 focus:outline-none focus:ring-1 focus:ring-orange-500/50"
                  />
                </div>

                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    aria-label="Password"
                    className="dark-input w-full rounded-lg border border-white/15 bg-black/35 py-3 pl-10 pr-11 text-sm text-white placeholder-slate-400 transition-colors focus:border-orange-500 focus:bg-black/50 focus:outline-none focus:ring-1 focus:ring-orange-500/50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 transition-colors hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#ff7a00] to-[#f25c05] py-3 text-base font-semibold text-white shadow-[0_8px_24px_rgba(249,115,22,0.35)] transition-all hover:from-[#ff8c1a] hover:to-[#ff6b14] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>Signing In...</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="h-5 w-5" />
                      <span>Sign In</span>
                    </>
                  )}
                </button>
              </form>

              <p className="mt-5 text-center text-xs tracking-wide text-slate-300/80">
                Secure &bull; Reliable &bull; Efficient
              </p>
            </div>

            <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] leading-none text-slate-400 sm:whitespace-nowrap">
              <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>Authorized personnel only. All inventory &amp; fleet transactions are logged.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
