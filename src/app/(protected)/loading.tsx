export default function ProtectedLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded bg-slate-200" />
          <div className="h-4 w-80 rounded bg-slate-200" />
        </div>
        <div className="h-9 w-28 rounded-md bg-slate-200" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="h-20 rounded-lg border border-slate-200 bg-white" />
        <div className="h-20 rounded-lg border border-slate-200 bg-white" />
        <div className="h-20 rounded-lg border border-slate-200 bg-white" />
        <div className="h-20 rounded-lg border border-slate-200 bg-white" />
      </div>
      <div className="h-96 rounded-lg border border-slate-200 bg-white" />
    </div>
  );
}
