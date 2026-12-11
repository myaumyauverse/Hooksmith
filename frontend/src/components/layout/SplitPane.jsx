// Why: list on the left, detail on the right; stacks vertically on narrow screens.
export default function SplitPane({ left, right }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <aside className="max-h-72 overflow-y-auto border-b border-slate-200 bg-white md:max-h-none md:w-80 md:shrink-0 md:border-r md:border-b-0">
        {left}
      </aside>
      <section className="min-h-0 min-w-0 flex-1 overflow-y-auto">{right}</section>
    </div>
  );
}
