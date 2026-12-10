import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ActivityLogsClient } from '@/components/ActivityLogsClient';
import type { ActivityLog } from '@/lib/types';

export default async function ActivityLogsPage() {
  await requireAuth();
  const supabase = await createClient();

  const { data } = await supabase
    .from('activity_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  return <ActivityLogsClient initialLogs={(data ?? []) as ActivityLog[]} />;
}
