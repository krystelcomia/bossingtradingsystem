import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import {
  BOSS_SESSION_COOKIE,
  clearAuthCookies,
  isMatchingActiveSession,
} from '@/lib/session-security';

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const cookieSessionId = request.cookies.get(BOSS_SESSION_COOKIE)?.value;

    if (user) {
      const admin = createAdminClient();
      const { data: userLookup } = await admin.auth.admin.getUserById(user.id);
      const currentMeta = (userLookup?.user?.app_metadata ?? {}) as Record<string, unknown>;

      // Only clear active session lock if this caller actually owns it
      if (isMatchingActiveSession(currentMeta, cookieSessionId)) {
        await admin.auth.admin.updateUserById(user.id, {
          app_metadata: {
            ...currentMeta,
            boss_active_session_id: null,
            boss_active_session_expires_at: null,
          },
        });
      }
      await supabase.auth.signOut();
    }

    const res = NextResponse.json({ ok: true });
    clearAuthCookies(
      res,
      request.cookies.getAll().map((c) => c.name)
    );
    return res;
  } catch {
    const res = NextResponse.json({ ok: true });
    clearAuthCookies(
      res,
      request.cookies.getAll().map((c) => c.name)
    );
    return res;
  }
}
