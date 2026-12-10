'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Eye, Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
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
    <div className="flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#0c0e12]">
      {/* Exact 16:9 stage locked to the 1024x576 reference image proportions */}
      <div className="relative w-full max-w-[calc(100vh*16/9)] aspect-video select-none shadow-2xl">
        {/* Exact unmodified reference image */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/login-ref.jpg"
          alt="BossTradingSystem — Business Inventory & Heavy Equipment Management"
          className="h-full w-full object-fill"
          draggable={false}
        />

        {/* Interactive Form Overlay aligned to exact pixel coordinates */}
        <form onSubmit={handleSubmit} noValidate>
          {error && (
            <div
              role="alert"
              style={{ left: '64.45%', top: '38.2%', width: '28.91%' }}
              className="absolute z-20 flex items-start gap-1.5 rounded-md border border-red-500/60 bg-[#1a0b0b]/95 px-2.5 py-1.5 text-[11px] leading-snug text-red-200 shadow-lg backdrop-blur-sm sm:text-xs"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Email Address Input (preserves baked-in mail icon on left) */}
          <label htmlFor="login-email" className="sr-only">
            Email Address
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onFocus={() => setEmailFocused(true)}
            onBlur={() => setEmailFocused(false)}
            placeholder={emailFocused ? 'Email Address' : ''}
            style={{
              left: '68.6%',
              top: '45.3%',
              width: '24.1%',
              height: '5.9%',
            }}
            className={`absolute z-10 rounded px-1.5 text-[clamp(10px,1.1vw,15px)] text-white placeholder-slate-400 focus:outline-none ${
              email || emailFocused ? 'bg-[#212429]' : 'bg-transparent'
            }`}
          />

          {/* Password Input (preserves baked-in lock icon on left and eye icon on right) */}
          <label htmlFor="login-password" className="sr-only">
            Password
          </label>
          <input
            id="login-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onFocus={() => setPasswordFocused(true)}
            onBlur={() => setPasswordFocused(false)}
            placeholder={passwordFocused ? 'Password' : ''}
            style={{
              left: '68.6%',
              top: '54.6%',
              width: '21.0%',
              height: '5.9%',
            }}
            className={`absolute z-10 rounded px-1.5 text-[clamp(10px,1.1vw,15px)] text-white placeholder-slate-400 focus:outline-none ${
              password || passwordFocused ? 'bg-[#212429]' : 'bg-transparent'
            }`}
          />

          {/* Show / Hide Password Toggle aligned over baked-in eye icon */}
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            title={showPassword ? 'Hide password' : 'Show password'}
            style={{
              left: '89.9%',
              top: '54.3%',
              width: '3.2%',
              height: '6.4%',
            }}
            className="absolute z-10 flex cursor-pointer items-center justify-center rounded transition-colors hover:bg-white/10 focus:outline-none"
          >
            {showPassword && (
              <span className="flex h-full w-full items-center justify-center rounded bg-[#212429]">
                <Eye className="h-3.5 w-3.5 text-orange-400 sm:h-4 sm:w-4" />
              </span>
            )}
          </button>

          {/* Sign In Button aligned over baked-in orange gradient button */}
          <button
            type="submit"
            disabled={loading}
            aria-label="Sign In"
            style={{
              left: '64.45%',
              top: '63.89%',
              width: '28.91%',
              height: '6.60%',
            }}
            className={`absolute z-10 flex cursor-pointer items-center justify-center gap-2 rounded-lg text-[clamp(11px,1.15vw,16px)] font-semibold text-white transition-all focus:outline-none focus:ring-2 focus:ring-orange-300/70 ${
              loading
                ? 'cursor-not-allowed bg-gradient-to-r from-orange-500 to-orange-600'
                : 'bg-transparent hover:bg-white/10 active:bg-black/15'
            }`}
          >
            {loading && (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Signing in...</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
