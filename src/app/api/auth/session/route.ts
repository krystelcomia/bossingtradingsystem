import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import {
  BOSS_SESSION_COOKIE,
  SESSION_CONFLICT_MESSAGE,
  clearAuthCookies,
  isMatchingActiveSession,
} from '@/lib/session-security';

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const cookieSessionId = request.cookies.get(BOSS_SESSION_COOKIE)?.value;

    if (!user) {
      const res = NextResponse.json(
        { valid: false, reason: 'session_conflict', error: SESSION_CONFLICT_MESSAGE },
        { status: 401 }
      );
      clearAuthCookies(
        res,
        request.cookies.getAll().map((c) => c.name)
      );
      return res;
    }

    const admin = createAdminClient();
    const { data: userLookup } = await admin.auth.admin.getUserById(user.id);
    const meta = (userLookup?.user?.app_metadata ?? {}) as Record<string, unknown>;

    if (!isMatchingActiveSession(meta, cookieSessionId)) {
      const reason = meta.boss_session_conflict_at ? 'session_conflict' : 'session_expired';
      const res = NextResponse.json(
        {
          valid: false,
          reason,
          error: SESSION_CONFLICT_MESSAGE,
        },
        { status: 401 }
      );
      clearAuthCookies(
        res,
        request.cookies.getAll().map((c) => c.name)
      );
      return res;
    }

    return NextResponse.json({ valid: true });
  } catch {
    return NextResponse.json({ valid: false, reason: 'session_expired' }, { status: 401 });
  }
}
