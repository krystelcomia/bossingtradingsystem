import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  BOSS_SESSION_COOKIE,
  SESSION_CONFLICT_MESSAGE,
  clearAuthCookies,
  isMatchingActiveSession,
} from '@/lib/session-security';

const PUBLIC_PATHS = [
  '/login',
  '/unauthorized',
  '/api/health',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/session',
  '/manifest.webmanifest',
  '/manifest.json',
  '/sw.js',
];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon.ico') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/manifest.json' ||
    pathname === '/sw.js' ||
    pathname.match(/\.(svg|png|jpg|jpeg|gif|webp)$/)
  ) {
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  const configured =
    Boolean(supabaseUrl) &&
    Boolean(supabaseKey) &&
    !supabaseUrl.includes('placeholder.supabase.co');

  if (!configured) {
    if (pathname === '/login' || pathname === '/setup') {
      return NextResponse.next();
    }
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));
  const cookieSessionId = request.cookies.get(BOSS_SESSION_COOKIE)?.value;
  const sessionValid = Boolean(
    user &&
      isMatchingActiveSession(
        user.app_metadata as Record<string, unknown> | undefined,
        cookieSessionId
      )
  );

  if (user && !sessionValid && !isPublic) {
    if (pathname.startsWith('/api/')) {
      const apiRes = NextResponse.json(
        { code: 'SESSION_CONFLICT', error: SESSION_CONFLICT_MESSAGE },
        { status: 401 }
      );
      clearAuthCookies(
        apiRes,
        request.cookies.getAll().map((c) => c.name)
      );
      return apiRes;
    }

    const url = request.nextUrl.clone();
    url.pathname = '/login';
    const meta = (user.app_metadata ?? {}) as Record<string, unknown>;
    const expiresAt = Number(meta.boss_active_session_expires_at ?? 0);
    const reason =
      meta.boss_session_conflict_at
        ? 'session_conflict'
        : expiresAt > 0 && Date.now() > expiresAt
        ? 'session_expired'
        : 'session_expired';
    url.searchParams.set('reason', reason);
    const redirectRes = NextResponse.redirect(url);
    clearAuthCookies(
      redirectRes,
      request.cookies.getAll().map((c) => c.name)
    );
    return redirectRes;
  }

  if (!user && !isPublic) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }

  if (sessionValid && pathname === '/login') {
    const url = request.nextUrl.clone();
    url.pathname = '/dashboard';
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|images/|manifest\\.webmanifest|manifest\\.json|sw\\.js).*)'],
};
