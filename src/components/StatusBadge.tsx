'use client';

import { cn, getStatusBadgeClass } from '@/lib/utils';

export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        getStatusBadgeClass(status),
        className
      )}
    >
      {status}
    </span>
  );
}
