// Why: workspace top bar: mobile nav trigger, logo › slug breadcrumb, mono hook URL with Copy +
// CopyMenu, inbox actions, and tour/theme icons. Search lives in the list header (and on ⌘K).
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
} from '../common/icons.jsx';
import ThemeToggle from '../common/ThemeToggle.jsx';
import CopyMenu from './CopyMenu.jsx';

export default function TopBar({
  hookUrl,
  slug,
  manageToken,
  onOpenMobileMenu,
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
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-surface px-4 py-2.5 sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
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
            <span className={slug ? 'sr-only' : ''}>Hooksmith</span>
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

      <div
        data-tour="hook-url"
        className="order-3 flex min-w-0 basis-full items-center gap-1.5 md:order-none md:basis-0 md:flex-1"
      >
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

      {children && <div className="order-4 w-full sm:w-auto md:order-none">{children}</div>}

      <div className="order-2 ml-auto flex items-center gap-1.5 md:order-none md:ml-0">
        {onStartTour && (
          <IconButton
            variant="secondary"
            size="sm"
            onClick={onStartTour}
            aria-label="Start guided tour"
            title="Guided tour: a step-by-step walkthrough of this workspace"
            className="min-h-9 min-w-9"
          >
            <CompassIcon size={15} />
          </IconButton>
        )}
        <ThemeToggle />
      </div>
    </header>
  );
}
