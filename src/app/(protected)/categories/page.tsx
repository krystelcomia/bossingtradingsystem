import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { CategoriesClient } from '@/components/CategoriesClient';
import type { Category } from '@/lib/types';

export default async function CategoriesPage() {
  const profile = await requireAuth();
  const supabase = await createClient();

  const { data: categories } = await supabase
    .from('categories')
    .select('*')
    .order('name', { ascending: true });

  const { data: items } = await supabase
    .from('inventory_items')
    .select('id, category_id, is_archived');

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
