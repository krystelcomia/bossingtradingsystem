import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { ReportsClient } from '@/components/ReportsClient';
import type { Category } from '@/lib/types';

export default async function ReportsPage() {
  await requireAuth(['admin', 'viewer']);
  const supabase = await createClient();

  const { data: categories } = await supabase
    .from('categories')
    .select('*')
    .eq('is_archived', false)
    .order('name');

  return <ReportsClient categories={(categories ?? []) as Category[]} />;
}
