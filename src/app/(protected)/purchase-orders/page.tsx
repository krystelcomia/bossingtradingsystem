import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { PurchaseOrdersClient } from '@/components/PurchaseOrdersClient';
import type { InventoryItem, PurchaseOrder, Supplier } from '@/lib/types';

export default async function PurchaseOrdersPage() {
  const profile = await requireAuth();
  const supabase = await createClient();

  const [{ data: pos }, { data: suppliers }, { data: items }] = await Promise.all([
    supabase
      .from('purchase_orders')
      .select('*, supplier:suppliers(id, code, name, contact_person, phone, address), items:purchase_order_items(*, item:inventory_items(id, item_code, name, unit))')
      .order('created_at', { ascending: false }),
    supabase.from('suppliers').select('*').eq('is_archived', false).order('name'),
    supabase.from('inventory_items').select('*, category:categories(name)').eq('is_archived', false).order('name'),
  ]);

  return (
    <PurchaseOrdersClient
      initialOrders={(pos ?? []) as PurchaseOrder[]}
      suppliers={(suppliers ?? []) as Supplier[]}
      items={(items ?? []) as InventoryItem[]}
      userRole={profile.role_name}
      userId={profile.id}
    />
  );
}
