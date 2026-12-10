import { Loader2 } from 'lucide-react';

export default function ProtectedLoading() {
  return (
    <div className="flex min-h-[45vh] items-center justify-center">
      <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-5 py-3 shadow-xs">
        <Loader2 className="h-5 w-5 animate-spin text-orange-600" />
        <span className="text-sm font-medium text-slate-700">Loading...</span>
      </div>
    </div>
  );
}
