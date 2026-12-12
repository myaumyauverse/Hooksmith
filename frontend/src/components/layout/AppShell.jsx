// Why: the workspace frame: bins sidebar on wide screens, then the top bar, status strip and content.
import BinsSidebar from './BinsSidebar.jsx';

export default function AppShell({ bins, currentSlug, children }) {
  return (
    <div className="flex h-screen">
      <BinsSidebar bins={bins} currentSlug={currentSlug} />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
