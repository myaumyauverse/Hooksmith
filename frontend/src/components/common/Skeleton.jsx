// Why: grey placeholders shaped like the content that is loading, so the layout does not jump.
// The label is for screen readers; the shapes are hidden from them.

export function SkeletonBlock({ className = '' }) {
  return (
    <span aria-hidden="true" className={`block animate-pulse rounded bg-slate-200 ${className}`} />
  );
}

export function RequestListSkeleton({ rows = 6 }) {
  return (
    <div role="status" aria-label="Loading requests" className="divide-y divide-slate-100">
      <span className="sr-only">Loading requests</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="space-y-2 px-3 py-3">
          <span className="flex gap-2">
            <SkeletonBlock className="h-4 w-12" />
            <SkeletonBlock className="h-4 flex-1" />
          </span>
          <SkeletonBlock className="h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

export function WorkspaceSkeleton() {
  return (
    <div role="status" aria-label="Loading bin" className="flex h-screen flex-col">
      <span className="sr-only">Loading bin</span>
      <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <SkeletonBlock className="h-6 flex-1" />
        <SkeletonBlock className="h-8 w-20" />
        <SkeletonBlock className="h-8 w-28" />
      </div>
      <div className="flex flex-1">
        <div className="w-80 border-r border-slate-200 bg-white">
          <RequestListSkeleton rows={5} />
        </div>
        <div className="flex-1 space-y-3 p-6">
          <SkeletonBlock className="h-6 w-1/2" />
          <SkeletonBlock className="h-24 w-full" />
          <SkeletonBlock className="h-40 w-full" />
        </div>
      </div>
    </div>
  );
}
