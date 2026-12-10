import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { CategoriesClient } from '@/components/CategoriesClient';
import type { Category } from '@/lib/types';

export default async function CategoriesPage() {
  const profile = await requireAuth(['admin', 'viewer']);
  const supabase = await createClient();

  const [{ data: categories }, { data: items }] = await Promise.all([
    supabase.from('categories').select('*').order('name', { ascending: true }),
    supabase.from('inventory_items').select('id, category_id, is_archived'),
  ]);

  const countMap = new Map<string, number>();
  (items ?? []).forEach((it) => {
    if (!it.is_archived) {
      countMap.set(it.category_id, (countMap.get(it.category_id) ?? 0) + 1);
    }
  });

  const enriched: Category[] = (categories ?? []).map((c) => ({
    ...c,
    item_count: countMap.get(c.id) ?? 0,
  }));

  return (
    <CategoriesClient
      initialCategories={enriched}
      userRole={profile.role_name}
    />
  );
}
