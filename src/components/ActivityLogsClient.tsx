'use client';

import { useState, useMemo } from 'react';
import { History, Search, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import type { ActivityLog } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';
import { exportToExcel, exportToPdf, printReport } from '@/lib/export';
import { PageHeader } from './PageHeader';

export function ActivityLogsClient({ initialLogs }: { initialLogs: ActivityLog[] }) {
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('ALL');

  const modules = useMemo(
    () => Array.from(new Set(initialLogs.map((l) => l.module))).sort(),
    [initialLogs]
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return initialLogs.filter((l) => {
      if (moduleFilter !== 'ALL' && l.module !== moduleFilter) return false;
      return (
        l.action.toLowerCase().includes(q) ||
        (l.reference_no ?? '').toLowerCase().includes(q) ||
        (l.user_name ?? '').toLowerCase().includes(q) ||
        (l.user_email ?? '').toLowerCase().includes(q) ||
        (l.remarks ?? '').toLowerCase().includes(q)
      );
    });
  }, [initialLogs, search, moduleFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        section="Reporting & Audit"
        titleLead="Activity"
        titleAccent="Logs"
        subtitle="Centralized accountability log for inventory movements, purchase orders, rentals, and user actions."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToExcel(
                  'Activity History',
                  'Activity History',
                  [
                    { header: 'Date & Time', key: 'created_at' },
                    { header: 'Module', key: 'module' },
                    { header: 'Action', key: 'action' },
                    { header: 'Reference #', key: 'reference_no' },
                    { header: 'Processed By', key: 'user_name' },
                    { header: 'Remarks', key: 'remarks' },
                  ],
                  filtered.map((l) => ({
                    created_at: formatDateTime(l.created_at),
                    module: l.module,
                    action: l.action,
                    reference_no: l.reference_no ?? '',
                    user_name: l.user_name ?? l.user_email ?? '',
                    remarks: l.remarks ?? '',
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
                  'Activity History',
                  'Activity History Report',
                  `Total records: ${filtered.length}`,
                  [
                    { header: 'Date & Time', key: 'created_at' },
                    { header: 'Module', key: 'module' },
                    { header: 'Action', key: 'action' },
                    { header: 'Reference #', key: 'reference_no' },
                    { header: 'Processed By', key: 'user_name' },
                    { header: 'Remarks', key: 'remarks' },
                  ],
                  filtered.map((l) => ({
                    created_at: formatDateTime(l.created_at),
                    module: l.module,
                    action: l.action,
                    reference_no: l.reference_no ?? '',
                    user_name: l.user_name ?? l.user_email ?? '',
                    remarks: l.remarks ?? '',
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
                  'Activity History',
                  `Total records: ${filtered.length}`,
                  [
                    { header: 'Date & Time', key: 'created_at' },
                    { header: 'Module', key: 'module' },
                    { header: 'Action', key: 'action' },
                    { header: 'Reference #', key: 'reference_no' },
                    { header: 'Processed By', key: 'user_name' },
                    { header: 'Remarks', key: 'remarks' },
                  ],
                  filtered.map((l) => ({
                    created_at: formatDateTime(l.created_at),
                    module: l.module,
                    action: l.action,
                    reference_no: l.reference_no ?? '',
                    user_name: l.user_name ?? l.user_email ?? '',
                    remarks: l.remarks ?? '',
                  })),
                  'landscape'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <Printer className="h-4 w-4" /> Print
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ref #, action, user, or remarks..."
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="ALL">All Modules</option>
          {modules.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-scroll max-h-[calc(100vh-290px)] min-h-[260px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-600 shadow-[0_1px_0_0_#e2e8f0]">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Module</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Reference #</th>
                <th className="px-4 py-3">Processed By</th>
                <th className="px-4 py-3">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <History className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                    No activity logs found.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{log.module}</td>
                    <td className="px-4 py-3 font-mono text-orange-700">{log.action}</td>
                    <td className="px-4 py-3 font-mono font-semibold">{log.reference_no || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {log.user_name || log.user_email || 'System'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{log.remarks || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
