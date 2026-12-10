import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { InventoryClient } from '@/components/InventoryClient';
import type { Category, InventoryItem, Supplier } from '@/lib/types';

export default async function PartsListPage() {
  const profile = await requireAuth();
  const supabase = await createClient();

  const [{ data: items }, { data: categories }, { data: suppliers }] = await Promise.all([
    supabase
      .from('inventory_items')
      .select('*, category:categories(id, code, name), preferred_supplier:suppliers(id, code, name)')
      .order('name'),
    supabase.from('categories').select('*').order('name'),
    supabase.from('suppliers').select('*').order('name'),
  ]);

  return (
    <InventoryClient
      mode="parts-list"
      initialItems={(items ?? []) as InventoryItem[]}
      categories={(categories ?? []) as Category[]}
      suppliers={(suppliers ?? []) as Supplier[]}
      userRole={profile.role_name}
    />
  );
}
