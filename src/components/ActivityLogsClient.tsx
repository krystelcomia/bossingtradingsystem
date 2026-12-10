'use client';

import { useState, useMemo } from 'react';
import { History, Search } from 'lucide-react';
import type { ActivityLog } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';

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
    <div className="space-y-5">
      <div className="border-l-4 border-[#f97316] pl-3.5">
        <h1 className="text-2xl font-bold text-slate-900">Activity Logs &amp; Audit Trail</h1>
        <p className="text-sm text-slate-500">
          Centralized accountability log for inventory movements, purchase orders, rentals, and user actions.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ref #, action, user, or remarks..."
            className="w-full rounded-full border border-slate-200 bg-slate-50/60 py-2 pl-10 pr-4 text-sm focus:border-orange-500 focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => setModuleFilter(e.target.value)}
          className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 focus:border-orange-500 focus:outline-none"
        >
          <option value="ALL">All Modules</option>
          {modules.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>

      <div className="table-card">
        <div className="table-scroll max-h-[calc(100vh-290px)] min-h-[260px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="table-head-dark">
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
