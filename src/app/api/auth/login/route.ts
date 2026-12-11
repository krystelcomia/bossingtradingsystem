import { randomUUID } from 'node:crypto';
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getDashboardPathForRole } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/server';
import type { UserRole } from '@/lib/types';
import {
  BOSS_SESSION_COOKIE,
  SESSION_CONFLICT_MESSAGE,
  SESSION_TTL_MS,
  clearAuthCookies,
  hasActiveSessionInMetadata,
  withUserLoginLock,
} from '@/lib/session-security';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };

    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Please enter both your email address and password.' },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
    if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes('placeholder.supabase.co')) {
      return NextResponse.json(
        { error: 'Supabase is not configured yet.' },
        { status: 500 }
      );
    }

    const pendingCookies: Array<{
      name: string;
      value: string;
      options: Record<string, unknown>;
    }> = [];

    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const c of cookiesToSet) {
            pendingCookies.push({
              name: c.name,
              value: c.value,
              options: (c.options ?? {}) as Record<string, unknown>,
            });
          }
        },
      },
    });

    return await withUserLoginLock(email, async () => {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError || !data.user || !data.session) {
        return NextResponse.json(
          { error: signInError?.message || 'Invalid login credentials.' },
          { status: 401 }
        );
      }

      const userId = data.user.id;
      const accessToken = data.session.access_token;
      const admin = createAdminClient();

      // Verify profile and active account status
      const { data: profile, error: profileError } = await admin
        .from('user_profiles')
        .select('role_name, is_active')
        .eq('id', userId)
        .single();

      if (profileError || !profile || !profile.is_active) {
        await admin.auth.admin.signOut(accessToken, 'local');
        const res = NextResponse.json(
          {
            error: profileError
              ? 'Unable to verify your account profile. Contact an Administrator.'
              : 'Your account has been suspended or deactivated. Contact an Administrator.',
          },
          { status: 403 }
        );
        clearAuthCookies(
          res,
          request.cookies.getAll().map((c) => c.name)
        );
        return res;
      }

      // Check authoritative backend session state
      const { data: userLookup, error: lookupError } = await admin.auth.admin.getUserById(userId);
      if (lookupError || !userLookup?.user) {
        await admin.auth.admin.signOut(accessToken, 'local');
        return NextResponse.json(
          { error: 'Unable to verify active session state.' },
          { status: 500 }
        );
      }

      const currentMeta = (userLookup.user.app_metadata ?? {}) as Record<string, unknown>;

      if (hasActiveSessionInMetadata(currentMeta)) {
        // Simultaneous login conflict detected: invalidate BOTH existing and newly created sessions
        await admin.auth.admin.updateUserById(userId, {
          app_metadata: {
            ...currentMeta,
            boss_active_session_id: null,
            boss_active_session_expires_at: null,
            boss_session_conflict_at: new Date().toISOString(),
          },
        });

        // Globally revoke all refresh tokens / sessions for this user in Supabase Auth
        await admin.auth.admin.signOut(accessToken, 'global');

        // Touch user_profiles.updated_at to wake up active Realtime listeners immediately
        await admin
          .from('user_profiles')
          .update({ updated_at: new Date().toISOString() })
          .eq('id', userId);

        const conflictRes = NextResponse.json(
          {
            code: 'SESSION_CONFLICT',
            error: SESSION_CONFLICT_MESSAGE,
          },
          { status: 409 }
        );
        clearAuthCookies(
          conflictRes,
          request.cookies.getAll().map((c) => c.name)
        );
        return conflictRes;
      }

      // Claim single active session
      const newSessionId = randomUUID();
      const expiresAt = Date.now() + SESSION_TTL_MS;

      const { error: claimError } = await admin.auth.admin.updateUserById(userId, {
        app_metadata: {
          ...currentMeta,
          boss_active_session_id: newSessionId,
          boss_active_session_expires_at: expiresAt,
          boss_session_conflict_at: null,
        },
      });

      if (claimError) {
        await admin.auth.admin.signOut(accessToken, 'local');
        return NextResponse.json(
          { error: 'Failed to establish secure session. Please try again.' },
          { status: 500 }
        );
      }

      // Double-check against cross-instance near-simultaneous race condition
      await new Promise((r) => setTimeout(r, 40));
      const { data: verifyLookup } = await admin.auth.admin.getUserById(userId);
      const verifyMeta = (verifyLookup?.user?.app_metadata ?? {}) as Record<string, unknown>;
      if (verifyMeta.boss_active_session_id !== newSessionId) {
        await admin.auth.admin.updateUserById(userId, {
          app_metadata: {
            ...verifyMeta,
            boss_active_session_id: null,
            boss_active_session_expires_at: null,
            boss_session_conflict_at: new Date().toISOString(),
          },
        });
        await admin.auth.admin.signOut(accessToken, 'global');
        await admin
          .from('user_profiles')
          .update({ updated_at: new Date().toISOString() })
          .eq('id', userId);

        const raceRes = NextResponse.json(
          {
            code: 'SESSION_CONFLICT',
            error: SESSION_CONFLICT_MESSAGE,
          },
          { status: 409 }
        );
        clearAuthCookies(
          raceRes,
          request.cookies.getAll().map((c) => c.name)
        );
        return raceRes;
      }

      const redirectTo = getDashboardPathForRole(profile.role_name as UserRole);
      const okRes = NextResponse.json({ ok: true, redirectTo });

      for (const c of pendingCookies) {
        okRes.cookies.set(c.name, c.value, c.options);
      }

      okRes.cookies.set(BOSS_SESSION_COOKIE, newSessionId, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: Math.floor(SESSION_TTL_MS / 1000),
      });

      return okRes;
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to sign in.' },
      { status: 500 }
    );
  }
}
