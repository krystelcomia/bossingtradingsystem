import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Fetches all rows from a Supabase table/query, bypassing PostgREST's 1,000-row default limit.
 */
export async function fetchAllRows<T>(
  queryBuilder: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000
): Promise<T[]> {
  const all: T[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await queryBuilder(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

export async function fetchAllInventoryItems<T>(
  supabase: SupabaseClient,
  select = '*, category:categories(id, code, name), preferred_supplier:suppliers(id, code, name)',
  onlyActive = false
): Promise<T[]> {
  return fetchAllRows<T>((from, to) => {
    let q = supabase.from('inventory_items').select(select).order('item_code', { ascending: true }).range(from, to);
    if (onlyActive) q = q.eq('is_archived', false);
    return q as unknown as PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
  });
}
