import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActivityLogsClient } from '@/components/ActivityLogsClient';
import type { ActivityLog } from '@/lib/types';

export default async function ActivityLogsPage() {
  const profile = await requireAuth(['admin', 'staff']);
  const supabase = await createClient();

  let query = supabase
    .from('activity_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (profile.role_name === 'staff') {
    query = query.eq('user_id', profile.id);
  }

  const { data } = await query;

  return <ActivityLogsClient initialLogs={(data ?? []) as ActivityLog[]} />;
}
