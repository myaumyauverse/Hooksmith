// Why: Postman-style request inspector with metadata strip, docked Respond-now hold panel, and ARIA tabs.
import { useState } from 'react';
import { MethodBadge } from '../common/Badge.jsx';
import { Select } from '../common/Field.jsx';
import Panel from '../common/Panel.jsx';
import SectionLabel from '../common/SectionLabel.jsx';
import Tabs, { TabPanel } from '../common/Tabs.jsx';
import ForwardNow from '../forward/ForwardNow.jsx';
import ReplayPanel from '../replay/ReplayPanel.jsx';
import Annotations from './Annotations.jsx';
import BodyViewer from './BodyViewer.jsx';
import CopyCurlButton from './CopyCurlButton.jsx';
import CurlView from './CurlView.jsx';
import HeadersTable from './HeadersTable.jsx';
import MetaCard from './MetaCard.jsx';
import RespondNowPanel from './RespondNowPanel.jsx';
import SignatureBadge from './SignatureBadge.jsx';
import SignaturePanel from './SignaturePanel.jsx';

/** Picks another request to diff against; the older of the two is always shown as "from". */
function CompareSelect({ request, others, onCompare }) {
  const choices = others.filter((r) => r.id !== request.id);
  if (!onCompare || choices.length === 0) return null;
  return (
    <Select
      label="Compare with another request"
      srOnlyLabel
      value=""
      onChange={(e) => e.target.value && onCompare(e.target.value)}
      wrapperClassName="w-48"
      className="py-1 text-xs"
    >
      <option value="">Compare with…</option>
      {choices.map((r) => (
        <option key={r.id} value={r.id}>
          #{r.seq} {r.method} {r.path}
        </option>
      ))}
    </Select>
  );
}

export default function RequestInspector({
  request,
  slug,
  manageToken,
  onReplayed,
  onAnnotated,
  onDeleted,
  others = [],
  onCompare,
  forward,
}) {
  const [tab, setTab] = useState('Body');
  const headerCount = Object.keys(request.headers ?? {}).length;
  const queryCount = Object.keys(request.query ?? {}).length;

  const tabs = [
    { id: 'Overview', label: 'Overview' },
    { id: 'Headers', label: 'Headers', count: headerCount },
    { id: 'Body', label: 'Body' },
    { id: 'Query', label: 'Query', count: queryCount },
    ...(slug ? [{ id: 'cURL', label: 'cURL' }] : []),
    { id: 'Signature', label: 'Signature' },
    { id: 'Replay', label: 'Replay', count: request.replayHistory?.length ?? 0 },
  ];

  return (
    <article className="space-y-4 p-4 sm:p-5">
      <header className="space-y-2 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <MethodBadge method={request.method} />
          <span className="font-mono text-sm break-all text-fg">
            {request.fullUrl ?? request.path}
          </span>
          <SignatureBadge signature={request.signature} />
        </div>
        <p className="font-mono text-xs text-muted">
          #{request.seq} · {new Date(request.receivedAt).toLocaleString()}
        </p>
        {slug && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <CopyCurlButton requestId={request.id} slug={slug} />
            <CompareSelect request={request} others={others} onCompare={onCompare} />
            {forward && (
              <ForwardNow
                request={request}
                target={forward.target}
                result={forward.result}
                onForward={forward.onForward}
              />
            )}
          </div>
        )}
      </header>

      <div className="space-y-3">
        <MetaCard request={request} />
        <RespondNowPanel request={request} manageToken={manageToken} onResponded={onAnnotated} />
        <Annotations
          request={request}
          manageToken={manageToken}
          onChanged={onAnnotated}
          onDeleted={onDeleted}
        />
      </div>

      <Tabs
        tabs={tabs}
        value={tab}
        onChange={setTab}
        ariaLabel="Request inspector sections"
        idPrefix="insp"
        variant="underline"
      />

      <TabPanel idPrefix="insp" id={tab} active>
        {tab === 'Overview' && (
          <Panel className="space-y-2 p-4 text-sm">
            <SectionLabel>Summary</SectionLabel>
            <p className="font-mono text-xs text-muted">
              ID: <span className="text-fg">{request.id}</span> · Seq #{request.seq} · Method{' '}
              <span className="text-fg">{request.method}</span> · Content-Type{' '}
              <span className="text-fg">{request.contentType || 'none'}</span>
            </p>
            <p className="font-mono text-xs text-muted">
              Headers: {headerCount} · Query params: {queryCount} · Replays:{' '}
              {request.replayHistory?.length ?? 0}
            </p>
          </Panel>
        )}
        {tab === 'Body' && <BodyViewer request={request} slug={slug} />}
        {tab === 'Headers' && <HeadersTable data={request.headers} emptyText="No headers" />}
        {tab === 'Query' && <HeadersTable data={request.query} emptyText="No query parameters" />}
        {tab === 'cURL' && slug && <CurlView requestId={request.id} slug={slug} />}
        {tab === 'Signature' && <SignaturePanel request={request} manageToken={manageToken} />}
        {tab === 'Replay' && (
          <ReplayPanel
            request={request}
            slug={slug}
            manageToken={manageToken}
            onReplayed={onReplayed}
          />
        )}
      </TabPanel>
    </article>
  );
}
