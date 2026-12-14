// Why: main workspace page orchestrating bin loading, live SSE inbox, rules, monitors, and inspector.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { sendTestWebhook } from '../api/endpoints.js';
import Button from '../components/common/Button.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import FeatureTour from '../components/common/FeatureTour.jsx';
import MissingBin from '../components/common/MissingBin.jsx';
import { WorkspaceSkeleton } from '../components/common/Skeleton.jsx';
import DeleteBinModal from '../components/config/DeleteBinModal.jsx';
import ResponseRulesModal from '../components/config/ResponseRulesModal.jsx';
import RetentionModal from '../components/config/RetentionModal.jsx';
import SignatureSettingsModal from '../components/config/SignatureSettingsModal.jsx';
import DiffModal from '../components/diff/DiffModal.jsx';
import ForwardModal from '../components/forward/ForwardModal.jsx';
import AppShell from '../components/layout/AppShell.jsx';
import InboxActions from '../components/layout/InboxActions.jsx';
import SplitPane from '../components/layout/SplitPane.jsx';
import StatusStrip from '../components/layout/StatusStrip.jsx';
import TopBar from '../components/layout/TopBar.jsx';
import MonitorsModal from '../components/monitors/MonitorsModal.jsx';
import GettingStarted from '../components/requests/GettingStarted.jsx';
import InboxPane from '../components/requests/InboxPane.jsx';
import RequestInspector from '../components/requests/RequestInspector.jsx';
import RulesModal from '../components/rules/RulesModal.jsx';
import ShareModal from '../components/share/ShareModal.jsx';
import { useBin } from '../hooks/useBin.js';
import { useBrowserForward } from '../hooks/useBrowserForward.js';
import { useLocalBins } from '../hooks/useLocalBins.js';
import { useMonitors } from '../hooks/useMonitors.js';
import { HISTORY_MAX } from '../hooks/useReplay.js';
import { useRequests } from '../hooks/useRequests.js';
import { useRequestSearch } from '../hooks/useRequestSearch.js';
import { useRules } from '../hooks/useRules.js';
import { useSeen } from '../hooks/useSeen.js';
import { useShareImport } from '../hooks/useShareImport.js';
import { useToast } from '../hooks/useToast.js';
import { useTour } from '../hooks/useTour.js';
import { useMediaQuery } from '../hooks/useMediaQuery.js';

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
  const [searchParams, setSearchParams] = useSearchParams();
  const [deleting, setDeleting] = useState(false);
  const closeDelete = useCallback(() => setDeleting(false), []);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [tourSampleBusy, setTourSampleBusy] = useState(false);
  const tour = useTour(6);

  // Another tab (or person with the edit link) deleted the bin: reload it to show "not found".
  const inbox = useRequests(slug, {
    enabled: Boolean(bin),
    onJob: rulesState.applyJobEvent,
    onMonitor: monitorsState.applyMonitorEvent,
    onBinDeleted: retry,
  });
  const [selectedId, setSelectedId] = useState(null);
  const wide = useMediaQuery('(min-width: 1024px)');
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

  // Launch guided tour only when requested via ?tour=1 from Landing, then strip the flag.
  useEffect(() => {
    if (!bin || searchParams.get('tour') !== '1') return;
    tour.start(0);
    const next = new URLSearchParams(searchParams);
    next.delete('tour');
    setSearchParams(next, { replace: true });
  }, [bin, searchParams, setSearchParams, tour]);

  const handleTourSample = useCallback(async () => {
    setTourSampleBusy(true);
    try {
      const { request } = await sendTestWebhook(slug, 'stripe');
      setSelectedId(request.id);
      inbox.refresh();
      showToast(`Sample Stripe webhook received (#${request.seq})`, 'success');
    } catch (err) {
      showToast(`Could not send sample: ${err.message}`, 'error');
    } finally {
      setTourSampleBusy(false);
    }
  }, [inbox, showToast, slug]);

  const tourSteps = useMemo(
    () => [
      {
        selector: '[data-tour="hook-url"]',
        title: 'Copy your endpoint URL',
        description:
          'Point Stripe, GitHub, Razorpay or curl at this URL. Any method, sub-path or body up to 1 MB is captured. The arrow next to Copy also copies a cURL command or a share link.',
      },
      {
        selector: '[data-tour="send-test"]',
        title: 'Send a test webhook',
        description:
          'Pick a sender on the left of this control, then press Send test webhook to fire a signed sample. Clear, next to it, empties the inbox after asking first.',
        action:
          inbox.requests.length === 0
            ? {
                label: tourSampleBusy ? 'Sending sample…' : 'Send sample Stripe hit',
                disabled: tourSampleBusy,
                onClick: handleTourSample,
              }
            : null,
      },
      {
        selector: '[data-tour="inbox-list"]',
        title: 'Watch requests arrive live',
        description:
          'Each hit streams in over SSE with its method, status, size and latency. Filter with the chips, flip the order, or press Search (⌘K) in this header to search bodies on the server.',
      },
      {
        selector: '[data-tour="inspector"]',
        title: 'Inspect, compare and replay',
        description:
          'The newest request opens here. Body comes first; Overview holds its details plus Pin, tags, notes and Delete. Signature checks the HMAC, Replay re-sends it, and Compare with… diffs two hits.',
      },
      {
        selector: '[data-tour="config-response"]',
        title: 'Shape replies, delays & chaos',
        description:
          'Set the status, headers and a {{request.*}} body template, add delay and jitter, hold requests to answer by hand, or fail the first N hits to test retries.',
      },
      {
        selector: '[data-tour="config-automate"]',
        title: 'Automate rules, monitors & privacy',
        description:
          'Add rules that forward, call an HTTP endpoint or alert Slack and Discord, plus monitors, redaction and localhost forwarding. Replay this tour any time from the compass icon at the top.',
      },
    ],
    [handleTourSample, inbox.requests.length, tourSampleBusy],
  );

  // Cmd+K / Ctrl+K shortcut toggles the server search panel.
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  const responseSummary = `${bin?.response?.status ?? 200} ${bin?.response?.contentType ?? 'application/json'}`;
  const rulesCount =
    editingRules || rulesState.rules.length > 0 ? rulesState.rules.length : (bin?.rulesCount ?? 0);

  const sidebarActions = useMemo(
    () => ({
      manageToken,
      responseSummary,
      rulesCount,
      signatureEnabled: Boolean(bin?.signature?.enabled),
      forwardEnabled: forward.enabled,
      filters,
      sort,
      onOpenResponse: () => setEditingResponse(true),
      onOpenRules: () => setEditingRules(true),
      onOpenSignatures: () => setEditingSignature(true),
      onOpenRetention: () => setEditingRetention(true),
      onOpenMonitors: () => setEditingMonitors(true),
      onOpenShare: () => setSharing(true),
      onOpenForward: () => setEditingForward(true),
      onOpenDelete: () => setDeleting(true),
    }),
    [
      manageToken,
      responseSummary,
      rulesCount,
      bin?.signature?.enabled,
      forward.enabled,
      filters,
      sort,
    ],
  );

  // On wide screens open the first listed request instead of an empty inspector. Only when nothing
  // is selected, so a request the user is reading never swaps out as new ones arrive.
  const firstShownId = search.active
    ? search.results[0]?.id
    : sort === 'asc'
      ? inbox.requests.at(-1)?.id
      : inbox.requests[0]?.id;
  useEffect(() => {
    if (!wide || selectedId || !firstShownId) return;
    setSelectedId(firstShownId);
  }, [wide, selectedId, firstShownId]);

  if (notFound) return <MissingBin slug={slug} bins={bins} onRemove={removeBin} />;
  if (loading) return <WorkspaceSkeleton />;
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
    <AppShell
      bins={bins}
      currentSlug={slug}
      unread={{ [slug]: seen.unreadCount }}
      sidebarActions={sidebarActions}
      mobileMenuOpen={mobileMenuOpen}
      onCloseMobile={() => setMobileMenuOpen(false)}
    >
      <a
        href="#workspace-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-[var(--radius-control)] focus:bg-accent focus:px-3 focus:py-1.5 focus:text-sm focus:font-medium focus:text-on-accent"
      >
        Skip to content
      </a>
      <TopBar
        hookUrl={bin.hookUrl}
        slug={slug}
        manageToken={manageToken}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        onStartTour={() => tour.start(0)}
      >
        <InboxActions
          slug={slug}
          manageToken={manageToken}
          hasRequests={inbox.requests.length > 0}
          onSent={(request) => {
            setSelectedId(request.id);
            inbox.refresh();
          }}
          onCleared={() => {
            setSelectedId(null);
            inbox.refresh();
          }}
        />
      </TopBar>
      <StatusStrip
        mode={inbox.mode}
        count={inbox.requests.length}
        bin={bin}
        canManage={Boolean(manageToken)}
        forwardEnabled={forward.enabled}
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
            searchOpen={searchOpen}
            onToggleSearch={() => setSearchOpen((o) => !o)}
          />
        }
        right={
          <div data-tour="inspector" className="h-full">
            {selected ? (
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
                    other.seq < selected.seq
                      ? { a: other, b: selected }
                      : { a: selected, b: other },
                  );
                }}
              />
            ) : !search.active && !inbox.loading && inbox.requests.length === 0 ? (
              <GettingStarted
                slug={slug}
                hookUrl={bin.hookUrl}
                onStartTour={() => tour.start(0)}
                onSent={(request) => {
                  setSelectedId(request.id);
                  inbox.refresh();
                }}
              />
            ) : (
              <EmptyState title="Select a request">
                Pick a request on the left to inspect it.
              </EmptyState>
            )}
          </div>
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
      <FeatureTour
        open={tour.open}
        step={tourSteps[tour.stepIndex]}
        stepIndex={tour.stepIndex}
        total={tour.total}
        onNext={tour.next}
        onPrev={tour.prev}
        onClose={tour.close}
      />
    </AppShell>
  );
}
