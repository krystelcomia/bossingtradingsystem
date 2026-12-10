import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { AdminUsersClient } from '@/components/AdminUsersClient';
import type { UserProfile } from '@/lib/types';

export default async function AdminUsersPage() {
  const profile = await requireAuth(['admin']);
  const supabase = await createClient();

  const { data } = await supabase
    .from('user_profiles')
    .select('*')
    .order('created_at', { ascending: false });

  return (
    <AdminUsersClient
      initialUsers={(data ?? []) as UserProfile[]}
      currentUserId={profile.id}
    />
  );
}
