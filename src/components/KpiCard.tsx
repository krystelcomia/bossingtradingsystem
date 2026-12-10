import type { LucideIcon } from 'lucide-react';

export function KpiCard({
  label,
  value,
  icon: Icon,
  variant = 'orange',
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  variant?: 'orange' | 'dark';
}) {
  const isOrange = variant === 'orange';
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-md">
      <div
        className="pointer-events-none absolute -bottom-2 -right-2 h-14 w-20"
        style={{
          clipPath: 'polygon(100% 0, 100% 100%, 0 100%)',
          background: isOrange
            ? 'linear-gradient(135deg, rgba(249,115,22,0.12) 0%, rgba(249,115,22,0.28) 100%)'
            : 'linear-gradient(135deg, rgba(30,32,35,0.06) 0%, rgba(30,32,35,0.16) 100%)',
        }}
      />
      <div className="relative z-10 flex items-center gap-3.5">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white shadow-xs ${
            isOrange
              ? 'bg-gradient-to-br from-[#fb923c] to-[#ea580c]'
              : 'bg-[#1e2023]'
          }`}
        >
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-xs font-medium text-slate-500">{label}</div>
          <div className="mt-0.5 text-2xl font-extrabold tracking-tight text-slate-900">
            {value}
          </div>
        </div>
      </div>
    </div>
  );
}
