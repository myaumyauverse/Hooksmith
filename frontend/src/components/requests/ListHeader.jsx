// Why: the strip above the request list: how many are shown, sort order, search and export.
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
    <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-1.5 text-xs">
      <span
        data-testid="list-count"
        className="font-medium text-slate-700"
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
          className="rounded px-2 py-0.5 text-indigo-700 hover:bg-indigo-50"
        >
          Mark {unreadCount} read
        </button>
      )}
      <button
        type="button"
        onClick={() => onSort(sort === 'asc' ? 'desc' : 'asc')}
        aria-label={`Sort: ${sort === 'asc' ? 'oldest' : 'newest'} first. Change order`}
        className="rounded px-2 py-0.5 text-slate-600 hover:bg-slate-100"
      >
        {sort === 'asc' ? 'Oldest first' : 'Newest first'} ⇅
      </button>
      <span className="ml-auto flex items-center gap-1">
        <button
          type="button"
          aria-expanded={searchOpen}
          onClick={onToggleSearch}
          className={`rounded px-2 py-0.5 hover:bg-slate-100 ${
            searching ? 'font-medium text-indigo-700' : 'text-slate-600'
          }`}
        >
          Search{searching ? ' •' : ''}
        </button>
        <ExportMenu slug={slug} filters={filters} sort={sort} />
      </span>
    </div>
  );
}
