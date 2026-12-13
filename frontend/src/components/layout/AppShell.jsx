// Why: workspace frame pairing collapsible/mobile BinsSidebar with TopBar, StatusStrip, and SplitPane.
import { useState } from 'react';
import BinsSidebar from './BinsSidebar.jsx';

export const SIDEBAR_STORAGE_KEY = 'hooksmith.sidebarCollapsed';

function readCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function AppShell({
  bins,
  currentSlug,
  unread,
  sidebarActions,
  mobileMenuOpen = false,
  onCloseMobile,
  children,
}) {
  const [collapsed, setCollapsed] = useState(readCollapsed);

  function toggleSidebar() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors (private mode / quota).
      }
      return next;
    });
  }

  return (
    <div className="flex h-screen bg-bg text-fg">
      <BinsSidebar
        bins={bins}
        currentSlug={currentSlug}
        unread={unread}
        collapsed={collapsed}
        onToggle={toggleSidebar}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={onCloseMobile}
        actions={sidebarActions}
      />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
