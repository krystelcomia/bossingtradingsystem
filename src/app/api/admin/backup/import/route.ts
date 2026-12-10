import { NextResponse } from 'next/server';
import { getCurrentUserProfile } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/server';

const RESTORE_MODULES: Array<{ key: string; label: string }> = [
  { key: 'user_profiles', label: 'User Accounts & Roles' },
  { key: 'categories', label: 'Categories' },
  { key: 'suppliers', label: 'Suppliers' },
  { key: 'inventory_items', label: 'Inventory & Parts Lists' },
  { key: 'vehicles', label: 'Company Vehicles' },
  { key: 'equipment', label: 'Heavy Equipment' },
  { key: 'purchase_orders', label: 'Purchase Orders' },
  { key: 'purchase_order_items', label: 'Purchase Order Items' },
  { key: 'equipment_rentals', label: 'Equipment Rentals' },
  { key: 'maintenance_records', label: 'Maintenance Records' },
  { key: 'parts_in', label: 'Parts In' },
  { key: 'parts_in_items', label: 'Parts In Items' },
  { key: 'parts_out', label: 'Parts Out' },
  { key: 'parts_out_items', label: 'Parts Out Items' },
  { key: 'inventory_transactions', label: 'Inventory Transactions' },
  { key: 'monthly_inventory_snapshots', label: 'Monthly Inventory Snapshots' },
  { key: 'activity_logs', label: 'Activity Logs' },
  { key: 'attachments', label: 'Attachments' },
];

type BackupRow = Record<string, unknown> & { id?: string };

function extractModuleData(raw: unknown): {
  exportedAt: string | null;
  exportedBy: string | null;
  system: string | null;
  tables: Record<string, BackupRow[]>;
} | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const sourceObj =
    obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)
      ? (obj.data as Record<string, unknown>)
      : obj;

  const tables: Record<string, BackupRow[]> = {};
  let validTableCount = 0;

  for (const mod of RESTORE_MODULES) {
    const val = sourceObj[mod.key];
    if (Array.isArray(val)) {
      const validRows = val.filter(
        (r): r is BackupRow =>
          Boolean(r) &&
          typeof r === 'object' &&
          !Array.isArray(r) &&
          typeof (r as Record<string, unknown>).id === 'string'
      );
      if (validRows.length !== val.length) {
        return null; // Corrupted record missing valid string id
      }
      tables[mod.key] = validRows;
      validTableCount += 1;
    }
  }

  if (validTableCount === 0) return null;

  return {
    exportedAt: typeof obj.exported_at === 'string' ? obj.exported_at : null,
    exportedBy: typeof obj.exported_by === 'string' ? obj.exported_by : null,
    system: typeof obj.system === 'string' ? obj.system : null,
    tables,
  };
}

async function fetchExistingIds(
  admin: ReturnType<typeof createAdminClient>,
  table: string
): Promise<Set<string>> {
  const PAGE_SIZE = 1000;
  const ids = new Set<string>();
  let from = 0;

  while (true) {
    const { data, error } = await admin
      .from(table)
      .select('id')
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Failed reading ${table}: ${error.message}`);
    }
    const batch = data ?? [];
    for (const row of batch) {
      if (typeof row.id === 'string') ids.add(row.id);
    }
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return ids;
}

export async function POST(request: Request) {
  try {
    const profile = await getCurrentUserProfile();
    if (!profile || profile.role_name !== 'admin') {
      return NextResponse.json(
        { error: 'Administrator access required.' },
        { status: 403 }
      );
    }

    const body = (await request.json()) as {
      mode?: 'preview' | 'restore_missing' | 'overwrite';
      backup?: unknown;
    };

    const mode = body.mode;
    if (
      mode !== 'preview' &&
      mode !== 'restore_missing' &&
      mode !== 'overwrite'
    ) {
      return NextResponse.json(
        { error: 'Invalid import mode requested.' },
        { status: 400 }
      );
    }

    const parsed = extractModuleData(body.backup);
    if (!parsed) {
      return NextResponse.json(
        {
          error:
            'Invalid or incompatible JSON backup file. Please upload a valid BOSS TRADING database backup.',
        },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    // Preview Mode — Read-only comparison against live database
    if (mode === 'preview') {
      const moduleSummaries: Array<{
        key: string;
        label: string;
        backupCount: number;
        currentCount: number;
        missingCount: number;
        existingCount: number;
      }> = [];

      let totalRecords = 0;
      let totalMissing = 0;
      let totalExisting = 0;

      for (const mod of RESTORE_MODULES) {
        const rows = parsed.tables[mod.key] ?? [];
        const existingIds = await fetchExistingIds(admin, mod.key);

        let missingCount = 0;
        let existingCount = 0;
        for (const r of rows) {
          if (r.id && existingIds.has(r.id)) {
            existingCount += 1;
          } else {
            missingCount += 1;
          }
        }

        totalRecords += rows.length;
        totalMissing += missingCount;
        totalExisting += existingCount;

        if (rows.length > 0 || existingIds.size > 0) {
          moduleSummaries.push({
            key: mod.key,
            label: mod.label,
            backupCount: rows.length,
            currentCount: existingIds.size,
            missingCount,
            existingCount,
          });
        }
      }

      return NextResponse.json({
        exportedAt: parsed.exportedAt,
        exportedBy: parsed.exportedBy,
        system:
          parsed.system ?? 'BOSS TRADING — Inventory & Fleet Operations System',
        totalRecords,
        totalMissing,
        totalExisting,
        modules: moduleSummaries,
      });
    }

    // Restore Mode ('restore_missing' or 'overwrite')
    const BATCH_SIZE = 200;
    let restored = 0;
    let updated = 0;
    let skipped = 0;
    let failed = 0;
    const errors: string[] = [];
    const moduleResults: Array<{
      key: string;
      label: string;
      restored: number;
      updated: number;
      skipped: number;
      failed: number;
    }> = [];

    for (const mod of RESTORE_MODULES) {
      const rows = parsed.tables[mod.key] ?? [];
      if (rows.length === 0) continue;

      const existingIds = await fetchExistingIds(admin, mod.key);

      // Special safety handling for user_profiles:
      // - Never expose or touch auth passwords
      // - Only restore/update profiles whose auth.users(id) exists in DB
      // - Never deactivate or demote the currently logged-in administrator
      let candidateRows = rows;
      let modSkipped = 0;

      if (mod.key === 'user_profiles') {
        candidateRows = rows
          .filter((r) => {
            if (!r.id || !existingIds.has(r.id)) {
              // Cannot insert user_profile without matching auth.users row
              modSkipped += 1;
              return false;
            }
            return true;
          })
          .map((r) => {
            const safeRow: Record<string, unknown> = {
              id: r.id,
              full_name: r.full_name,
              email: r.email,
              role_id: r.role_id ?? null,
              role_name: r.role_name,
              department: r.department ?? null,
              phone: r.phone ?? null,
              is_active:
                r.id === profile.id ? true : Boolean(r.is_active ?? true),
            };
            if (r.id === profile.id) {
              safeRow.role_name = 'admin';
            }
            return safeRow;
          });
      }

      let modRestored = 0;
      let modUpdated = 0;
      let modFailed = 0;

      if (mode === 'restore_missing') {
        const toInsert = candidateRows.filter(
          (r) => typeof r.id === 'string' && !existingIds.has(r.id)
        );
        modSkipped += candidateRows.length - toInsert.length;

        for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
          const chunk = toInsert.slice(i, i + BATCH_SIZE);
          const { error } = await admin
            .from(mod.key)
            .upsert(chunk, { onConflict: 'id', ignoreDuplicates: true });
          if (error) {
            modFailed += chunk.length;
            errors.push(`${mod.label}: ${error.message}`);
          } else {
            modRestored += chunk.length;
          }
        }
      } else {
        // mode === 'overwrite'
        const missingCountInBatch = candidateRows.filter(
          (r) => typeof r.id === 'string' && !existingIds.has(r.id)
        ).length;
        const existingCountInBatch = candidateRows.length - missingCountInBatch;

        for (let i = 0; i < candidateRows.length; i += BATCH_SIZE) {
          const chunk = candidateRows.slice(i, i + BATCH_SIZE);
          const { error } = await admin
            .from(mod.key)
            .upsert(chunk, { onConflict: 'id', ignoreDuplicates: false });
          if (error) {
            modFailed += chunk.length;
            errors.push(`${mod.label}: ${error.message}`);
          }
        }

        if (modFailed === 0) {
          modRestored = missingCountInBatch;
          modUpdated = existingCountInBatch;
        }
      }

      restored += modRestored;
      updated += modUpdated;
      skipped += modSkipped;
      failed += modFailed;

      moduleResults.push({
        key: mod.key,
        label: mod.label,
        restored: modRestored,
        updated: modUpdated,
        skipped: modSkipped,
        failed: modFailed,
      });
    }

    await admin.from('activity_logs').insert({
      user_id: profile.id,
      user_email: profile.email,
      user_name: profile.full_name,
      action:
        mode === 'overwrite'
          ? 'DATABASE_OVERWRITE_RESTORE'
          : 'DATABASE_RESTORE_MISSING',
      module: 'Administration',
      remarks: `Restored: ${restored}, Updated: ${updated}, Skipped: ${skipped}, Failed: ${failed}`,
    });

    return NextResponse.json({
      success: failed === 0,
      mode,
      restored,
      updated,
      skipped,
      failed,
      errors,
      moduleResults,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Database import failed unexpectedly.',
      },
      { status: 500 }
    );
  }
}
