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
  Loader2,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

function BrandLogo() {
  return (
    <svg
      viewBox="0 0 120 100"
      className="h-16 w-20 shrink-0 sm:h-20 sm:w-24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Orange gear arc */}
      <path
        d="M60 10 L65 16 A32 32 0 0 1 73 18 L79 13 L87 19 L84 26 A32 32 0 0 1 90 33 L97 32 L101 41 L95 46 A32 32 0 0 1 96 54 L103 58 L100 67 L92 66 A32 32 0 0 1 88 73 L92 79 L84 84 L79 78 A32 32 0 0 1 41 78 L36 84 L28 79 L32 73 A32 32 0 0 1 28 66 L20 67 L17 58 L24 54 A32 32 0 0 1 25 46 L19 41 L23 32 L30 33 A32 32 0 0 1 36 26 L33 19 L41 13 L47 18 A32 32 0 0 1 55 16 Z"
        fill="#f97316"
        opacity="0.92"
      />
      <circle cx="60" cy="50" r="24" fill="#13161c" />
      {/* Excavator silhouette */}
      <path
        d="M36 60 H62 V50 H52 L48 44 H38 V52 L36 60 Z"
        fill="#ffffff"
      />
      <rect x="33" y="61" width="32" height="6" rx="3" fill="#ffffff" />
      <path
        d="M55 46 L68 30 L82 40 L78 46 L67 38 L59 48 Z"
        fill="#ffffff"
      />
      <path d="M81 42 L88 50 L82 54 L76 47 Z" fill="#f97316" />
      {/* Ground swoosh */}
      <path
        d="M14 78 Q56 64 98 76 Q60 72 14 84 Z"
        fill="#f97316"
      />
    </svg>
  );
}

const FEATURES = [
  { icon: Package, line1: 'Inventory', line2: 'Management' },
  { icon: Truck, line1: 'Fleet & Equipment', line2: 'Tracking' },
  { icon: Wrench, line1: 'Parts & Maintenance', line2: 'Control' },
  { icon: BarChart3, line1: 'Comprehensive', line2: 'Reporting' },
];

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
          </div>

          {/* Bottom 4 Feature Highlights (visible on desktop/tablet bottom-left, compact on mobile) */}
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

            <div className="mt-4 flex items-center justify-center gap-2 text-center text-xs text-slate-400">
              <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>Authorized personnel only. All inventory &amp; fleet transactions are logged.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
