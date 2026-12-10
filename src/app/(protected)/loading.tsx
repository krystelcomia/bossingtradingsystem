import { Loader2 } from 'lucide-react';

export default function ProtectedLoading() {
  return (
    <div className="flex min-h-[45vh] items-center justify-center">
      <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white px-7 py-5 shadow-xs">
        <div className="h-12 w-18 overflow-hidden rounded-lg bg-[#111317] p-1">
          <img
            src="/images/boss-logo.jpg"
            alt="BossTradingSystem"
            className="h-full w-full object-contain"
          />
        </div>
        <div className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-orange-600" />
          <span className="text-sm font-medium text-slate-700">Loading...</span>
        </div>
      </div>
    </div>
  );
}
