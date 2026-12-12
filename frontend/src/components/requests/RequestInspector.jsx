import { useState } from 'react';
import { methodColor } from '../../lib/methodColors.js';
import { formatBytes } from '../../lib/format.js';
import Badge from '../common/Badge.jsx';
import BodyViewer from './BodyViewer.jsx';
import HeadersTable from './HeadersTable.jsx';
import ReplayPanel from '../replay/ReplayPanel.jsx';

const TABS = ['Body', 'Headers', 'Query', 'Replay'];

export default function RequestInspector({ request, slug, manageToken, onReplayed }) {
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
        </div>
        <p className="text-xs text-slate-500">
          #{request.seq} · {new Date(request.receivedAt).toLocaleString()} ·{' '}
          {formatBytes(request.sizeBytes)}
          {request.contentType ? ` · ${request.contentType}` : ''}
          {request.ip ? ` · from ${request.ip}` : ''}
        </p>
      </header>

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
        {tab === 'Body' && <BodyViewer request={request} />}
        {tab === 'Headers' && <HeadersTable data={request.headers} emptyText="No headers" />}
        {tab === 'Query' && <HeadersTable data={request.query} emptyText="No query parameters" />}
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
