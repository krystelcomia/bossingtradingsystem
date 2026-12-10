import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fetchAllInventoryItems, fetchAllRows } from '@/lib/supabase/queries';
import { MonthlyInventoryClient } from '@/components/MonthlyInventoryClient';
import type { Category, InventoryItem, MonthlySnapshot } from '@/lib/types';

export default async function MonthlyInventoryPage() {
  const profile = await requireAuth(['admin', 'viewer']);
  const supabase = await createClient();

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  const [snapshots, { data: categories }, items] = await Promise.all([
    fetchAllRows<MonthlySnapshot>((from, to) =>
      supabase
        .from('monthly_inventory_snapshots')
        .select('*, item:inventory_items(item_code, name, unit, category_id, category:categories(name))')
        .eq('year', year)
        .eq('month', month)
        .order('generated_at', { ascending: false })
        .range(from, to)
    ),
    supabase.from('categories').select('*').eq('is_archived', false).order('name'),
    fetchAllInventoryItems<InventoryItem>(
      supabase,
      'id, item_code, name, unit, quantity_on_hand, unit_cost',
      true
    ),
  ]);

  return (
    <MonthlyInventoryClient
      initialSnapshots={snapshots}
      categories={(categories ?? []) as Category[]}
      items={items}
      initialYear={year}
      initialMonth={month}
      userRole={profile.role_name}
    />
  );
}
