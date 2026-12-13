// Why: collapsible workspace navigation rail & mobile drawer: bins list, config panels, share links.
import { Link } from 'react-router-dom';
import { apiUrl } from '../../api/baseUrl.js';
import { exportUrl } from '../../api/endpoints.js';
import IconButton from '../common/IconButton.jsx';
import {
  ActivityIcon,
  ArchiveIcon,
  BrandMark,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  ExternalLinkIcon,
  ForwardIcon,
  PlusIcon,
  ShareIcon,
  ShieldIcon,
  SlidersIcon,
  TrashIcon,
} from '../common/icons.jsx';
import SectionLabel from '../common/SectionLabel.jsx';

const REPO_URL = 'https://github.com/myaumyauverse/Hooksmith';

function NavActionButton({
  icon: Icon,
  label,
  summary,
  summaryTestId,
  disabled,
  title,
  onClick,
  danger = false,
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`flex w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-left text-sm transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
        danger ? 'text-err hover:bg-err-bg' : 'text-muted hover:bg-surface-2 hover:text-fg'
      }`}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Icon size={15} className="shrink-0" />
        <span className="truncate font-medium">{label}</span>
      </span>{' '}
      {summary !== undefined && (
        <span data-testid={summaryTestId} className="shrink-0 font-mono text-xs text-muted">
          {summary}
        </span>
      )}
    </button>
  );
}

function SidebarContent({ bins, currentSlug, unread = {}, onToggle, onCloseMobile, actions }) {
  const canManage = Boolean(actions?.manageToken);
  const runAction = (fn) => {
    onCloseMobile?.();
    fn?.();
  };

  return (
    <div className="flex h-full flex-col bg-surface text-fg">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-3">
        <Link
          to="/"
          className="flex items-center gap-2 text-sm font-semibold tracking-tight text-fg"
        >
          <BrandMark size={16} />
          <span>Hooksmith</span>
        </Link>
        <div className="flex items-center gap-1">
          <Link
            to="/"
            className="inline-flex items-center gap-1 rounded-[var(--radius-control)] px-2 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent-tint"
            title="Create another bin"
          >
            <PlusIcon size={12} />
            <span>New</span>
          </Link>
          {onToggle && (
            <IconButton
              variant="ghost"
              size="sm"
              onClick={onToggle}
              aria-expanded="true"
              aria-label="Collapse bins sidebar"
              title="Hide bins sidebar"
              className="hidden lg:inline-flex"
            >
              <ChevronLeftIcon />
            </IconButton>
          )}
          {onCloseMobile && (
            <IconButton
              variant="ghost"
              size="sm"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="lg:hidden"
            >
              <CloseIcon />
            </IconButton>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-2.5 py-3">
        <div>
          <SectionLabel className="px-2 pb-1.5">Bins</SectionLabel>
          <ul className="space-y-0.5">
            {bins.length === 0 && <li className="px-2 py-1 text-xs text-muted">No saved bins.</li>}
            {bins.map((b) => {
              const active = b.slug === currentSlug;
              return (
                <li key={b.slug}>
                  <Link
                    to={`/b/${b.slug}`}
                    onClick={() => onCloseMobile?.()}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 font-mono text-xs transition-colors duration-150 ${
                      active
                        ? 'bg-accent-tint font-medium text-fg'
                        : 'text-muted hover:bg-surface-2 hover:text-fg'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {active && (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 shrink-0 rounded-[2px] bg-accent"
                        />
                      )}
                      <span className="truncate">{b.name || b.slug}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {unread[b.slug] > 0 && (
                        <span
                          aria-label={`${unread[b.slug]} unread`}
                          className="rounded-[var(--radius-control)] bg-accent px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold text-on-accent"
                        >
                          {unread[b.slug]}
                        </span>
                      )}
                      {!b.manageToken && (
                        <span className="text-[10px] text-muted" title="No manage token">
                          view
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {actions && (
          <>
            <div>
              <SectionLabel className="px-2 pb-1.5">Configure</SectionLabel>
              <div className="space-y-0.5">
                <NavActionButton
                  icon={SlidersIcon}
                  label="Response"
                  summary={`→ ${actions.responseSummary}`}
                  summaryTestId="response-summary"
                  disabled={!canManage}
                  title={
                    canManage
                      ? 'Change what this bin sends back'
                      : 'Only the browser that created this bin can change its response'
                  }
                  onClick={() => runAction(actions.onOpenResponse)}
                />
                <NavActionButton
                  icon={ActivityIcon}
                  label="Rules"
                  summary={actions.rulesCount}
                  summaryTestId="rules-summary"
                  disabled={!canManage}
                  title={
                    canManage
                      ? 'Automate responses, forwarding, and notifications'
                      : 'Only a browser with the manage token can manage automation rules'
                  }
                  onClick={() => runAction(actions.onOpenRules)}
                />
                <NavActionButton
                  icon={ShieldIcon}
                  label="Signatures"
                  summary={actions.signatureEnabled ? 'on' : 'off'}
                  summaryTestId="signature-summary"
                  disabled={!canManage}
                  title={
                    canManage
                      ? 'Check HMAC signatures on incoming webhooks'
                      : 'Only the browser that created this bin can change signature settings'
                  }
                  onClick={() => runAction(actions.onOpenSignatures)}
                />
                <NavActionButton
                  icon={ArchiveIcon}
                  label="Privacy"
                  disabled={!canManage}
                  title={
                    canManage
                      ? 'How long requests are kept, and what is never stored'
                      : 'Only a browser with the manage token can change retention and privacy'
                  }
                  onClick={() => runAction(actions.onOpenRetention)}
                />
                <NavActionButton
                  icon={ActivityIcon}
                  label="Monitors"
                  disabled={!canManage}
                  title={
                    canManage
                      ? 'Schedule endpoint health checks with transition alerts'
                      : 'Only a browser with the manage token can manage monitors'
                  }
                  onClick={() => runAction(actions.onOpenMonitors)}
                />
              </div>
            </div>

            <div>
              <SectionLabel className="px-2 pb-1.5">Share</SectionLabel>
              <div className="space-y-0.5">
                <NavActionButton
                  icon={ShareIcon}
                  label="Share"
                  onClick={() => runAction(actions.onOpenShare)}
                />
                <NavActionButton
                  icon={ForwardIcon}
                  label="Forward"
                  summary={actions.forwardEnabled ? 'on' : 'off'}
                  summaryTestId="forward-summary"
                  title="Send new requests on from this browser, e.g. to localhost"
                  onClick={() => runAction(actions.onOpenForward)}
                />
                {currentSlug && (
                  <div className="flex items-center gap-1 px-2.5 pt-1">
                    <span className="text-xs text-muted">Export:</span>
                    {['csv', 'json', 'har'].map((fmt) => (
                      <a
                        key={fmt}
                        href={exportUrl(currentSlug, fmt, {
                          filters: actions.filters,
                          sort: actions.sort,
                        })}
                        download
                        className="rounded-[var(--radius-control)] border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] uppercase text-muted transition-colors hover:border-border-strong hover:text-fg"
                      >
                        {fmt}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="space-y-1 border-t border-border p-2.5">
        {actions && canManage && (
          <NavActionButton
            icon={TrashIcon}
            label="Delete bin"
            danger
            title="Delete this bin with all its requests"
            onClick={() => runAction(actions.onOpenDelete)}
          />
        )}
        <div className="flex items-center justify-between gap-2 px-2 py-1 text-xs text-muted">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-fg"
          >
            <span>GitHub</span>
            <ExternalLinkIcon size={12} />
          </a>
          <a
            href={apiUrl('/api/docs')}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-fg"
          >
            <span>API Docs</span>
            <ExternalLinkIcon size={12} />
          </a>
        </div>
      </div>
    </div>
  );
}

export default function BinsSidebar({
  bins,
  currentSlug,
  unread = {},
  collapsed = false,
  onToggle,
  mobileOpen = false,
  onCloseMobile,
  actions,
}) {
  return (
    <>
      {collapsed ? (
        <aside
          aria-label="Your bins (collapsed)"
          className="hidden w-12 shrink-0 flex-col items-center gap-2 border-r border-border bg-surface py-2.5 lg:flex"
        >
          <IconButton
            variant="ghost"
            size="sm"
            onClick={onToggle}
            aria-expanded="false"
            aria-label="Expand bins sidebar"
            title="Show bins sidebar"
          >
            <ChevronRightIcon />
          </IconButton>
          {actions && (
            <div className="mt-2 flex flex-col items-center gap-1.5">
              <IconButton
                variant="ghost"
                size="sm"
                onClick={actions.onOpenResponse}
                disabled={!actions.manageToken}
                aria-label="Response settings"
                title="Response settings"
              >
                <SlidersIcon size={15} />
              </IconButton>
              <IconButton
                variant="ghost"
                size="sm"
                onClick={actions.onOpenRules}
                disabled={!actions.manageToken}
                aria-label="Automation rules"
                title="Automation rules"
              >
                <ActivityIcon size={15} />
              </IconButton>
              <IconButton
                variant="ghost"
                size="sm"
                onClick={actions.onOpenShare}
                aria-label="Share bin"
                title="Share bin"
              >
                <ShareIcon size={15} />
              </IconButton>
            </div>
          )}
        </aside>
      ) : (
        <nav
          aria-label="Your bins"
          className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface lg:flex"
        >
          <SidebarContent
            bins={bins}
            currentSlug={currentSlug}
            unread={unread}
            onToggle={onToggle}
            actions={actions}
          />
        </nav>
      )}

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div aria-hidden="true" onClick={onCloseMobile} className="fixed inset-0 bg-black/60" />
          <nav
            aria-label="Workspace menu"
            className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-border bg-surface"
          >
            <SidebarContent
              bins={bins}
              currentSlug={currentSlug}
              unread={unread}
              onCloseMobile={onCloseMobile}
              actions={actions}
            />
          </nav>
        </div>
      )}
    </>
  );
}
