'use client';

import { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Truck,
  Tractor,
  CalendarCheck,
  Wrench,
  Eye,
  CheckCircle2,
  X,
  FileSpreadsheet,
  FileText,
  Printer,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  FormModal,
  FormSection,
  FORM_CANCEL_BTN_CLS,
  FORM_FOOTER_CLS,
  FORM_INPUT_CLS,
  FORM_LABEL_CLS,
  FORM_SUBMIT_BTN_CLS,
} from '@/components/FormModal';
import type {
  AssetStatus,
  Equipment,
  EquipmentRental,
  MaintenanceRecord,
  PartsOutRecord,
  UserRole,
  Vehicle,
} from '@/lib/types';
import { formatCurrency, formatDate } from '@/lib/utils';
import { exportToExcel, exportToPdf, printReport } from '@/lib/export';
import { StatusBadge } from './StatusBadge';
import { PageHeader } from './PageHeader';

type Tab = 'vehicles' | 'equipment' | 'rentals' | 'maintenance';

export function VehiclesClient({
  initialVehicles,
  initialEquipment,
  initialRentals,
  initialMaintenance,
  userRole,
  userId,
}: {
  initialVehicles: Vehicle[];
  initialEquipment: Equipment[];
  initialRentals: EquipmentRental[];
  initialMaintenance: MaintenanceRecord[];
  userRole: UserRole;
  userId: string;
}) {
  const canEdit = userRole === 'admin' || userRole === 'staff';
  const [tab, setTab] = useState<Tab>('vehicles');
  const [vehicles, setVehicles] = useState<Vehicle[]>(initialVehicles);
  const [equipment, setEquipment] = useState<Equipment[]>(initialEquipment);
  const [rentals, setRentals] = useState<EquipmentRental[]>(initialRentals);
  const [maintenance, setMaintenance] = useState<MaintenanceRecord[]>(initialMaintenance);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Asset Add/Edit Modal
  const [assetModal, setAssetModal] = useState<'vehicle' | 'equipment' | null>(null);
  const [assetForm, setAssetForm] = useState({
    asset_code: '',
    name: '',
    type: '',
    brand: '',
    model: '',
    plate_number: '',
    serial_number: '',
    description: '',
    acquisition_date: '',
    daily_rate: 0,
    status: 'Available' as AssetStatus,
  });

  // Rental Modal
  const [rentalModal, setRentalModal] = useState(false);
  const [rentalForm, setRentalForm] = useState({
    equipment_id: initialEquipment.find((e) => e.status === 'Available')?.id ?? initialEquipment[0]?.id ?? '',
    customer_name: '',
    customer_contact: '',
    customer_address: '',
    project_site: '',
    rental_date: new Date().toISOString().slice(0, 10),
    expected_return_date: new Date().toISOString().slice(0, 10),
    daily_rate: 0,
    notes: '',
  });

  // Maintenance Modal
  const [maintModal, setMaintModal] = useState(false);
  const [maintForm, setMaintForm] = useState({
    asset_category: 'Vehicle' as 'Vehicle' | 'Equipment',
    vehicle_id: initialVehicles[0]?.id ?? '',
    equipment_id: initialEquipment[0]?.id ?? '',
    maintenance_type: 'Preventive' as 'Preventive' | 'Repair' | 'Inspection' | 'Overhaul',
    description: '',
    start_date: new Date().toISOString().slice(0, 10),
    cost: 0,
    performed_by: '',
  });

  // Profile Drawer / Modal
  const [profileAsset, setProfileAsset] = useState<{
    kind: 'vehicle' | 'equipment';
    data: Vehicle | Equipment;
  } | null>(null);
  const [assetPartsOut, setAssetPartsOut] = useState<PartsOutRecord[]>([]);

  const reloadAll = async () => {
    const supabase = createClient();
    const [{ data: v }, { data: eq }, { data: r }, { data: m }] = await Promise.all([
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
    setVehicles((v ?? []) as Vehicle[]);
    setEquipment((eq ?? []) as Equipment[]);
    setRentals((r ?? []) as EquipmentRental[]);
    setMaintenance((m ?? []) as MaintenanceRecord[]);
  };

  const openProfile = async (kind: 'vehicle' | 'equipment', data: Vehicle | Equipment) => {
    setProfileAsset({ kind, data });
    const supabase = createClient();
    const col = kind === 'vehicle' ? 'vehicle_id' : 'equipment_id';
    const { data: poData } = await supabase
      .from('parts_out')
      .select('*, items:parts_out_items(*, item:inventory_items(item_code, name, unit))')
      .eq(col, data.id)
      .order('issued_date', { ascending: false })
      .limit(30);
    setAssetPartsOut((poData ?? []) as PartsOutRecord[]);
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetModal) return;
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      if (assetModal === 'vehicle') {
        const { error } = await supabase.from('vehicles').insert({
          asset_code: assetForm.asset_code.trim().toUpperCase(),
          name: assetForm.name.trim(),
          vehicle_type: assetForm.type.trim(),
          brand: assetForm.brand.trim() || null,
          model: assetForm.model.trim() || null,
          plate_number: assetForm.plate_number.trim() || null,
          serial_number: assetForm.serial_number.trim() || null,
          description: assetForm.description.trim() || null,
          acquisition_date: assetForm.acquisition_date || null,
          status: assetForm.status === 'Rented' ? 'Available' : assetForm.status,
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.from('equipment').insert({
          asset_code: assetForm.asset_code.trim().toUpperCase(),
          name: assetForm.name.trim(),
          equipment_type: assetForm.type.trim(),
          brand: assetForm.brand.trim() || null,
          model: assetForm.model.trim() || null,
          plate_number: assetForm.plate_number.trim() || null,
          serial_number: assetForm.serial_number.trim() || null,
          description: assetForm.description.trim() || null,
          acquisition_date: assetForm.acquisition_date || null,
          daily_rate: Number(assetForm.daily_rate),
          status: assetForm.status,
        });
        if (error) throw error;
      }
      setFeedback({ type: 'success', msg: `${assetForm.name} registered successfully.` });
      setAssetModal(null);
      await reloadAll();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRental = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('create_equipment_rental', {
        p_equipment_id: rentalForm.equipment_id,
        p_customer_name: rentalForm.customer_name.trim(),
        p_customer_contact: rentalForm.customer_contact.trim() || null,
        p_customer_address: rentalForm.customer_address.trim() || null,
        p_project_site: rentalForm.project_site.trim() || null,
        p_rental_date: rentalForm.rental_date,
        p_expected_return_date: rentalForm.expected_return_date,
        p_daily_rate: Number(rentalForm.daily_rate),
        p_notes: rentalForm.notes.trim() || null,
      });
      if (error) throw error;
      setFeedback({ type: 'success', msg: `Rental ${data?.rental_no} recorded. Equipment marked Rented.` });
      setRentalModal(false);
      await reloadAll();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Rental failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReturnRental = async (r: EquipmentRental) => {
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('return_equipment_rental', {
        p_rental_id: r.id,
        p_actual_return_date: new Date().toISOString().slice(0, 10),
        p_notes: 'Returned to yard',
      });
      if (error) throw error;
      setFeedback({ type: 'success', msg: `Rental ${r.rental_no} returned. Equipment is now Available.` });
      await reloadAll();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Return failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateMaint = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { data: recNo, error: refErr } = await supabase.rpc('generate_ref_no', {
        p_prefix: 'MNT',
        p_seq_name: 'maintenance_no_seq',
      });
      if (refErr) throw refErr;

      const { error } = await supabase.from('maintenance_records').insert({
        record_no: recNo,
        asset_category: maintForm.asset_category,
        vehicle_id: maintForm.asset_category === 'Vehicle' ? maintForm.vehicle_id : null,
        equipment_id: maintForm.asset_category === 'Equipment' ? maintForm.equipment_id : null,
        maintenance_type: maintForm.maintenance_type,
        description: maintForm.description.trim(),
        start_date: maintForm.start_date,
        cost: Number(maintForm.cost),
        performed_by: maintForm.performed_by.trim() || null,
        status: 'In Progress',
        created_by: userId,
      });
      if (error) throw error;

      if (maintForm.asset_category === 'Vehicle') {
        await supabase.from('vehicles').update({ status: 'Under Maintenance' }).eq('id', maintForm.vehicle_id);
      } else {
        await supabase.from('equipment').update({ status: 'Under Maintenance' }).eq('id', maintForm.equipment_id);
      }

      setFeedback({ type: 'success', msg: `Maintenance ${recNo} logged.` });
      setMaintModal(false);
      await reloadAll();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Failed to log maintenance.' });
    } finally {
      setSaving(false);
    }
  };

  const completeMaint = async (m: MaintenanceRecord) => {
    const supabase = createClient();
    await supabase
      .from('maintenance_records')
      .update({ status: 'Completed', completion_date: new Date().toISOString().slice(0, 10) })
      .eq('id', m.id);
    if (m.vehicle_id) {
      await supabase.from('vehicles').update({ status: 'Available' }).eq('id', m.vehicle_id);
    }
    if (m.equipment_id) {
      await supabase.from('equipment').update({ status: 'Available' }).eq('id', m.equipment_id);
    }
    await reloadAll();
  };

  const q = search.toLowerCase();
  const filteredVehicles = useMemo(
    () =>
      vehicles.filter(
        (v) =>
          v.name.toLowerCase().includes(q) ||
          v.asset_code.toLowerCase().includes(q) ||
          (v.plate_number ?? '').toLowerCase().includes(q)
      ),
    [vehicles, q]
  );
  const filteredEquipment = useMemo(
    () =>
      equipment.filter(
        (e) =>
          e.name.toLowerCase().includes(q) ||
          e.asset_code.toLowerCase().includes(q) ||
          (e.serial_number ?? '').toLowerCase().includes(q)
      ),
    [equipment, q]
  );
  const filteredRentals = useMemo(
    () =>
      rentals.filter(
        (r) =>
          r.rental_no.toLowerCase().includes(q) ||
          r.customer_name.toLowerCase().includes(q) ||
          (r.equipment?.name ?? '').toLowerCase().includes(q)
      ),
    [rentals, q]
  );
  const filteredMaint = useMemo(
    () =>
      maintenance.filter(
        (m) =>
          m.record_no.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q) ||
          (m.vehicle?.name ?? '').toLowerCase().includes(q) ||
          (m.equipment?.name ?? '').toLowerCase().includes(q)
      ),
    [maintenance, q]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        section="Fleet & Master Data"
        titleLead="Vehicle List &"
        titleAccent="Heavy Equipment"
        subtitle="Manage company trucks, rentable heavy equipment, customer rentals, and maintenance history."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                if (tab === 'vehicles') {
                  exportToExcel(
                    'Vehicle List',
                    'Vehicle List',
                    [
                      { header: 'Asset Code', key: 'asset_code' },
                      { header: 'Name', key: 'name' },
                      { header: 'Type', key: 'vehicle_type' },
                      { header: 'Brand', key: 'brand' },
                      { header: 'Model', key: 'model' },
                      { header: 'Plate #', key: 'plate_number' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredVehicles.map((v) => ({
                      asset_code: v.asset_code,
                      name: v.name,
                      vehicle_type: v.vehicle_type,
                      brand: v.brand ?? '',
                      model: v.model ?? '',
                      plate_number: v.plate_number ?? '',
                      status: v.status,
                    }))
                  );
                } else if (tab === 'equipment') {
                  exportToExcel(
                    'Heavy Equipment',
                    'Heavy Equipment',
                    [
                      { header: 'Asset Code', key: 'asset_code' },
                      { header: 'Name', key: 'name' },
                      { header: 'Type', key: 'equipment_type' },
                      { header: 'Brand', key: 'brand' },
                      { header: 'Model', key: 'model' },
                      { header: 'Serial #', key: 'serial_number' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredEquipment.map((e) => ({
                      asset_code: e.asset_code,
                      name: e.name,
                      equipment_type: e.equipment_type,
                      brand: e.brand ?? '',
                      model: e.model ?? '',
                      serial_number: e.serial_number ?? '',
                      status: e.status,
                    }))
                  );
                } else if (tab === 'rentals') {
                  exportToExcel(
                    'Equipment Rentals',
                    'Equipment Rentals',
                    [
                      { header: 'Rental #', key: 'rental_no' },
                      { header: 'Equipment', key: 'equipment' },
                      { header: 'Customer', key: 'customer_name' },
                      { header: 'Start Date', key: 'rental_date' },
                      { header: 'Expected Return', key: 'expected_return_date' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredRentals.map((r) => ({
                      rental_no: r.rental_no,
                      equipment: r.equipment?.name ?? '',
                      customer_name: r.customer_name,
                      rental_date: r.rental_date,
                      expected_return_date: r.expected_return_date,
                      status: r.status,
                    }))
                  );
                } else {
                  exportToExcel(
                    'Maintenance History',
                    'Maintenance History',
                    [
                      { header: 'Record #', key: 'record_no' },
                      { header: 'Type', key: 'maintenance_type' },
                      { header: 'Description', key: 'description' },
                      { header: 'Start Date', key: 'start_date' },
                      { header: 'Cost', key: 'cost' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredMaint.map((m) => ({
                      record_no: m.record_no,
                      maintenance_type: m.maintenance_type,
                      description: m.description,
                      start_date: m.start_date,
                      cost: m.cost,
                      status: m.status,
                    }))
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" /> Excel
            </button>
            <button
              type="button"
              onClick={() => {
                if (tab === 'vehicles') {
                  exportToPdf(
                    'Vehicle List',
                    'Company Vehicles & Trucks',
                    `Total: ${filteredVehicles.length}`,
                    [
                      { header: 'Code', key: 'asset_code' },
                      { header: 'Name', key: 'name' },
                      { header: 'Type', key: 'vehicle_type' },
                      { header: 'Plate #', key: 'plate_number' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredVehicles.map((v) => ({
                      asset_code: v.asset_code,
                      name: v.name,
                      vehicle_type: v.vehicle_type,
                      plate_number: v.plate_number ?? '',
                      status: v.status,
                    }))
                  );
                } else if (tab === 'equipment') {
                  exportToPdf(
                    'Heavy Equipment',
                    'Heavy Equipment Fleet',
                    `Total: ${filteredEquipment.length}`,
                    [
                      { header: 'Code', key: 'asset_code' },
                      { header: 'Name', key: 'name' },
                      { header: 'Type', key: 'equipment_type' },
                      { header: 'Serial #', key: 'serial_number' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredEquipment.map((e) => ({
                      asset_code: e.asset_code,
                      name: e.name,
                      equipment_type: e.equipment_type,
                      serial_number: e.serial_number ?? '',
                      status: e.status,
                    }))
                  );
                } else if (tab === 'rentals') {
                  exportToPdf(
                    'Equipment Rentals',
                    'Equipment Rentals',
                    `Total: ${filteredRentals.length}`,
                    [
                      { header: 'Rental #', key: 'rental_no' },
                      { header: 'Equipment', key: 'equipment' },
                      { header: 'Customer', key: 'customer_name' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredRentals.map((r) => ({
                      rental_no: r.rental_no,
                      equipment: r.equipment?.name ?? '',
                      customer_name: r.customer_name,
                      status: r.status,
                    }))
                  );
                } else {
                  exportToPdf(
                    'Maintenance History',
                    'Maintenance History',
                    `Total: ${filteredMaint.length}`,
                    [
                      { header: 'Record #', key: 'record_no' },
                      { header: 'Type', key: 'maintenance_type' },
                      { header: 'Description', key: 'description' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredMaint.map((m) => ({
                      record_no: m.record_no,
                      maintenance_type: m.maintenance_type,
                      description: m.description,
                      status: m.status,
                    }))
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <FileText className="h-4 w-4 text-red-400" /> PDF
            </button>
            <button
              type="button"
              onClick={() => {
                if (tab === 'vehicles') {
                  printReport(
                    'Vehicle List',
                    `Company Trucks & Vehicles (${filteredVehicles.length} records)`,
                    [
                      { header: 'Asset Code', key: 'asset_code' },
                      { header: 'Name', key: 'name' },
                      { header: 'Type', key: 'vehicle_type' },
                      { header: 'Brand', key: 'brand' },
                      { header: 'Model', key: 'model' },
                      { header: 'Plate #', key: 'plate_number' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredVehicles.map((v) => ({
                      asset_code: v.asset_code,
                      name: v.name,
                      vehicle_type: v.vehicle_type,
                      brand: v.brand ?? '',
                      model: v.model ?? '',
                      plate_number: v.plate_number ?? '',
                      status: v.status,
                    })),
                    'landscape'
                  );
                } else if (tab === 'equipment') {
                  printReport(
                    'Heavy Equipment Fleet',
                    `Registered Heavy Equipment (${filteredEquipment.length} records)`,
                    [
                      { header: 'Asset Code', key: 'asset_code' },
                      { header: 'Name', key: 'name' },
                      { header: 'Type', key: 'equipment_type' },
                      { header: 'Brand', key: 'brand' },
                      { header: 'Model', key: 'model' },
                      { header: 'Serial #', key: 'serial_number' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredEquipment.map((e) => ({
                      asset_code: e.asset_code,
                      name: e.name,
                      equipment_type: e.equipment_type,
                      brand: e.brand ?? '',
                      model: e.model ?? '',
                      serial_number: e.serial_number ?? '',
                      status: e.status,
                    })),
                    'landscape'
                  );
                } else if (tab === 'rentals') {
                  printReport(
                    'Equipment Rentals',
                    `Heavy Equipment Rental Records (${filteredRentals.length} records)`,
                    [
                      { header: 'Rental #', key: 'rental_no' },
                      { header: 'Equipment', key: 'equipment' },
                      { header: 'Customer', key: 'customer_name' },
                      { header: 'Start Date', key: 'rental_date' },
                      { header: 'Expected Return', key: 'expected_return_date' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredRentals.map((r) => ({
                      rental_no: r.rental_no,
                      equipment: r.equipment?.name ?? '',
                      customer_name: r.customer_name,
                      rental_date: r.rental_date,
                      expected_return_date: r.expected_return_date,
                      status: r.status,
                    })),
                    'landscape'
                  );
                } else {
                  printReport(
                    'Maintenance History',
                    `Fleet Maintenance & Repair Records (${filteredMaint.length} records)`,
                    [
                      { header: 'Record #', key: 'record_no' },
                      { header: 'Type', key: 'maintenance_type' },
                      { header: 'Description', key: 'description' },
                      { header: 'Start Date', key: 'start_date' },
                      { header: 'Cost', key: 'cost' },
                      { header: 'Status', key: 'status' },
                    ],
                    filteredMaint.map((m) => ({
                      record_no: m.record_no,
                      maintenance_type: m.maintenance_type,
                      description: m.description,
                      start_date: m.start_date,
                      cost: m.cost,
                      status: m.status,
                    })),
                    'landscape'
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Printer className="h-4 w-4" /> Print
            </button>
            {canEdit && (
              <>
                {tab === 'vehicles' && (
                  <button
                    type="button"
                    onClick={() => setAssetModal('vehicle')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
                  >
                    <Plus className="h-4 w-4" /> Add New
                  </button>
                )}
                {tab === 'equipment' && (
                  <button
                    type="button"
                    onClick={() => setAssetModal('equipment')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
                  >
                    <Plus className="h-4 w-4" /> Add New
                  </button>
                )}
                {tab === 'rentals' && (
                  <button
                    type="button"
                    onClick={() => {
                      const firstAvail = equipment.find((e) => e.status === 'Available') ?? equipment[0];
                      setRentalForm((f) => ({
                        ...f,
                        equipment_id: firstAvail?.id ?? '',
                        daily_rate: firstAvail?.daily_rate ?? 0,
                      }));
                      setRentalModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
                  >
                    <Plus className="h-4 w-4" /> Add New
                  </button>
                )}
                {tab === 'maintenance' && (
                  <button
                    type="button"
                    onClick={() => setMaintModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
                  >
                    <Plus className="h-4 w-4" /> Add New
                  </button>
                )}
              </>
            )}
          </>
        }
      />

      <div className="no-print grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Truck className="h-3.5 w-3.5 shrink-0" /> Company Vehicles
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{vehicles.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Tractor className="h-3.5 w-3.5 shrink-0" /> Heavy Equipment
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{equipment.length}</div>
        </div>
        <div className="rounded-xl border border-orange-200/80 bg-orange-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-orange-800">
            <CalendarCheck className="h-3.5 w-3.5 shrink-0" /> Active Rentals
          </div>
          <div className="mt-1 text-2xl font-bold text-orange-900">
            {rentals.filter((r) => r.status === 'Active' || r.status === 'Overdue').length}
          </div>
        </div>
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-800">
            <Wrench className="h-3.5 w-3.5 shrink-0" /> Under Maintenance
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-900">
            {vehicles.filter((v) => v.status === 'Under Maintenance').length +
              equipment.filter((e) => e.status === 'Under Maintenance').length}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-md border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Tabs + Search */}
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'vehicles', label: `Company Trucks (${vehicles.length})`, icon: Truck },
            { id: 'equipment', label: `Heavy Equipment (${equipment.length})`, icon: Tractor },
            { id: 'rentals', label: `Rentals (${rentals.length})`, icon: CalendarCheck },
            { id: 'maintenance', label: `Maintenance (${maintenance.length})`, icon: Wrench },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as Tab)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  tab === t.id
                    ? 'bg-[#1A1D21] text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            );
          })}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-2 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            className="w-full rounded-md border border-slate-300 py-1.5 pl-9 pr-3 text-sm focus:border-orange-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Tab Content */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-scroll max-h-[calc(100vh-380px)] min-h-[240px] overflow-auto print:max-h-none print:overflow-visible">
          {tab === 'vehicles' && (
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-3">Unit ID</th>
                  <th className="px-4 py-3">Name &amp; Type</th>
                  <th className="px-4 py-3">Brand / Model</th>
                  <th className="px-4 py-3">Plate #</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredVehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-bold">{v.asset_code}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{v.name}</div>
                      <div className="text-xs text-slate-500">{v.vehicle_type}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{[v.brand, v.model].filter(Boolean).join(' ') || '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs">{v.plate_number || '—'}</td>
                    <td className="px-4 py-3"><StatusBadge status={v.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => openProfile('vehicle', v)} className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100">
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'equipment' && (
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-3">Equip ID</th>
                  <th className="px-4 py-3">Name &amp; Type</th>
                  <th className="px-4 py-3">Brand / Model</th>
                  <th className="px-4 py-3 text-right">Daily Rate</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredEquipment.map((eq) => (
                  <tr key={eq.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-bold">{eq.asset_code}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{eq.name}</div>
                      <div className="text-xs text-slate-500">{eq.equipment_type}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{[eq.brand, eq.model].filter(Boolean).join(' ') || '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatCurrency(eq.daily_rate)}</td>
                    <td className="px-4 py-3"><StatusBadge status={eq.status} /></td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => openProfile('equipment', eq)} className="rounded border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100">
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'rentals' && (
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-3">Rental #</th>
                  <th className="px-4 py-3">Equipment</th>
                  <th className="px-4 py-3">Customer / Site</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                  {canEdit && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRentals.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-bold">{r.rental_no}</td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-slate-900">{r.equipment?.name}</div>
                      <div className="font-mono text-slate-500">{r.equipment?.asset_code}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-slate-800">{r.customer_name}</div>
                      <div className="text-slate-500">{r.project_site || r.customer_contact || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {formatDate(r.rental_date)} → {formatDate(r.expected_return_date)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">{formatCurrency(r.total_amount)}</td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                    {canEdit && (
                      <td className="px-4 py-3 text-right">
                        {r.status === 'Active' && (
                          <button
                            type="button"
                            onClick={() => handleReturnRental(r)}
                            disabled={saving}
                            className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Return
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'maintenance' && (
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
                <tr>
                  <th className="px-4 py-3">Record #</th>
                  <th className="px-4 py-3">Unit</th>
                  <th className="px-4 py-3">Type &amp; Description</th>
                  <th className="px-4 py-3">Start Date</th>
                  <th className="px-4 py-3 text-right">Cost</th>
                  <th className="px-4 py-3">Status</th>
                  {canEdit && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredMaint.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-bold">{m.record_no}</td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-slate-900">
                        {m.vehicle?.name || m.equipment?.name}
                      </div>
                      <div className="font-mono text-slate-500">
                        {m.vehicle?.asset_code || m.equipment?.asset_code}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-semibold text-slate-800">{m.maintenance_type}: </span>
                      <span className="text-slate-600">{m.description}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{formatDate(m.start_date)}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatCurrency(m.cost)}</td>
                    <td className="px-4 py-3"><StatusBadge status={m.status} /></td>
                    {canEdit && (
                      <td className="px-4 py-3 text-right">
                        {m.status === 'In Progress' && (
                          <button
                            type="button"
                            onClick={() => completeMaint(m)}
                            className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            Complete
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Register Vehicle / Equipment Modal */}
      <FormModal
        open={Boolean(assetModal)}
        onClose={() => setAssetModal(null)}
        icon={assetModal === 'vehicle' ? <Truck className="h-6 w-6" /> : <Tractor className="h-6 w-6" />}
        eyebrow="Fleet & Assets • Registration"
        titleLead="Register"
        titleAccent={assetModal === 'vehicle' ? 'Company Truck / Vehicle' : 'Heavy Equipment'}
        subtitle={
          assetModal === 'vehicle'
            ? 'Add a company truck or service vehicle with plate and serial tracking.'
            : 'Register rentable heavy equipment with serial details and daily rental rate.'
        }
        maxWidth="xl"
      >
        <form onSubmit={handleSaveAsset}>
          <div className="space-y-4 p-6">
            <FormSection
              title="Unit Identification"
              icon={assetModal === 'vehicle' ? <Truck className="h-3.5 w-3.5" /> : <Tractor className="h-3.5 w-3.5" />}
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={FORM_LABEL_CLS}>Asset ID *</label>
                  <input
                    required
                    value={assetForm.asset_code}
                    onChange={(e) => setAssetForm({ ...assetForm, asset_code: e.target.value })}
                    placeholder={assetModal === 'vehicle' ? 'TRK-005' : 'EQP-005'}
                    className={`${FORM_INPUT_CLS} uppercase`}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Name *</label>
                  <input
                    required
                    value={assetForm.name}
                    onChange={(e) => setAssetForm({ ...assetForm, name: e.target.value })}
                    placeholder={assetModal === 'vehicle' ? 'e.g. Howo 10W Dump Truck' : 'e.g. Komatsu PC200'}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Type *</label>
                  <input
                    required
                    value={assetForm.type}
                    onChange={(e) => setAssetForm({ ...assetForm, type: e.target.value })}
                    placeholder={assetModal === 'vehicle' ? '10-Wheeler Dump Truck' : 'Crawler Excavator'}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Brand</label>
                  <input
                    value={assetForm.brand}
                    onChange={(e) => setAssetForm({ ...assetForm, brand: e.target.value })}
                    className={FORM_INPUT_CLS}
                  />
                </div>
              </div>
            </FormSection>

            <FormSection title="Specifications & Tracking">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={FORM_LABEL_CLS}>Model</label>
                  <input
                    value={assetForm.model}
                    onChange={(e) => setAssetForm({ ...assetForm, model: e.target.value })}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Plate Number</label>
                  <input
                    value={assetForm.plate_number}
                    onChange={(e) => setAssetForm({ ...assetForm, plate_number: e.target.value })}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Serial Number</label>
                  <input
                    value={assetForm.serial_number}
                    onChange={(e) => setAssetForm({ ...assetForm, serial_number: e.target.value })}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                {assetModal === 'equipment' && (
                  <div>
                    <label className={FORM_LABEL_CLS}>Daily Rental Rate (PHP)</label>
                    <input
                      type="number"
                      min={0}
                      value={assetForm.daily_rate}
                      onChange={(e) => setAssetForm({ ...assetForm, daily_rate: Number(e.target.value) })}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                )}
              </div>
            </FormSection>
          </div>
          <div className={FORM_FOOTER_CLS}>
            <button type="button" onClick={() => setAssetModal(null)} className={FORM_CANCEL_BTN_CLS}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={FORM_SUBMIT_BTN_CLS}>
              {assetModal === 'vehicle' ? <Truck className="h-4 w-4" /> : <Tractor className="h-4 w-4" />}
              {saving ? 'Saving...' : 'Save Asset'}
            </button>
          </div>
        </form>
      </FormModal>

      {/* New Rental Modal */}
      <FormModal
        open={rentalModal}
        onClose={() => setRentalModal(false)}
        icon={<CalendarCheck className="h-6 w-6" />}
        eyebrow="Fleet Operations • Rentals"
        titleLead="Release"
        titleAccent="Heavy Equipment"
        subtitle="Assign heavy equipment to a customer project site with automatic availability tracking."
        maxWidth="xl"
      >
        <form onSubmit={handleCreateRental}>
          <div className="space-y-4 p-6">
            <FormSection title="Equipment & Customer" icon={<Tractor className="h-3.5 w-3.5" />}>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className={FORM_LABEL_CLS}>Equipment *</label>
                  <select
                    required
                    value={rentalForm.equipment_id}
                    onChange={(e) => {
                      const eq = equipment.find((x) => x.id === e.target.value);
                      setRentalForm({ ...rentalForm, equipment_id: e.target.value, daily_rate: eq?.daily_rate ?? 0 });
                    }}
                    className={FORM_INPUT_CLS}
                  >
                    {equipment.map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.asset_code} — {eq.name} ({eq.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Customer Name *</label>
                  <input
                    required
                    value={rentalForm.customer_name}
                    onChange={(e) => setRentalForm({ ...rentalForm, customer_name: e.target.value })}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Contact Phone</label>
                  <input
                    value={rentalForm.customer_contact}
                    onChange={(e) => setRentalForm({ ...rentalForm, customer_contact: e.target.value })}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={FORM_LABEL_CLS}>Project Site</label>
                  <input
                    value={rentalForm.project_site}
                    onChange={(e) => setRentalForm({ ...rentalForm, project_site: e.target.value })}
                    placeholder="Site address or project name"
                    className={FORM_INPUT_CLS}
                  />
                </div>
              </div>
            </FormSection>

            <FormSection title="Rental Schedule & Rate" icon={<CalendarCheck className="h-3.5 w-3.5" />}>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className={FORM_LABEL_CLS}>Rental Date *</label>
                  <input
                    type="date"
                    required
                    value={rentalForm.rental_date}
                    onChange={(e) => setRentalForm({ ...rentalForm, rental_date: e.target.value })}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Expected Return *</label>
                  <input
                    type="date"
                    required
                    value={rentalForm.expected_return_date}
                    onChange={(e) => setRentalForm({ ...rentalForm, expected_return_date: e.target.value })}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Daily Rate (PHP)</label>
                  <input
                    type="number"
                    min={0}
                    value={rentalForm.daily_rate}
                    onChange={(e) => setRentalForm({ ...rentalForm, daily_rate: Number(e.target.value) })}
                    className={FORM_INPUT_CLS}
                  />
                </div>
              </div>
            </FormSection>
          </div>
          <div className={FORM_FOOTER_CLS}>
            <button type="button" onClick={() => setRentalModal(false)} className={FORM_CANCEL_BTN_CLS}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={FORM_SUBMIT_BTN_CLS}>
              <CalendarCheck className="h-4 w-4" />
              {saving ? 'Confirming...' : 'Confirm Rental'}
            </button>
          </div>
        </form>
      </FormModal>

      {/* Maintenance Modal */}
      <FormModal
        open={maintModal}
        onClose={() => setMaintModal(false)}
        icon={<Wrench className="h-6 w-6" />}
        eyebrow="Fleet Maintenance • Service Log"
        titleLead="Log"
        titleAccent="Maintenance / Repair"
        subtitle="Schedule or record preventive maintenance, repairs, and unit inspections."
        maxWidth="lg"
      >
        <form onSubmit={handleCreateMaint}>
          <div className="space-y-4 p-6">
            <FormSection title="Unit & Service Type" icon={<Wrench className="h-3.5 w-3.5" />}>
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={FORM_LABEL_CLS}>Asset Category</label>
                    <select
                      value={maintForm.asset_category}
                      onChange={(e) => setMaintForm({ ...maintForm, asset_category: e.target.value as 'Vehicle' | 'Equipment' })}
                      className={FORM_INPUT_CLS}
                    >
                      <option value="Vehicle">Company Truck</option>
                      <option value="Equipment">Heavy Equipment</option>
                    </select>
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLS}>Select Unit</label>
                    {maintForm.asset_category === 'Vehicle' ? (
                      <select
                        value={maintForm.vehicle_id}
                        onChange={(e) => setMaintForm({ ...maintForm, vehicle_id: e.target.value })}
                        className={FORM_INPUT_CLS}
                      >
                        {vehicles.map((v) => <option key={v.id} value={v.id}>{v.asset_code} — {v.name}</option>)}
                      </select>
                    ) : (
                      <select
                        value={maintForm.equipment_id}
                        onChange={(e) => setMaintForm({ ...maintForm, equipment_id: e.target.value })}
                        className={FORM_INPUT_CLS}
                      >
                        {equipment.map((eq) => <option key={eq.id} value={eq.id}>{eq.asset_code} — {eq.name}</option>)}
                      </select>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={FORM_LABEL_CLS}>Type</label>
                    <select
                      value={maintForm.maintenance_type}
                      onChange={(e) => setMaintForm({ ...maintForm, maintenance_type: e.target.value as typeof maintForm.maintenance_type })}
                      className={FORM_INPUT_CLS}
                    >
                      <option value="Preventive">Preventive</option>
                      <option value="Repair">Repair</option>
                      <option value="Inspection">Inspection</option>
                      <option value="Overhaul">Overhaul</option>
                    </select>
                  </div>
                  <div>
                    <label className={FORM_LABEL_CLS}>Estimated Cost</label>
                    <input
                      type="number"
                      min={0}
                      value={maintForm.cost}
                      onChange={(e) => setMaintForm({ ...maintForm, cost: Number(e.target.value) })}
                      className={FORM_INPUT_CLS}
                    />
                  </div>
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Work Description *</label>
                  <textarea
                    required
                    rows={2}
                    value={maintForm.description}
                    onChange={(e) => setMaintForm({ ...maintForm, description: e.target.value })}
                    placeholder="Describe the repair or preventive maintenance work..."
                    className={FORM_INPUT_CLS}
                  />
                </div>
              </div>
            </FormSection>
          </div>
          <div className={FORM_FOOTER_CLS}>
            <button type="button" onClick={() => setMaintModal(false)} className={FORM_CANCEL_BTN_CLS}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={FORM_SUBMIT_BTN_CLS}>
              <Wrench className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Maintenance'}
            </button>
          </div>
        </form>
      </FormModal>

      {/* Asset Profile Modal */}
      <FormModal
        open={Boolean(profileAsset)}
        onClose={() => setProfileAsset(null)}
        icon={profileAsset?.kind === 'vehicle' ? <Truck className="h-6 w-6" /> : <Tractor className="h-6 w-6" />}
        eyebrow={`Asset Profile • ${profileAsset?.data.asset_code ?? ''}`}
        titleLead={profileAsset?.data.name ?? ''}
        subtitle="Registered specifications and parts issuance history."
        maxWidth="2xl"
      >
        {profileAsset && (
          <div className="space-y-4 p-6">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-3">
              <div><span className="text-slate-500">Brand:</span> <strong className="text-slate-900">{profileAsset.data.brand || '—'}</strong></div>
              <div><span className="text-slate-500">Model:</span> <strong className="text-slate-900">{profileAsset.data.model || '—'}</strong></div>
              <div><span className="text-slate-500">Serial:</span> <strong className="text-slate-900">{profileAsset.data.serial_number || '—'}</strong></div>
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Parts Issued to This Unit</h3>
              {assetPartsOut.length === 0 ? (
                <p className="text-xs text-slate-500">No parts issued to this unit yet.</p>
              ) : (
                <div className="space-y-2">
                  {assetPartsOut.map((po) => (
                    <div key={po.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span className="font-mono text-orange-700">{po.reference_no}</span>
                        <span className="text-slate-500">{formatDate(po.issued_date)}</span>
                      </div>
                      <div className="mt-1 text-slate-600">Purpose: {po.purpose}</div>
                      <div className="mt-1 font-medium text-slate-800">
                        {(po.items ?? []).map((it) => `${it.quantity} ${it.item?.unit} ${it.item?.name}`).join(', ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </FormModal>
    </div>
  );
}
