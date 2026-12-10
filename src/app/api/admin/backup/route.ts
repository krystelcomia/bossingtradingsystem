import { NextResponse } from 'next/server';
import { getCurrentUserProfile } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/server';

const BACKUP_TABLES = [
  'roles',
  'user_profiles',
  'categories',
  'suppliers',
  'inventory_items',
  'vehicles',
  'equipment',
  'purchase_orders',
  'purchase_order_items',
  'equipment_rentals',
  'maintenance_records',
  'parts_in',
  'parts_in_items',
  'parts_out',
  'parts_out_items',
  'inventory_transactions',
  'monthly_inventory_snapshots',
  'activity_logs',
  'attachments',
] as const;

async function fetchAllTableRows(
  admin: ReturnType<typeof createAdminClient>,
  table: string
): Promise<Record<string, unknown>[]> {
  const PAGE_SIZE = 1000;
  const allRows: Record<string, unknown>[] = [];
  let from = 0;

  while (true) {
    const query =
      table === 'user_profiles'
        ? admin
            .from(table)
            .select(
              'id, full_name, email, role_id, role_name, department, phone, is_active, created_at, updated_at'
            )
            .range(from, from + PAGE_SIZE - 1)
        : admin.from(table).select('*').range(from, from + PAGE_SIZE - 1);

    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed exporting ${table}: ${error.message}`);
    }
    const batch = (data ?? []) as Record<string, unknown>[];
    allRows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}

export async function GET() {
  try {
    const profile = await getCurrentUserProfile();
    if (!profile || profile.role_name !== 'admin') {
      return NextResponse.json(
        { error: 'Administrator access required.' },
        { status: 403 }
      );
    }

    const admin = createAdminClient();
    const data: Record<string, Record<string, unknown>[]> = {};
    const moduleCounts: Record<string, number> = {};
    let totalRecords = 0;

    for (const table of BACKUP_TABLES) {
      const rows = await fetchAllTableRows(admin, table);
      data[table] = rows;
      moduleCounts[table] = rows.length;
      totalRecords += rows.length;
    }

    const now = new Date();
    const datePart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')}`;

    const backupPayload = {
      system: 'BOSS TRADING — Inventory & Fleet Operations System',
      backup_version: '2.0',
      exported_at: now.toISOString(),
      exported_by: profile.email,
      total_records: totalRecords,
      module_counts: moduleCounts,
      data,
    };

    const filename = `BOSS Trading Database Backup_${datePart}.json`;

    return new NextResponse(JSON.stringify(backupPayload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Database backup failed.' },
      { status: 500 }
    );
  }
}
