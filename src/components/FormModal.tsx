'use client';

import type { ReactNode } from 'react';
import { X } from 'lucide-react';

const WIDTH_MAP = {
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
} as const;

export const FORM_LABEL_CLS =
  'mb-1.5 block text-xs font-semibold tracking-wide text-slate-700';

export const FORM_INPUT_CLS =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs transition placeholder:text-slate-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 disabled:bg-slate-100 disabled:text-slate-500';

export const FORM_FOOTER_CLS =
  'flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50/80 px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:gap-2.5 sm:px-6 sm:py-4';

export const FORM_CANCEL_BTN_CLS =
  'inline-flex w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 sm:w-auto sm:py-2';

export const FORM_SUBMIT_BTN_CLS =
  'inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-orange-600 to-orange-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:from-orange-500 hover:to-amber-500 disabled:opacity-50 sm:w-auto sm:py-2';

export function FormModal({
  open,
  onClose,
  icon,
  eyebrow,
  titleLead,
  titleAccent,
  subtitle,
  maxWidth = '2xl',
  headerExtra,
  children,
}: {
  open: boolean;
  onClose: () => void;
  icon: ReactNode;
  eyebrow?: string;
  titleLead: string;
  titleAccent?: string;
  subtitle?: string;
  maxWidth?: keyof typeof WIDTH_MAP;
  headerExtra?: ReactNode;
  children: ReactNode;
}) {
  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-2.5 backdrop-blur-[2px] sm:p-4">
      <div
        className={`flex max-h-[94dvh] w-full ${WIDTH_MAP[maxWidth]} flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl sm:max-h-[92vh]`}
      >
        {/* Industrial Charcoal & Orange/Gold Modal Header */}
        <div className="relative flex items-start justify-between gap-3 border-b border-slate-800 bg-gradient-to-r from-[#14171c] via-[#1b1f26] to-[#232830] px-4 py-3 text-white sm:items-center sm:gap-4 sm:px-6 sm:py-4">
          <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-amber-400 via-orange-500 to-orange-600" />
          <div className="flex min-w-0 items-center gap-3 pl-1 sm:gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-gradient-to-br from-orange-500/25 via-amber-500/15 to-orange-600/25 text-orange-400 shadow-[0_0_20px_rgba(249,115,22,0.2)] sm:h-12 sm:w-12">
              {icon}
            </div>
            <div className="min-w-0">
              {eyebrow && (
                <div className="text-[10px] font-bold uppercase tracking-widest text-amber-400/95">
                  {eyebrow}
                </div>
              )}
              <h2 className="break-words bg-gradient-to-r from-white via-[#fdba74] to-[#f97316] bg-clip-text text-base font-bold tracking-tight text-transparent sm:text-xl">
                {titleLead}
                {titleAccent ? ` ${titleAccent}` : ''}
              </h2>
              {subtitle && (
                <p className="mt-0.5 break-words text-xs leading-snug text-slate-300">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {headerExtra}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg border border-slate-700/80 bg-slate-800/70 p-1.5 text-slate-300 transition hover:border-orange-500/40 hover:bg-slate-700 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function FormSection({
  title,
  icon,
  action,
  children,
  className = '',
}: {
  title: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-slate-200/90 bg-slate-50/75 p-4 ${className}`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {icon && (
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-orange-500/12 text-orange-600">
              {icon}
            </span>
          )}
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
            {title}
          </span>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}
