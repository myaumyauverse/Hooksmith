// Why: toolbar above the request list showing count, sort toggle, server search trigger, and exports.
import { SearchIcon } from '../common/icons.jsx';
import Kbd from '../common/Kbd.jsx';
import ExportMenu from './ExportMenu.jsx';

export default function ListHeader({
  count,
  max,
  unreadCount = 0,
  onMarkAllRead,
  searching,
  sort,
  onSort,
  searchOpen,
  onToggleSearch,
  slug,
  filters,
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-surface px-3 py-2 text-xs">
      <span
        data-testid="list-count"
        className="font-mono font-medium text-fg"
        title={
          searching ? undefined : 'Stored / kept by this bin (pinned requests are kept on top)'
        }
      >
        {searching
          ? `${count} match${count === 1 ? '' : 'es'}`
          : max
            ? `${Math.min(count, max)} / ${max}`
            : `${count} request${count === 1 ? '' : 's'}`}
      </span>
      {/* Announces new arrivals to screen readers without moving focus or re-reading the list. */}
      <span className="sr-only" aria-live="polite" data-testid="unread-announcer">
        {!searching && unreadCount > 0
          ? `${unreadCount} new request${unreadCount === 1 ? '' : 's'}`
          : ''}
      </span>
      {!searching && unreadCount > 0 && (
        <button
          type="button"
          onClick={onMarkAllRead}
          className="rounded-[var(--radius-control)] px-2 py-0.5 font-medium text-accent transition-colors hover:bg-accent-tint"
        >
          Mark {unreadCount} read
        </button>
      )}
      <button
        type="button"
        onClick={() => onSort(sort === 'asc' ? 'desc' : 'asc')}
        aria-label={`Sort: ${sort === 'asc' ? 'oldest' : 'newest'} first. Change order`}
        className="rounded-[var(--radius-control)] px-2 py-0.5 text-muted transition-colors hover:bg-surface-2 hover:text-fg"
      >
        {sort === 'asc' ? 'Oldest first' : 'Newest first'} ⇅
      </button>
      <span className="ml-auto flex items-center gap-1">
        <button
          type="button"
          aria-expanded={searchOpen}
          onClick={onToggleSearch}
          className={`inline-flex items-center gap-1 rounded-[var(--radius-control)] px-2 py-0.5 transition-colors hover:bg-surface-2 ${
            searching ? 'font-medium text-accent' : 'text-muted hover:text-fg'
          }`}
        >
          <SearchIcon size={12} />
          <span>Search{searching ? ' •' : ''}</span>
          <span className="hidden sm:inline">
            <Kbd>⌘K</Kbd>
          </span>
        </button>
        <ExportMenu slug={slug} filters={filters} sort={sort} />
      </span>
    </div>
  );
}
