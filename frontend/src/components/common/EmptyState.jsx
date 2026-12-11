export default function EmptyState({ title, children }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 py-12 text-center">
      <p className="font-medium text-slate-700">{title}</p>
      {children && <div className="mt-2 max-w-sm text-sm text-slate-500">{children}</div>}
    </div>
  );
}
