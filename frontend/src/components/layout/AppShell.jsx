// Why: the workspace frame: bins sidebar on wide screens, then the top bar, status strip and content.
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

export default function AppShell({ bins, currentSlug, unread, children }) {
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
    <div className="flex h-screen">
      <BinsSidebar
        bins={bins}
        currentSlug={currentSlug}
        unread={unread}
        collapsed={collapsed}
        onToggle={toggleSidebar}
      />
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
