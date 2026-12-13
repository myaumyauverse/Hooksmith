import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useBin } from '../hooks/useBin.js';
import { useRequests } from '../hooks/useRequests.js';
import { useRequestSearch } from '../hooks/useRequestSearch.js';
import { useRules } from '../hooks/useRules.js';
import { useMonitors } from '../hooks/useMonitors.js';
import { useSeen } from '../hooks/useSeen.js';
import { useBrowserForward } from '../hooks/useBrowserForward.js';
import { useLocalBins } from '../hooks/useLocalBins.js';
import { useShareImport } from '../hooks/useShareImport.js';
import { useToast } from '../hooks/useToast.js';
import { HISTORY_MAX } from '../hooks/useReplay.js';
import TopBar from '../components/layout/TopBar.jsx';
import AppShell from '../components/layout/AppShell.jsx';
import StatusStrip from '../components/layout/StatusStrip.jsx';
import InboxActions from '../components/layout/InboxActions.jsx';
import ResponseRulesModal from '../components/config/ResponseRulesModal.jsx';
import SignatureSettingsModal from '../components/config/SignatureSettingsModal.jsx';
import RetentionModal from '../components/config/RetentionModal.jsx';
import DeleteBinModal from '../components/config/DeleteBinModal.jsx';
import RulesModal from '../components/rules/RulesModal.jsx';
import MonitorsModal from '../components/monitors/MonitorsModal.jsx';
import DiffModal from '../components/diff/DiffModal.jsx';
import ShareModal from '../components/share/ShareModal.jsx';
import ForwardModal from '../components/forward/ForwardModal.jsx';
import SplitPane from '../components/layout/SplitPane.jsx';
import InboxPane from '../components/requests/InboxPane.jsx';
import RequestInspector from '../components/requests/RequestInspector.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import GettingStarted from '../components/requests/GettingStarted.jsx';
import Button from '../components/common/Button.jsx';
import { WorkspaceSkeleton } from '../components/common/Skeleton.jsx';
import MissingBin from '../components/common/MissingBin.jsx';

export default function BinWorkspace() {
  const { slug } = useParams();
  const { bin, loading, error, notFound, retry, setBin } = useBin(slug);
  const { bins, removeBin, saveToken } = useLocalBins();
  const manageToken = useMemo(() => bins.find((b) => b.slug === slug)?.manageToken, [bins, slug]);
  const [editingRules, setEditingRules] = useState(false);
  const closeRules = useCallback(() => setEditingRules(false), []);
  const rulesState = useRules(slug, manageToken, { active: editingRules });
  const [editingMonitors, setEditingMonitors] = useState(false);
  const closeMonitors = useCallback(() => setEditingMonitors(false), []);
  const monitorsState = useMonitors(slug, manageToken, { active: editingMonitors });
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const closeDelete = useCallback(() => setDeleting(false), []);
  // Another tab (or person with the edit link) deleted the bin: reload it to show "not found".
  const inbox = useRequests(slug, {
    enabled: Boolean(bin),
    onJob: rulesState.applyJobEvent,
    onMonitor: monitorsState.applyMonitorEvent,
    onBinDeleted: retry,
  });
  const [selectedId, setSelectedId] = useState(null);
  const [sharing, setSharing] = useState(false);
  const closeShare = useCallback(() => setSharing(false), []);
  const [editingResponse, setEditingResponse] = useState(false);
  const closeResponse = useCallback(() => setEditingResponse(false), []);
  const [editingSignature, setEditingSignature] = useState(false);
  const closeSignature = useCallback(() => setEditingSignature(false), []);
  // The two requests being compared, older first: { a, b } or null.
  const [comparing, setComparing] = useState(null);
  const [editingRetention, setEditingRetention] = useState(false);
  const closeRetention = useCallback(() => setEditingRetention(false), []);
  const [sort, setSort] = useState('desc');
  const [filters, setFilters] = useState(null);
  const search = useRequestSearch(slug, filters, sort);
  const seen = useSeen(slug, inbox.requests, { ready: Boolean(bin) && !inbox.loading });
  const { markOpened } = seen;
  const { showToast } = useToast();
  const [editingForward, setEditingForward] = useState(false);
  const closeForward = useCallback(() => setEditingForward(false), []);
  const forward = useBrowserForward(slug, bin?.hookUrl, inbox.requests, {
    ready: Boolean(bin) && !inbox.loading,
    onTripped: () =>
      showToast('Forwarding switched off: more than 60 requests in a minute', 'error'),
  });
  const select = useCallback(
    (id) => {
      setSelectedId(id);
      const r = inbox.requests.find((x) => x.id === id);
      if (r) markOpened(r.seq);
    },
    [inbox.requests, markOpened],
  );
  // "(3) my-bin · Hooksmith": new requests show up in the tab title while you are elsewhere.
  useEffect(() => {
    const prefix = seen.unreadCount > 0 ? `(${seen.unreadCount}) ` : '';
    document.title = `${prefix}${slug} · Hooksmith`;
    return () => {
      document.title = 'Hooksmith';
    };
  }, [seen.unreadCount, slug]);
  const closeCompare = useCallback(() => setComparing(null), []);
  useShareImport(slug, {
    onImported: (token) => {
      saveToken(slug, token);
      showToast('Edit link accepted: this browser can now manage the bin', 'success');
    },
    onRefused: (reason) => showToast(reason, 'error'),
  });
  const { updateRequest, removeRequest } = inbox;
  const { patchResult } = search;
  const applyChange = useCallback(
    (updated) => {
      const merge = (r) => ({ ...r, ...updated });
      updateRequest(updated.id, merge);
      patchResult(updated.id, merge);
    },
    [updateRequest, patchResult],
  );
  const applyDelete = useCallback(
    (id) => {
      removeRequest(id);
      patchResult(id, null);
      setSelectedId(null);
    },
    [removeRequest, patchResult],
  );
  const addReplay = useCallback(
    (id, entry) =>
      updateRequest(id, (r) => ({
        ...r,
        replayHistory: [...(r.replayHistory ?? []), entry].slice(-HISTORY_MAX),
      })),
    [updateRequest],
  );

  if (notFound) return <MissingBin slug={slug} bins={bins} onRemove={removeBin} />;
  if (loading) {
    return <WorkspaceSkeleton />;
  }
  if (error) {
    return (
      <EmptyState title="Could not load this bin">
        <p role="alert">{error.message}</p>
        <p className="mt-1">Retrying automatically…</p>
        <Button variant="secondary" className="mt-4" onClick={retry}>
          Retry
        </Button>
      </EmptyState>
    );
  }

  // Search results replace the live list while a search is active; the live order can be reversed.
  const shown = search.active
    ? search.results
    : sort === 'asc'
      ? [...inbox.requests].reverse()
      : inbox.requests;
  const selected =
    shown.find((r) => r.id === selectedId) ??
    inbox.requests.find((r) => r.id === selectedId) ??
    null;

  return (
    <AppShell bins={bins} currentSlug={slug} unread={{ [slug]: seen.unreadCount }}>
      <TopBar hookUrl={bin.hookUrl} slug={slug} manageToken={manageToken}>
        <Button variant="secondary" onClick={() => setSharing(true)}>
          Share
        </Button>
        <Button
          variant="secondary"
          onClick={() => setEditingForward(true)}
          title="Send new requests on from this browser, e.g. to localhost"
        >
          Forward{' '}
          <span data-testid="forward-summary" className="text-xs text-slate-500">
            {forward.enabled ? 'on' : 'off'}
          </span>
        </Button>
        <Button
          variant="secondary"
          onClick={() => setEditingResponse(true)}
          disabled={!manageToken}
          title={
            manageToken
              ? 'Change what this bin sends back'
              : 'Only the browser that created this bin can change its response'
          }
        >
          Response{' '}
          <span data-testid="response-summary" className="font-mono text-xs text-slate-500">
            → {bin.response?.status ?? 200} {bin.response?.contentType ?? 'application/json'}
          </span>
        </Button>
        <Button
          variant="secondary"
          onClick={() => setEditingSignature(true)}
          disabled={!manageToken}
          title={
            manageToken
              ? 'Check HMAC signatures on incoming webhooks'
              : 'Only the browser that created this bin can change signature settings'
          }
        >
          Signatures{' '}
          <span data-testid="signature-summary" className="text-xs text-slate-500">
            {bin.signature?.enabled ? 'on' : 'off'}
          </span>
        </Button>
        <Button
          variant="secondary"
          onClick={() => setEditingRetention(true)}
          disabled={!manageToken}
          title={
            manageToken
              ? 'How long requests are kept, and what is never stored'
              : 'Only a browser with the manage token can change retention and privacy'
          }
        >
          Privacy
        </Button>
        <Button
          variant="secondary"
          onClick={() => setEditingRules(true)}
          disabled={!manageToken}
          title={
            manageToken
              ? 'Automate responses, forwarding, and notifications'
              : 'Only a browser with the manage token can manage automation rules'
          }
        >
          Rules{' '}
          <span data-testid="rules-summary" className="text-xs text-slate-500">
            {editingRules || rulesState.rules.length > 0
              ? rulesState.rules.length
              : (bin.rulesCount ?? 0)}
          </span>
        </Button>
        <Button
          variant="secondary"
          onClick={() => setEditingMonitors(true)}
          disabled={!manageToken}
          title={
            manageToken
              ? 'Schedule endpoint health checks with transition alerts'
              : 'Only a browser with the manage token can manage monitors'
          }
        >
          Monitors
        </Button>
        <InboxActions
          slug={slug}
          manageToken={manageToken}
          onSent={(request) => {
            setSelectedId(request.id);
            inbox.refresh();
          }}
          onCleared={() => {
            setSelectedId(null);
            inbox.refresh();
          }}
        />
        {manageToken && (
          <Button
            variant="danger"
            onClick={() => setDeleting(true)}
            title="Delete this bin with all its requests"
          >
            Delete bin
          </Button>
        )}
      </TopBar>
      <StatusStrip
        mode={inbox.mode}
        count={inbox.requests.length}
        bin={bin}
        canManage={Boolean(manageToken)}
      />
      <SplitPane
        left={
          <InboxPane
            slug={slug}
            hookUrl={bin.hookUrl}
            inbox={inbox}
            search={search}
            shown={shown}
            sort={sort}
            onSort={setSort}
            filters={filters}
            onFilters={setFilters}
            selectedId={selected?.id}
            onSelect={select}
            max={bin.retention?.maxRequests}
            unreadIds={search.active ? undefined : seen.unreadIds}
            onMarkAllRead={seen.markAllRead}
            forwarded={forward.results}
          />
        }
        right={
          selected ? (
            <RequestInspector
              key={selected.id}
              request={selected}
              slug={slug}
              manageToken={manageToken}
              onReplayed={(entry) => addReplay(selected.id, entry)}
              onAnnotated={applyChange}
              onDeleted={applyDelete}
              others={inbox.requests}
              forward={{
                target: forward.settings.url,
                result: forward.results[selected.id],
                onForward: forward.forwardNow,
              }}
              onCompare={(otherId) => {
                const other = inbox.requests.find((r) => r.id === otherId);
                if (!other) return;
                setComparing(
                  other.seq < selected.seq ? { a: other, b: selected } : { a: selected, b: other },
                );
              }}
            />
          ) : !search.active && !inbox.loading && inbox.requests.length === 0 ? (
            <GettingStarted
              slug={slug}
              hookUrl={bin.hookUrl}
              onSent={(request) => {
                setSelectedId(request.id);
                inbox.refresh();
              }}
            />
          ) : (
            <EmptyState title="Select a request">
              Pick a request on the left to inspect it.
            </EmptyState>
          )
        }
      />
      {deleting && (
        <DeleteBinModal
          slug={slug}
          manageToken={manageToken}
          onClose={closeDelete}
          onDeleted={({ requests }) => {
            removeBin(slug);
            showToast(
              `Deleted ${slug} and ${requests} request${requests === 1 ? '' : 's'}`,
              'success',
            );
            navigate('/');
          }}
        />
      )}
      {sharing && <ShareModal slug={slug} manageToken={manageToken} onClose={closeShare} />}
      {editingForward && (
        <ForwardModal
          settings={forward.settings}
          hookUrl={bin.hookUrl}
          onSave={forward.setSettings}
          onClose={closeForward}
        />
      )}
      {editingRetention && (
        <RetentionModal
          slug={slug}
          manageToken={manageToken}
          bin={bin}
          onClose={closeRetention}
          onSaved={(updated) => {
            setBin(updated);
            showToast('Retention and privacy saved', 'success');
          }}
        />
      )}
      {editingRules && (
        <RulesModal
          rulesState={rulesState}
          onClose={closeRules}
          onNotice={(msg, kind = 'success') => showToast(msg, kind)}
        />
      )}
      {editingMonitors && (
        <MonitorsModal
          monitorsState={monitorsState}
          onClose={closeMonitors}
          onNotice={(msg, kind = 'success') => showToast(msg, kind)}
        />
      )}
      {comparing && (
        <DiffModal slug={slug} a={comparing.a} b={comparing.b} onClose={closeCompare} />
      )}
      {editingSignature && (
        <SignatureSettingsModal
          slug={slug}
          manageToken={manageToken}
          bin={bin}
          onClose={closeSignature}
          onSaved={(updated) => {
            setBin(updated);
            showToast('Signature settings saved', 'success');
          }}
        />
      )}
      {editingResponse && (
        <ResponseRulesModal
          slug={slug}
          manageToken={manageToken}
          bin={bin}
          latestRequest={inbox.requests[0]}
          onClose={closeResponse}
          onSaved={(updated) => {
            setBin(updated);
            showToast('Response saved', 'success');
          }}
        />
      )}
    </AppShell>
  );
}
