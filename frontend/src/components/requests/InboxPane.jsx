// Why: the left pane of the workspace: list header (count, sort, search, export), the search form,
// the list itself (live inbox or search results) and paging.
import { useState } from 'react';
import { EMPTY_FILTERS } from '../../lib/requestFilters.js';
import Button from '../common/Button.jsx';
import ListHeader from './ListHeader.jsx';
import RequestList from './RequestList.jsx';
import SearchPanel from './SearchPanel.jsx';

export default function InboxPane({
  slug,
  hookUrl,
  inbox,
  search,
  shown,
  sort,
  onSort,
  filters,
  onFilters,
  selectedId,
  onSelect,
  max,
  unreadIds,
  onMarkAllRead,
  forwarded,
  searchOpen: controlledSearchOpen,
  onToggleSearch: controlledOnToggleSearch,
}) {
  const [localSearchOpen, setLocalSearchOpen] = useState(false);
  const searchOpen = controlledSearchOpen ?? localSearchOpen;
  const toggleSearch = controlledOnToggleSearch ?? (() => setLocalSearchOpen((o) => !o));
  const searching = search.active;

  return (
    <div data-tour="inbox-list" className="flex h-full flex-col">
      <ListHeader
        count={searching ? search.total : inbox.total}
        max={max}
        unreadCount={unreadIds?.size ?? 0}
        onMarkAllRead={onMarkAllRead}
        searching={searching}
        sort={sort}
        onSort={onSort}
        searchOpen={searchOpen}
        onToggleSearch={toggleSearch}
        slug={slug}
        filters={filters}
      />
      {searchOpen && (
        <SearchPanel
          initial={filters ?? EMPTY_FILTERS}
          onApply={onFilters}
          onClear={() => onFilters(null)}
        />
      )}
      {searching && search.error && (
        <p role="alert" className="border-b border-err-border bg-err-bg px-3 py-2 text-xs text-err">
          Search failed: {search.error.message}
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <RequestList
          requests={shown}
          loading={searching ? search.loading && shown.length === 0 : inbox.loading}
          error={searching ? null : inbox.error}
          mode={inbox.mode}
          searching={searching}
          unreadIds={unreadIds}
          forwarded={forwarded}
          selectedId={selectedId}
          onSelect={onSelect}
          hookUrl={hookUrl}
        />
        {(searching ? search.hasMore : inbox.hasOlder && sort === 'desc') && shown.length > 0 && (
          <div className="p-2 text-center">
            <Button
              variant="secondary"
              className="py-1 text-xs"
              disabled={searching ? search.loading : inbox.loadingOlder}
              onClick={searching ? search.loadMore : inbox.loadOlder}
            >
              {searching ? 'Load more matches' : 'Load older'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
