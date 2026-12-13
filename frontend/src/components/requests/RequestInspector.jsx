import { useState } from 'react';
import { methodColor } from '../../lib/methodColors.js';
import Badge from '../common/Badge.jsx';
import BodyViewer from './BodyViewer.jsx';
import HeadersTable from './HeadersTable.jsx';
import ReplayPanel from '../replay/ReplayPanel.jsx';
import CopyCurlButton from './CopyCurlButton.jsx';
import SignatureBadge from './SignatureBadge.jsx';
import SignaturePanel from './SignaturePanel.jsx';
import MetaCard from './MetaCard.jsx';
import Annotations from './Annotations.jsx';
import RespondNowPanel from './RespondNowPanel.jsx';
import ForwardNow from '../forward/ForwardNow.jsx';

const TABS = ['Body', 'Headers', 'Query', 'Signature', 'Replay'];

/** Picks another request to diff against; the older of the two is always shown as "from". */
function CompareSelect({ request, others, onCompare }) {
  const choices = others.filter((r) => r.id !== request.id);
  if (!onCompare || choices.length === 0) return null;
  return (
    <select
      aria-label="Compare with another request"
      value=""
      onChange={(e) => e.target.value && onCompare(e.target.value)}
      className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-700"
    >
      <option value="">Compare with…</option>
      {choices.map((r) => (
        <option key={r.id} value={r.id}>
          #{r.seq} {r.method} {r.path}
        </option>
      ))}
    </select>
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
  const counts = {
    Headers: headerCount,
    Query: queryCount,
    Replay: request.replayHistory?.length ?? 0,
  };

  return (
    <article className="p-4">
      <header className="space-y-1">
        <div className="flex items-center gap-2">
          <Badge className={methodColor(request.method)}>{request.method}</Badge>
          <span className="font-mono text-sm break-all">{request.fullUrl ?? request.path}</span>
          <SignatureBadge signature={request.signature} />
        </div>
        <p className="text-xs text-slate-500">
          #{request.seq} · {new Date(request.receivedAt).toLocaleString()}
        </p>
        {slug && (
          <div className="flex flex-wrap gap-2 pt-2">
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
      <div className="mt-3 space-y-3">
        <MetaCard request={request} />
        <RespondNowPanel request={request} manageToken={manageToken} onResponded={onAnnotated} />
        <Annotations
          request={request}
          manageToken={manageToken}
          onChanged={onAnnotated}
          onDeleted={onDeleted}
        />
      </div>

      <div role="tablist" className="mt-4 flex gap-1 border-b border-slate-200">
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
            className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${
              tab === name
                ? 'border-indigo-600 text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {name}
            {counts[name] !== undefined && (
              <span className="ml-1 text-xs text-slate-400">{counts[name]}</span>
            )}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="mt-4">
        {tab === 'Body' && <BodyViewer request={request} slug={slug} />}
        {tab === 'Headers' && <HeadersTable data={request.headers} emptyText="No headers" />}
        {tab === 'Query' && <HeadersTable data={request.query} emptyText="No query parameters" />}
        {tab === 'Signature' && <SignaturePanel request={request} manageToken={manageToken} />}
        {tab === 'Replay' && (
          <ReplayPanel
            request={request}
            slug={slug}
            manageToken={manageToken}
            onReplayed={onReplayed}
          />
        )}
      </div>
    </article>
  );
}
