import type { NextResponse } from 'next/server';

export const BOSS_SESSION_COOKIE = 'boss_session_id';
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
export const SESSION_CONFLICT_MESSAGE =
  'Your session has expired because this account was accessed from another device or location. Please log in again.';
export const INACTIVITY_EXPIRED_MESSAGE =
  'Your session has expired due to inactivity. Please log in again to continue.';

export interface SessionAppMetadata {
  boss_active_session_id?: string | null;
  boss_active_session_expires_at?: number | null;
  boss_session_conflict_at?: string | null;
  [key: string]: unknown;
}

export function hasActiveSessionInMetadata(
  appMetadata: Record<string, unknown> | undefined | null
): boolean {
  if (!appMetadata) return false;
  const activeId = appMetadata.boss_active_session_id;
  const expiresAt = Number(appMetadata.boss_active_session_expires_at ?? 0);
  if (typeof activeId !== 'string' || !activeId) return false;
  if (expiresAt > 0 && Date.now() > expiresAt) return false;
  return true;
}

export function isMatchingActiveSession(
  appMetadata: Record<string, unknown> | undefined | null,
  cookieSessionId: string | undefined | null
): boolean {
  if (!cookieSessionId || !appMetadata) return false;
  const activeId = appMetadata.boss_active_session_id;
  const expiresAt = Number(appMetadata.boss_active_session_expires_at ?? 0);
  if (typeof activeId !== 'string' || !activeId) return false;
  if (expiresAt > 0 && Date.now() > expiresAt) return false;
  return activeId === cookieSessionId;
}

export function clearAuthCookies(
  response: NextResponse,
  cookieNames: string[]
): void {
  response.cookies.set(BOSS_SESSION_COOKIE, '', {
    path: '/',
    maxAge: 0,
    httpOnly: true,
    sameSite: 'lax',
  });
  for (const name of cookieNames) {
    if (name.startsWith('sb-') || name === BOSS_SESSION_COOKIE) {
      response.cookies.set(name, '', {
        path: '/',
        maxAge: 0,
      });
    }
  }
}

const loginLocks = new Map<string, Promise<unknown>>();

export async function withUserLoginLock<T>(
  key: string,
  fn: () => Promise<T>
): Promise<T> {
  const prev = loginLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => next);
  loginLocks.set(key, chained);

  try {
    await prev;
    return await fn();
  } finally {
    release();
    if (loginLocks.get(key) === chained) {
      loginLocks.delete(key);
    }
  }
}
