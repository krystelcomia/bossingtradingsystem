import type { ReactNode } from 'react';

export function PageHeader({
  section,
  titleLead,
  titleAccent,
  subtitle,
  actions,
}: {
  section: string;
  titleLead: string;
  titleAccent: string;
  subtitle: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="no-print relative overflow-hidden rounded-xl border border-slate-800 bg-gradient-to-r from-[#14171c] via-[#1b1f26] to-[#232830] px-4 py-4 text-white shadow-md sm:px-6 sm:py-5">
      <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-orange-400 to-orange-600" />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold uppercase tracking-widest text-orange-400">
            <span>BossTradingSystem</span>
            <span className="text-slate-500">&bull;</span>
            <span className="text-slate-300">{section}</span>
          </div>
          <h1 className="mt-0.5 inline-block break-words bg-gradient-to-r from-white via-[#fdba74] to-[#f97316] bg-clip-text text-xl font-bold tracking-tight text-transparent sm:text-2xl">
            {titleLead} {titleAccent}
          </h1>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-300 sm:text-sm">{subtitle}</p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>}
      </div>
    </div>
  );
}
