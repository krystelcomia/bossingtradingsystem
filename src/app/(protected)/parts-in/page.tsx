import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fetchAllInventoryItems } from '@/lib/supabase/queries';
import { PartsInClient } from '@/components/PartsInClient';
import type { InventoryItem, PartsInRecord, PurchaseOrder, Supplier } from '@/lib/types';

export default async function PartsInPage({
  searchParams,
}: {
  searchParams: Promise<{ po_id?: string }>;
}) {
  const profile = await requireAuth(['admin', 'staff']);
  const sp = await searchParams;
  const supabase = await createClient();

  const [{ data: records }, { data: pos }, items, { data: suppliers }] = await Promise.all([
    supabase
      .from('parts_in')
      .select('*, purchase_order:purchase_orders(po_number), processor:user_profiles!parts_in_processed_by_fkey(full_name), items:parts_in_items(*, item:inventory_items(item_code, name, unit, category:categories(name)))')
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('purchase_orders')
      .select('*, supplier:suppliers(id, name), items:purchase_order_items(*, item:inventory_items(id, item_code, name, unit))')
      .in('status', ['Approved', 'Partially Received'])
      .order('created_at', { ascending: false }),
    fetchAllInventoryItems<InventoryItem>(
      supabase,
      'id, item_code, name, unit, quantity_on_hand, unit_cost',
      true
    ),
    supabase.from('suppliers').select('*').eq('is_archived', false).order('name'),
  ]);

  return (
    <PartsInClient
      initialRecords={(records ?? []) as PartsInRecord[]}
      openPOs={(pos ?? []) as PurchaseOrder[]}
      items={items}
      suppliers={(suppliers ?? []) as Supplier[]}
      userRole={profile.role_name}
      initialPoId={sp.po_id ?? ''}
    />
  );
}
