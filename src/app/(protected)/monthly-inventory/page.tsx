import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { MonthlyInventoryClient } from '@/components/MonthlyInventoryClient';
import type { Category, InventoryItem, MonthlySnapshot } from '@/lib/types';

export default async function MonthlyInventoryPage() {
  const profile = await requireAuth();
  const supabase = await createClient();

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  const [{ data: snapshots }, { data: categories }, { data: items }] = await Promise.all([
    supabase
      .from('monthly_inventory_snapshots')
      .select('*, item:inventory_items(item_code, name, unit, category_id, category:categories(name))')
      .eq('year', year)
      .eq('month', month)
      .order('generated_at', { ascending: false }),
    supabase.from('categories').select('*').eq('is_archived', false).order('name'),
    supabase
      .from('inventory_items')
      .select('id, item_code, name, unit, quantity_on_hand, unit_cost')
      .eq('is_archived', false)
      .order('name'),
  ]);

  return (
    <MonthlyInventoryClient
      initialSnapshots={(snapshots ?? []) as MonthlySnapshot[]}
      categories={(categories ?? []) as Category[]}
      items={(items ?? []) as InventoryItem[]}
      initialYear={year}
      initialMonth={month}
      userRole={profile.role_name}
    />
  );
}
