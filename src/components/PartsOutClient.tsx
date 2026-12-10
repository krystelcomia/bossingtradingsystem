'use client';

import { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Printer,
  RotateCcw,
  ArrowUpFromLine,
  Trash2,
  X,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  Truck,
  Boxes,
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
  AssignmentType,
  Equipment,
  InventoryItem,
  PartsOutRecord,
  UserRole,
  Vehicle,
} from '@/lib/types';
import { formatDate } from '@/lib/utils';
import { exportToExcel, exportToPdf, printReport } from '@/lib/export';
import { StatusBadge } from './StatusBadge';
import { ConfirmDialog } from './ConfirmDialog';
import { PageHeader } from './PageHeader';

interface OutLine {
  item_id: string;
  quantity: number;
  remarks: string;
}

const ASSIGNMENTS: AssignmentType[] = [
  'Company Truck',
  'Heavy Equipment',
  'Maintenance',
  'Repair',
  'Other',
];

export function PartsOutClient({
  initialRecords,
  items,
  vehicles,
  equipment,
  userRole,
}: {
  initialRecords: PartsOutRecord[];
  items: InventoryItem[];
  vehicles: Vehicle[];
  equipment: Equipment[];
  userRole: UserRole;
}) {
  const canCreate = userRole === 'admin' || userRole === 'staff';
  const isAdmin = userRole === 'admin';

  const [records, setRecords] = useState<PartsOutRecord[]>(initialRecords);
  const [search, setSearch] = useState('');
  const [assignmentFilter, setAssignmentFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [reverseTarget, setReverseTarget] = useState<PartsOutRecord | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const [issuedDate, setIssuedDate] = useState(new Date().toISOString().slice(0, 10));
  const [assignmentType, setAssignmentType] = useState<AssignmentType>('Company Truck');
  const [vehicleId, setVehicleId] = useState(vehicles[0]?.id ?? '');
  const [equipmentId, setEquipmentId] = useState(equipment[0]?.id ?? '');
  const [purpose, setPurpose] = useState('');
  const [requestedBy, setRequestedBy] = useState('');
  const [approvedBy, setApprovedBy] = useState('');
  const [remarks, setRemarks] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [lines, setLines] = useState<OutLine[]>([
    { item_id: items[0]?.id ?? '', quantity: 1, remarks: '' },
  ]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return records.filter((r) => {
      if (assignmentFilter !== 'ALL' && r.assignment_type !== assignmentFilter) return false;
      return (
        r.reference_no.toLowerCase().includes(q) ||
        r.purpose.toLowerCase().includes(q) ||
        r.requested_by.toLowerCase().includes(q) ||
        (r.vehicle?.name ?? '').toLowerCase().includes(q) ||
        (r.equipment?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [records, search, assignmentFilter]);

  const partsOutStats = useMemo(() => {
    const total = records.length;
    const confirmed = records.filter((r) => r.status === 'Confirmed').length;
    const fleetAssigned = records.filter((r) => Boolean(r.vehicle_id || r.equipment_id)).length;
    const totalUnits = records
      .filter((r) => r.status === 'Confirmed')
      .reduce((acc, r) => acc + (r.items ?? []).reduce((s, it) => s + Number(it.quantity), 0), 0);
    return { total, confirmed, fleetAssigned, totalUnits };
  }, [records]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const reload = async () => {
    const supabase = createClient();
    const { data } = await supabase
      .from('parts_out')
      .select(
        '*, vehicle:vehicles(asset_code, name, plate_number), equipment:equipment(asset_code, name), processor:user_profiles!parts_out_processed_by_fkey(full_name), items:parts_out_items(*, item:inventory_items(item_code, name, unit))'
      )
      .order('created_at', { ascending: false })
      .limit(100);
    setRecords((data ?? []) as PartsOutRecord[]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      for (const l of lines) {
        const inv = items.find((i) => i.id === l.item_id);
        const avail = Number(inv?.quantity_on_hand ?? 0) - Number(inv?.quantity_reserved ?? 0);
        if (Number(l.quantity) > avail) {
          throw new Error(
            `Insufficient stock for ${inv?.name ?? 'item'}: available ${avail}, requested ${l.quantity}.`
          );
        }
      }

      const supabase = createClient();
      const useVehicle = assignmentType === 'Company Truck' || (assignmentType === 'Maintenance' && vehicleId);
      const useEquipment = assignmentType === 'Heavy Equipment' || (assignmentType === 'Repair' && equipmentId);

      const { data: result, error } = await supabase.rpc('process_parts_out', {
        p_issued_date: issuedDate,
        p_assignment_type: assignmentType,
        p_vehicle_id: assignmentType === 'Company Truck' ? vehicleId || null : useVehicle ? vehicleId || null : null,
        p_equipment_id: assignmentType === 'Heavy Equipment' ? equipmentId || null : useEquipment ? equipmentId || null : null,
        p_maintenance_id: null,
        p_purpose: purpose.trim(),
        p_requested_by: requestedBy.trim(),
        p_approved_by: approvedBy.trim() || null,
        p_remarks: remarks.trim() || null,
        p_idempotency_key: idempotencyKey,
        p_items: lines.map((l) => ({
          item_id: l.item_id,
          quantity: Number(l.quantity),
          remarks: l.remarks.trim() || null,
        })),
      });

      if (error) throw error;

      setFeedback({
        type: 'success',
        msg: result?.duplicate
          ? 'Duplicate submission prevented.'
          : `Parts Out ${result?.reference_no} confirmed and stock deducted.`,
      });
      setModalOpen(false);
      setIdempotencyKey(crypto.randomUUID());
      setPurpose('');
      setRemarks('');
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Parts Out failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReverse = async () => {
    if (!reverseTarget) return;
    setSaving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('reverse_parts_out', {
        p_parts_out_id: reverseTarget.id,
        p_reason: reverseReason.trim(),
      });
      if (error) throw error;
      setFeedback({ type: 'success', msg: `Parts Out ${reverseTarget.reference_no} reversed.` });
      setReverseTarget(null);
      setReverseReason('');
      await reload();
    } catch (err) {
      setFeedback({ type: 'error', msg: err instanceof Error ? err.message : 'Reversal failed.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        section="Warehouse & Purchasing"
        titleLead="Parts"
        titleAccent="Out"
        subtitle="Issue parts to company trucks, heavy equipment, or maintenance jobs with automatic stock deduction."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToExcel(
                  'Parts Out Records',
                  'Parts Out Records',
                  [
                    { header: 'Reference #', key: 'reference_no' },
                    { header: 'Issued Date', key: 'issued_date' },
                    { header: 'Assignment', key: 'assignment_type' },
                    { header: 'Requested By', key: 'requested_by' },
                    { header: 'Purpose', key: 'purpose' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((r) => ({
                    reference_no: r.reference_no,
                    issued_date: r.issued_date,
                    assignment_type: r.assignment_type,
                    requested_by: r.requested_by,
                    purpose: r.purpose,
                    status: r.status,
                  }))
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" /> Excel
            </button>
            <button
              type="button"
              onClick={() =>
                exportToPdf(
                  'Parts Out Records',
                  'Parts Out Report',
                  `Total records: ${filtered.length}`,
                  [
                    { header: 'Reference #', key: 'reference_no' },
                    { header: 'Issued Date', key: 'issued_date' },
                    { header: 'Assignment', key: 'assignment_type' },
                    { header: 'Requested By', key: 'requested_by' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((r) => ({
                    reference_no: r.reference_no,
                    issued_date: r.issued_date,
                    assignment_type: r.assignment_type,
                    requested_by: r.requested_by,
                    status: r.status,
                  }))
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <FileText className="h-4 w-4 text-red-400" /> PDF
            </button>
            <button
              type="button"
              onClick={() =>
                printReport(
                  'Parts Out Records',
                  `Total records: ${filtered.length}`,
                  [
                    { header: 'Reference #', key: 'reference_no' },
                    { header: 'Issued Date', key: 'issued_date' },
                    { header: 'Assignment', key: 'assignment_type' },
                    { header: 'Requested By', key: 'requested_by' },
                    { header: 'Purpose', key: 'purpose' },
                    { header: 'Status', key: 'status' },
                  ],
                  filtered.map((r) => ({
                    reference_no: r.reference_no,
                    issued_date: r.issued_date,
                    assignment_type: r.assignment_type,
                    requested_by: r.requested_by,
                    purpose: r.purpose,
                    status: r.status,
                  })),
                  'landscape'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Printer className="h-4 w-4" /> Print
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setIdempotencyKey(crypto.randomUUID());
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:from-orange-400 hover:to-orange-500"
              >
                <Plus className="h-4 w-4" />
                Add New
              </button>
            )}
          </>
        }
      />

      {/* Summary Statistics */}
      <div className="no-print grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <ArrowUpFromLine className="h-3.5 w-3.5 shrink-0" /> Total Releases
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{partsOutStats.total}</div>
        </div>
        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Confirmed
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-900">{partsOutStats.confirmed}</div>
        </div>
        <div className="rounded-xl border border-orange-200/80 bg-orange-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-orange-800">
            <Truck className="h-3.5 w-3.5 shrink-0" /> Fleet Assigned
          </div>
          <div className="mt-1 text-2xl font-bold text-orange-900">{partsOutStats.fleetAssigned}</div>
        </div>
        <div className="rounded-xl border border-red-200/80 bg-red-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-red-800">
            <Boxes className="h-3.5 w-3.5 shrink-0" /> Units Issued
          </div>
          <div className="mt-1 text-2xl font-bold text-red-900">-{partsOutStats.totalUnits}</div>
        </div>
      </div>

      {feedback && (
        <div
          className={`no-print rounded-md border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="no-print flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by POUT #, requester, purpose, truck/equipment..."
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-orange-500 focus:outline-none"
          />
        </div>
        <select
          value={assignmentFilter}
          onChange={(e) => setAssignmentFilter(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">All Assignments</option>
          {ASSIGNMENTS.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </div>

      <div className="print-container overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="hidden items-center gap-3 border-b border-slate-300 p-4 print:flex">
          <img
            src="/images/boss-logo.png"
            alt="BossTradingSystem Logo"
            className="h-10 w-14 shrink-0 object-contain"
          />
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-orange-600">BossTradingSystem</div>
            <h2 className="text-lg font-bold">Parts Out (Issued Stock) Report</h2>
          </div>
        </div>
        <div className="table-scroll max-h-[calc(100vh-370px)] min-h-[240px] overflow-auto print:max-h-none print:overflow-visible">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3">Reference #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Assignment / Unit</th>
                <th className="px-4 py-3">Items Issued</th>
                <th className="px-4 py-3">Requested / Approved</th>
                <th className="px-4 py-3">Purpose</th>
                <th className="px-4 py-3">Status</th>
                {isAdmin && <th className="no-print px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="px-4 py-14 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center">
                      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-600 ring-8 ring-orange-50/60">
                        <ArrowUpFromLine className="h-7 w-7" />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">No Parts Out Records Found</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {records.length === 0
                          ? 'Issue parts to company trucks, heavy equipment, or maintenance jobs to deduct stock.'
                          : 'Try adjusting your search or assignment filter.'}
                      </p>
                      {canCreate && records.length === 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setIdempotencyKey(crypto.randomUUID());
                            setModalOpen(true);
                          }}
                          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-orange-700"
                        >
                          <Plus className="h-4 w-4" /> Add New Parts Out
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                paginated.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-slate-900">
                      {rec.reference_no}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(rec.issued_date)}</td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-slate-800">{rec.assignment_type}</div>
                      {rec.vehicle && (
                        <div className="text-slate-600">
                          {rec.vehicle.asset_code} — {rec.vehicle.name}
                        </div>
                      )}
                      {rec.equipment && (
                        <div className="text-slate-600">
                          {rec.equipment.asset_code} — {rec.equipment.name}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {(rec.items ?? []).map((it) => (
                        <div key={it.id} className="text-slate-700">
                          <span className="font-semibold text-red-700">-{it.quantity} {it.item?.unit}</span>{' '}
                          {it.item?.name}
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div>Req: {rec.requested_by}</div>
                      <div className="text-slate-400">App: {rec.approved_by || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{rec.purpose}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={rec.status} />
                    </td>
                    {isAdmin && (
                      <td className="no-print px-4 py-3 text-right">
                        {rec.status === 'Confirmed' && (
                          <button
                            type="button"
                            onClick={() => setReverseTarget(rec)}
                            className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                          >
                            <RotateCcw className="h-3 w-3" /> Reverse
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && (
          <div className="no-print flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of {filtered.length} records
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(safePage - 1)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(safePage + 1)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Issue Parts Out Modal */}
      <FormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        icon={<ArrowUpFromLine className="h-6 w-6" />}
        eyebrow="Warehouse • Outgoing Stock"
        titleLead="Issue"
        titleAccent="Parts Out"
        subtitle="Release spare parts to company trucks, heavy equipment, or maintenance jobs with live stock deduction."
        maxWidth="3xl"
      >
        <form onSubmit={handleSubmit}>
          <div className="space-y-4 p-6">
            <FormSection
              title="Assignment & Destination"
              icon={<Truck className="h-3.5 w-3.5" />}
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className={FORM_LABEL_CLS}>Issued Date *</label>
                  <input
                    type="date"
                    required
                    value={issuedDate}
                    onChange={(e) => setIssuedDate(e.target.value)}
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Assignment Type *</label>
                  <select
                    value={assignmentType}
                    onChange={(e) => setAssignmentType(e.target.value as AssignmentType)}
                    className={FORM_INPUT_CLS}
                  >
                    {ASSIGNMENTS.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>
                {assignmentType === 'Company Truck' && (
                  <div>
                    <label className={FORM_LABEL_CLS}>Select Truck / Vehicle *</label>
                    <select
                      required
                      value={vehicleId}
                      onChange={(e) => setVehicleId(e.target.value)}
                      className={FORM_INPUT_CLS}
                    >
                      {vehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.asset_code} — {v.name} ({v.plate_number || 'No plate'})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {assignmentType === 'Heavy Equipment' && (
                  <div>
                    <label className={FORM_LABEL_CLS}>Select Heavy Equipment *</label>
                    <select
                      required
                      value={equipmentId}
                      onChange={(e) => setEquipmentId(e.target.value)}
                      className={FORM_INPUT_CLS}
                    >
                      {equipment.map((eq) => (
                        <option key={eq.id} value={eq.id}>
                          {eq.asset_code} — {eq.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </FormSection>

            <FormSection
              title="Authorization & Purpose"
              icon={<FileText className="h-3.5 w-3.5" />}
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className={FORM_LABEL_CLS}>Purpose *</label>
                  <input
                    required
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    placeholder="e.g. 500-hr PM oil change"
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Requested By *</label>
                  <input
                    required
                    value={requestedBy}
                    onChange={(e) => setRequestedBy(e.target.value)}
                    placeholder="Mechanic / Driver name"
                    className={FORM_INPUT_CLS}
                  />
                </div>
                <div>
                  <label className={FORM_LABEL_CLS}>Approved By</label>
                  <input
                    value={approvedBy}
                    onChange={(e) => setApprovedBy(e.target.value)}
                    placeholder="Supervisor name"
                    className={FORM_INPUT_CLS}
                  />
                </div>
              </div>
            </FormSection>

            <FormSection
              title="Parts to Issue"
              icon={<Boxes className="h-3.5 w-3.5" />}
              action={
                <button
                  type="button"
                  onClick={() => setLines([...lines, { item_id: items[0]?.id ?? '', quantity: 1, remarks: '' }])}
                  className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-white px-2.5 py-1 text-xs font-semibold text-orange-700 transition hover:bg-orange-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Part
                </button>
              }
            >
              <div className="space-y-2.5">
                {lines.map((line, idx) => {
                  const selected = items.find((i) => i.id === line.item_id);
                  const maxAvail = Number(selected?.quantity_on_hand ?? 0) - Number(selected?.quantity_reserved ?? 0);
                  return (
                    <div key={idx} className="grid grid-cols-12 items-start gap-2 rounded-lg border border-slate-200/80 bg-white p-2.5">
                      <div className="col-span-12 sm:col-span-6">
                        <select
                          value={line.item_id}
                          onChange={(e) =>
                            setLines(lines.map((l, i) => (i === idx ? { ...l, item_id: e.target.value } : l)))
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                        >
                          {items.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.item_code} — {it.name} (Avail: {it.quantity_on_hand} {it.unit})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-5 sm:col-span-3">
                        <input
                          type="number"
                          min={0.01}
                          max={maxAvail}
                          step="0.01"
                          value={line.quantity}
                          onChange={(e) =>
                            setLines(lines.map((l, i) => (i === idx ? { ...l, quantity: Number(e.target.value) } : l)))
                          }
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right text-xs text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                        />
                        <div className="mt-0.5 text-right text-[10px] font-medium text-slate-500">
                          Avail: {maxAvail}
                        </div>
                      </div>
                      <div className="col-span-5 sm:col-span-2">
                        <input
                          value={line.remarks}
                          onChange={(e) =>
                            setLines(lines.map((l, i) => (i === idx ? { ...l, remarks: e.target.value } : l)))
                          }
                          placeholder="Note"
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                        />
                      </div>
                      <div className="col-span-2 flex justify-end pt-1 sm:col-span-1">
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                            className="rounded p-1 text-red-500 transition hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </FormSection>

            <div>
              <label className={FORM_LABEL_CLS}>Remarks</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Additional notes or job order references..."
                className={FORM_INPUT_CLS}
              />
            </div>
          </div>

          <div className={FORM_FOOTER_CLS}>
            <button type="button" onClick={() => setModalOpen(false)} className={FORM_CANCEL_BTN_CLS}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={FORM_SUBMIT_BTN_CLS}>
              <ArrowUpFromLine className="h-4 w-4" />
              {saving ? 'Issuing...' : 'Confirm Parts Out'}
            </button>
          </div>
        </form>
      </FormModal>

      <ConfirmDialog
        open={Boolean(reverseTarget)}
        title="Reverse Parts Out Transaction"
        message={`Reverse ${reverseTarget?.reference_no}? This will return the issued quantities back into warehouse stock.`}
        confirmLabel="Reverse Transaction"
        variant="danger"
        loading={saving}
        reasonRequired
        reason={reverseReason}
        onReasonChange={setReverseReason}
        onConfirm={handleReverse}
        onCancel={() => {
          setReverseTarget(null);
          setReverseReason('');
        }}
      />
    </div>
  );
}
