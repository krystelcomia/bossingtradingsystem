import { NextResponse } from 'next/server';
import { getCurrentUserProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  const profile = await getCurrentUserProfile();
  if (!profile || profile.role_name !== 'admin') {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }

  const supabase = await createClient();
  const tables = [
    'categories',
    'suppliers',
    'inventory_items',
    'purchase_orders',
    'purchase_order_items',
    'vehicles',
    'equipment',
    'equipment_rentals',
    'maintenance_records',
    'parts_in',
    'parts_in_items',
    'parts_out',
    'parts_out_items',
    'inventory_transactions',
    'monthly_inventory_snapshots',
  ];

  const backup: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    exported_by: profile.email,
  };

  for (const t of tables) {
    const { data } = await supabase.from(t).select('*');
    backup[t] = data ?? [];
  }

  return new NextResponse(JSON.stringify(backup, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="bosstrading-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
