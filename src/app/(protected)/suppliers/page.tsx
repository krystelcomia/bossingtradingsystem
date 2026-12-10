import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { SuppliersClient } from '@/components/SuppliersClient';
import type { Supplier } from '@/lib/types';

export default async function SuppliersPage() {
  const profile = await requireAuth(['admin', 'viewer']);
  const supabase = await createClient();

  const { data } = await supabase
    .from('suppliers')
    .select('*')
    .order('name', { ascending: true });

  return (
    <SuppliersClient
      initialSuppliers={(data ?? []) as Supplier[]}
      userRole={profile.role_name}
    />
  );
}
