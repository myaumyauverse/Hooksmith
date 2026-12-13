// Why: workspace top bar with mobile nav drawer trigger, Hooksmith › slug breadcrumb, mono hook URL
// with Copy + CopyMenu, Search ⌘K shortcut trigger, action controls, and theme toggle.
import { Link } from 'react-router-dom';
import { useClipboard } from '../../hooks/useClipboard.js';
import { useToast } from '../../hooks/useToast.js';
import Button from '../common/Button.jsx';
import IconButton from '../common/IconButton.jsx';
import {
  BrandMark,
  CheckIcon,
  ChevronRightIcon,
  CompassIcon,
  CopyIcon,
  MenuIcon,
  SearchIcon,
} from '../common/icons.jsx';
import Kbd from '../common/Kbd.jsx';
import ThemeToggle from '../common/ThemeToggle.jsx';
import CopyMenu from './CopyMenu.jsx';

export default function TopBar({
  hookUrl,
  slug,
  manageToken,
  onOpenMobileMenu,
  onOpenSearch,
  onStartTour,
  children,
}) {
  const { copied, copy } = useClipboard();
  const { showToast } = useToast();

  async function handleCopy() {
    if (!(await copy(hookUrl))) {
      showToast('Copy failed, select the URL and copy it manually', 'error');
    }
  }

  return (
    <header className="flex flex-wrap items-center gap-2.5 border-b border-border bg-surface px-4 py-2.5 sm:px-5">
      <div className="flex items-center gap-2">
        {onOpenMobileMenu && (
          <IconButton
            variant="secondary"
            size="sm"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="min-h-9 min-w-9 lg:hidden"
          >
            <MenuIcon />
          </IconButton>
        )}
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 font-semibold tracking-tight text-fg hover:text-accent"
          >
            <BrandMark size={16} />
            <span>Hooksmith</span>
          </Link>
          {slug && (
            <>
              <ChevronRightIcon size={14} className="text-muted" />
              <h1 className="max-w-[140px] truncate font-mono text-xs font-medium text-fg sm:max-w-[200px]">
                {slug}
              </h1>
            </>
          )}
        </nav>
      </div>

      <div data-tour="hook-url" className="flex min-w-0 flex-1 items-center gap-1.5">
        <code
          data-testid="hook-url"
          className="min-w-0 flex-1 truncate rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1.5 font-mono text-xs text-fg sm:text-[13px]"
        >
          {hookUrl}
        </code>
        <Button variant="secondary" size="sm" onClick={handleCopy} className="shrink-0">
          {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </Button>
        {slug && <CopyMenu hookUrl={hookUrl} slug={slug} manageToken={manageToken} />}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onOpenSearch && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenSearch}
            aria-label="Open search (Cmd+K)"
            className="hidden sm:inline-flex"
          >
            <SearchIcon size={14} />
            <span>Search</span>
            <Kbd>⌘K</Kbd>
          </Button>
        )}
        {children}
        {onStartTour && (
          <Button
            variant="secondary"
            size="sm"
            onClick={onStartTour}
            aria-label="Start guided tour"
            title="Step-by-step interactive walkthrough of Hooksmith"
            className="shrink-0"
          >
            <CompassIcon size={14} />
            <span className="hidden md:inline">Start guided tour</span>
          </Button>
        )}
        <ThemeToggle />
      </div>
    </header>
  );
}
