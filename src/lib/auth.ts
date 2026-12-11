import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { BOSS_SESSION_COOKIE, isMatchingActiveSession } from '@/lib/session-security';
import type { UserProfile, UserRole } from '@/lib/types';

export const getCurrentUserProfile = cache(async (): Promise<UserProfile | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const cookieStore = await cookies();
  const cookieSessionId = cookieStore.get(BOSS_SESSION_COOKIE)?.value;
  if (!isMatchingActiveSession(user.app_metadata as Record<string, unknown> | undefined, cookieSessionId)) {
    return null;
  }

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (!profile || !profile.is_active) return null;
  return profile as UserProfile;
});

export async function requireAuth(allowedRoles?: UserRole[]): Promise<UserProfile> {
  const profile = await getCurrentUserProfile();
  if (!profile) {
    redirect('/login');
  }
  if (allowedRoles && !allowedRoles.includes(profile.role_name)) {
    redirect('/unauthorized');
  }
  return profile;
}

export function canWrite(role: UserRole): boolean {
  return role === 'admin' || role === 'staff';
}

export function isAdmin(role: UserRole): boolean {
  return role === 'admin';
}

export function getDashboardPathForRole(role: UserRole): string {
  switch (role) {
    case 'admin':
      return '/dashboard';
    case 'staff':
      return '/staff/dashboard';
    case 'viewer':
    default:
      return '/viewer/dashboard';
  }
}
