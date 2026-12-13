// Why: framed centered empty/error panel over a subtle CSS grid backdrop.
import GridBackdrop from './GridBackdrop.jsx';
import Panel from './Panel.jsx';

export default function EmptyState({ title, backdrop = true, children }) {
  const inner = (
    <Panel className="max-w-md px-6 py-6 text-center">
      <p className="text-base font-medium text-fg">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </Panel>
  );

  if (!backdrop) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 py-12">{inner}</div>
    );
  }

  return (
    <GridBackdrop className="flex h-full min-h-[260px] flex-col items-center justify-center px-6 py-12">
      {inner}
    </GridBackdrop>
  );
}
