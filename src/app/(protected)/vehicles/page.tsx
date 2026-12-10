import { requireAuth } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { VehiclesClient } from '@/components/VehiclesClient';
import type { Equipment, EquipmentRental, MaintenanceRecord, Vehicle } from '@/lib/types';

export default async function VehiclesPage() {
  const profile = await requireAuth();
  const supabase = await createClient();

  const [{ data: vehicles }, { data: equipment }, { data: rentals }, { data: maintenance }] =
    await Promise.all([
      supabase.from('vehicles').select('*').eq('is_archived', false).order('asset_code'),
      supabase.from('equipment').select('*').eq('is_archived', false).order('asset_code'),
      supabase
        .from('equipment_rentals')
        .select('*, equipment:equipment(asset_code, name, equipment_type)')
        .order('created_at', { ascending: false }),
      supabase
        .from('maintenance_records')
        .select('*, vehicle:vehicles(asset_code, name), equipment:equipment(asset_code, name)')
        .order('created_at', { ascending: false }),
    ]);

  return (
    <VehiclesClient
      initialVehicles={(vehicles ?? []) as Vehicle[]}
      initialEquipment={(equipment ?? []) as Equipment[]}
      initialRentals={(rentals ?? []) as EquipmentRental[]}
      initialMaintenance={(maintenance ?? []) as MaintenanceRecord[]}
      userRole={profile.role_name}
      userId={profile.id}
    />
  );
}
