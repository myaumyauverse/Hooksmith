// Why: Postman-inspired workspace split pane; stacks cleanly on small viewports.
export default function SplitPane({ left, right }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <aside className="max-h-80 overflow-hidden border-b border-border bg-surface md:max-h-none md:w-80 md:shrink-0 md:border-r md:border-b-0 lg:w-96">
        {left}
      </aside>
      <section id="workspace-main" className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-bg">
        {right}
      </section>
    </div>
  );
}
