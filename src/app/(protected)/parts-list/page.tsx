import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fetchAllInventoryItems } from '@/lib/supabase/queries';
import { InventoryClient } from '@/components/InventoryClient';
import type { Category, InventoryItem, Supplier } from '@/lib/types';

export default async function PartsListPage() {
  const profile = await requireAuth();
  const supabase = await createClient();

  const [items, { data: categories }, { data: suppliers }] = await Promise.all([
    fetchAllInventoryItems<InventoryItem>(supabase),
    supabase.from('categories').select('*').order('name'),
    supabase.from('suppliers').select('*').order('name'),
  ]);

  return (
    <InventoryClient
      mode="parts-list"
      initialItems={items}
      categories={(categories ?? []) as Category[]}
      suppliers={(suppliers ?? []) as Supplier[]}
      userRole={profile.role_name}
    />
  );
}
