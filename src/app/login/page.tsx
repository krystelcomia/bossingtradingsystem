'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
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
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

function ExcavatorGearLogo() {
  return (
    <svg
      viewBox="0 0 120 110"
      className="h-16 w-16 shrink-0 drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)] sm:h-20 sm:w-20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Orange Industrial Gear Arc */}
      <path
        d="M54 10L62 10L64 18C68 19 72 20.5 75.5 22.5L81.5 17L88 23.5L82.5 29.5C84.5 33 86 37 87 41L95 43V51L87 53C86.2 56.5 85 59.8 83.4 62.8L76 58C77.5 55.2 78.4 52 78.4 48.5C78.4 36.6 68.8 27 56.9 27C45 27 35.4 36.6 35.4 48.5C35.4 52.8 36.7 56.8 38.9 60.2L30.8 64.5C28.2 59.9 26.8 54.6 26.8 49L19 47V39L26.8 37C27.8 33 29.3 29.2 31.4 25.8L26 19.8L32.5 13.3L38.5 18.8C42 16.7 45.8 15.2 49.8 14.3L51.8 6.5L54 10Z"
        fill="#F97316"
      />
      {/* Excavator Silhouette */}
      <path
        d="M28 73L33 61H49L53 69H34L30 74H28V73Z"
        fill="#FFFFFF"
      />
      <rect x="26" y="75" width="32" height="7" rx="3.5" fill="#FFFFFF" />
      <path
        d="M50 67L65 42L81 51L78 56L66 49L55 68H50V67Z"
        fill="#FFFFFF"
      />
      <path
        d="M80 51L88 57L84 65L76 62L79 58L82 59L83 56L78 53L80 51Z"
        fill="#FFFFFF"
      />
      {/* Ground Swooshes */}
      <path
        d="M14 89C34 78 65 75 98 83C70 81 40 85 14 93V89Z"
        fill="#F97316"
      />
      <path
        d="M22 94C44 85 72 83 102 89C74 87 48 90 22 96V94Z"
        fill="#FB923C"
      />
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        'Supabase is not configured yet. Please set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.'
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
        return;
      }

      if (data.user) {
        const { data: profile } = await supabase
          .from('user_profiles')
          .select('is_active')
          .eq('id', data.user.id)
          .single();

        if (profile && !profile.is_active) {
          await supabase.auth.signOut();
          setError('Your account has been deactivated. Contact an Administrator.');
          return;
        }

        router.push('/dashboard');
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#0e1116] text-white">
      {/* Full-Screen Construction Sunset Background */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/images/login-bg.jpg')" }}
        aria-hidden="true"
      />

      {/* Atmospheric Dark Overlays for Readability */}
      <div
        className="absolute inset-0 bg-gradient-to-b from-[#0b101b]/75 via-transparent to-black/80"
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 bg-gradient-to-r from-[#0b101b]/65 via-transparent to-black/75"
        aria-hidden="true"
      />

      {/* Right-Side Diagonal Charcoal & Orange Geometric Accents */}
      <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-[48%] lg:block" aria-hidden="true">
        {/* Diagonal Dark Panel */}
        <div
          className="absolute inset-0 bg-[#121418]/92"
          style={{ clipPath: 'polygon(30% 0, 100% 0, 100% 100%, 4% 100%)' }}
        />
        {/* Top-Right Orange Diagonal Stripe */}
        <div
          className="absolute inset-0 bg-gradient-to-b from-orange-500 to-orange-600"
          style={{ clipPath: 'polygon(30% 0, 33% 0, 20% 24%, 17% 24%)' }}
        />
        {/* Bottom-Right Orange Diagonal Stripe */}
        <div
          className="absolute inset-0 bg-gradient-to-t from-orange-600 to-orange-500"
          style={{ clipPath: 'polygon(100% 54%, 100% 60%, 80% 100%, 74% 100%)' }}
        />
        {/* Subtle Gear Watermark Top-Right */}
        <svg
          viewBox="0 0 200 200"
          className="absolute -right-12 -top-12 h-64 w-64 text-white/[0.04]"
          fill="currentColor"
        >
          <path d="M100 22l12 2c2 8 6 15 11 21l11-5 14 14-5 11c6 5 13 9 21 11l2 12v20l-2 12c-8 2-15 6-21 11l5 11-14 14-11-5c-5 6-9 13-11 21l-12 2H80l-12-2c-2-8-6-15-11-21l-11 5-14-14 5-11c-6-5-13-9-21-11l-2-12V88l2-12c8-2 15-6 21-11l-5-11 14-14 11 5c5-6 9-13 11-21l12-2h20zm-10 46a32 32 0 100 64 32 32 0 000-64z" />
        </svg>
      </div>

      {/* Main Content Grid */}
      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1440px] flex-col justify-between px-5 py-8 sm:px-10 lg:flex-row lg:items-stretch lg:px-14 lg:py-10">
        {/* LEFT SECTION: Branding & Highlights */}
        <div className="flex flex-col justify-between lg:w-[56%] lg:pr-8">
          {/* Top Brand Lockup */}
          <div className="pt-2 sm:pt-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <ExcavatorGearLogo />
              <div>
                <h1 className="text-3xl font-extrabold italic tracking-tight text-white drop-shadow-md sm:text-4xl xl:text-5xl">
                  BossTrading<span className="text-orange-500">System</span>
                </h1>
                <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-200 drop-shadow sm:text-xs">
                  BUSINESS INVENTORY &amp; HEAVY EQUIPMENT MANAGEMENT
                </p>
              </div>
            </div>

            {/* Tagline with Orange Divider Lines */}
            <div className="mt-5 flex max-w-lg items-center gap-4 sm:mt-6">
              <span className="h-[2px] flex-1 bg-gradient-to-r from-transparent to-orange-500" />
              <span className="text-sm font-medium italic tracking-wide text-slate-100 drop-shadow sm:text-base">
                Manage. Track. Grow.
              </span>
              <span className="h-[2px] flex-1 bg-gradient-to-l from-transparent to-orange-500" />
            </div>
          </div>

          {/* Bottom Feature Highlights (Desktop) */}
          <div className="mt-8 hidden lg:block">
            <div className="grid grid-cols-4 divide-x divide-white/25 rounded-lg bg-black/35 px-2 py-4 backdrop-blur-[2px]">
              <div className="flex flex-col items-center px-3 text-center">
                <Package className="mb-2 h-6 w-6 text-white" />
                <span className="text-xs font-medium leading-tight text-slate-100">
                  Inventory
                  <br />
                  Management
                </span>
              </div>
              <div className="flex flex-col items-center px-3 text-center">
                <Truck className="mb-2 h-6 w-6 text-white" />
                <span className="text-xs font-medium leading-tight text-slate-100">
                  Fleet &amp; Equipment
                  <br />
                  Tracking
                </span>
              </div>
              <div className="flex flex-col items-center px-3 text-center">
                <Wrench className="mb-2 h-6 w-6 text-white" />
                <span className="text-xs font-medium leading-tight text-slate-100">
                  Parts &amp; Maintenance
                  <br />
                  Control
                </span>
              </div>
              <div className="flex flex-col items-center px-3 text-center">
                <BarChart3 className="mb-2 h-6 w-6 text-white" />
                <span className="text-xs font-medium leading-tight text-slate-100">
                  Comprehensive
                  <br />
                  Reporting
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT SECTION: Glass Login Card */}
        <div className="my-8 flex flex-col items-center justify-center lg:my-0 lg:w-[44%] lg:pl-8">
          <div className="w-full max-w-[420px]">
            {!isConfigured && (
              <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-950/70 p-3.5 text-xs text-amber-200 backdrop-blur-md">
                <p className="font-semibold text-amber-300">Supabase Setup Required</p>
                <p className="mt-1 leading-relaxed">
                  Configure <code className="text-white">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                  <code className="text-white">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in your environment variables.
                </p>
              </div>
            )}

            {/* Glassmorphic Card */}
            <div className="relative overflow-hidden rounded-2xl border border-orange-400/35 bg-gradient-to-b from-[#2b2016]/75 via-[#17191e]/85 to-[#121418]/90 p-7 shadow-[0_20px_60px_rgba(0,0,0,0.65),0_0_40px_rgba(249,115,22,0.16)] backdrop-blur-xl sm:p-9">
              {/* Top Orange Subtle Glow */}
              <div
                className="pointer-events-none absolute inset-x-0 -top-20 h-40 bg-orange-500/20 blur-3xl"
                aria-hidden="true"
              />

              {/* Circular Hard-Hat Badge */}
              <div className="relative mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-[0_6px_24px_rgba(249,115,22,0.45)] ring-4 ring-orange-500/20">
                <HardHat className="h-8 w-8" strokeWidth={2.2} />
              </div>

              <div className="relative text-center">
                <h2 className="text-2xl font-bold tracking-tight text-white sm:text-[26px]">
                  Welcome Back!
                </h2>
                <p className="mt-1 text-sm text-slate-300">Sign in to your account</p>
              </div>

              <form onSubmit={handleSubmit} className="relative mt-6 space-y-4">
                {error && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/15 p-3 text-xs text-red-200 sm:text-sm">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                    <span>{error}</span>
                  </div>
                )}

                <div>
                  <label htmlFor="login-email" className="sr-only">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email Address"
                      className="w-full rounded-lg border border-white/20 bg-white/[0.06] py-3 pl-10 pr-4 text-sm text-white placeholder-slate-400 transition-colors focus:border-orange-500 focus:bg-white/[0.1] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="login-password" className="sr-only">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password"
                      className="w-full rounded-lg border border-white/20 bg-white/[0.06] py-3 pl-10 pr-10 text-sm text-white placeholder-slate-400 transition-colors focus:border-orange-500 focus:bg-white/[0.1] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 transition-colors hover:text-white"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 py-3 text-sm font-semibold text-white shadow-[0_6px_20px_rgba(249,115,22,0.4)] transition-all hover:from-orange-400 hover:to-orange-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <LogIn className="h-4 w-4" />
                  <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                </button>
              </form>

              <p className="relative mt-5 text-center text-xs tracking-wide text-slate-400">
                Secure &bull; Reliable &bull; Efficient
              </p>
            </div>

            <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-slate-300/90 drop-shadow">
              <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>Authorized personnel only. All inventory &amp; fleet transactions are logged.</span>
            </p>
          </div>
        </div>

        {/* Mobile Feature Highlights */}
        <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-black/45 p-4 backdrop-blur-sm lg:hidden">
          <div className="flex items-center gap-2.5 text-xs text-slate-100">
            <Package className="h-4 w-4 shrink-0 text-orange-400" />
            <span>Inventory Management</span>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-slate-100">
            <Truck className="h-4 w-4 shrink-0 text-orange-400" />
            <span>Fleet &amp; Equipment Tracking</span>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-slate-100">
            <Wrench className="h-4 w-4 shrink-0 text-orange-400" />
            <span>Parts &amp; Maintenance Control</span>
          </div>
          <div className="flex items-center gap-2.5 text-xs text-slate-100">
            <BarChart3 className="h-4 w-4 shrink-0 text-orange-400" />
            <span>Comprehensive Reporting</span>
          </div>
        </div>
      </div>
    </div>
  );
}
