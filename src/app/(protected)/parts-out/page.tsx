import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { fetchAllInventoryItems } from '@/lib/supabase/queries';
import { PartsOutClient } from '@/components/PartsOutClient';
import type { Equipment, InventoryItem, PartsOutRecord, Vehicle } from '@/lib/types';

export default async function PartsOutPage() {
  const profile = await requireAuth(['admin', 'staff']);
  const supabase = await createClient();

  const [{ data: records }, items, { data: vehicles }, { data: equipment }] =
    await Promise.all([
      supabase
        .from('parts_out')
        .select(
          '*, vehicle:vehicles(asset_code, name, plate_number), equipment:equipment(asset_code, name), processor:user_profiles!parts_out_processed_by_fkey(full_name), items:parts_out_items(*, item:inventory_items(item_code, name, unit))'
        )
        .order('created_at', { ascending: false })
        .limit(200),
      fetchAllInventoryItems<InventoryItem>(
        supabase,
        'id, item_code, name, unit, quantity_on_hand, unit_cost',
        true
      ),
      supabase.from('vehicles').select('*').eq('is_archived', false).order('asset_code'),
      supabase.from('equipment').select('*').eq('is_archived', false).order('asset_code'),
    ]);

  return (
    <PartsOutClient
      initialRecords={(records ?? []) as PartsOutRecord[]}
      items={items}
      vehicles={(vehicles ?? []) as Vehicle[]}
      equipment={(equipment ?? []) as Equipment[]}
      userRole={profile.role_name}
    />
  );
}
