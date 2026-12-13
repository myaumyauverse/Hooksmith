// Why: shows captured bodies safely as text (Pretty JSON tree, Raw verbatim, or cURL) — never HTML.
import { useMemo, useState } from 'react';
import { jsonBodyOf } from '../../lib/jsonTree.js';
import CurlView from './CurlView.jsx';
import HeadersTable from './HeadersTable.jsx';
import JsonTree from './JsonTree.jsx';

const BINARY_PREVIEW_CHARS = 2000;
const preClass =
  'overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-code p-3 font-mono text-[13px] leading-relaxed whitespace-pre-wrap text-code-fg';

function BinaryBody({ rawBody, contentType }) {
  const truncated = rawBody.length > BINARY_PREVIEW_CHARS;
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">
        Binary body ({contentType || 'unknown type'}), shown as base64
        {truncated ? ', truncated' : ''}.
      </p>
      <pre className={`${preClass} break-all`}>{rawBody.slice(0, BINARY_PREVIEW_CHARS)}</pre>
    </div>
  );
}

function PrettyBody({ request, json }) {
  const { rawBody, parsedBody, contentType = '' } = request;
  if (json !== undefined) return <JsonTree value={json} />;
  const isForm = contentType.includes('application/x-www-form-urlencoded');
  return (
    <div className="space-y-3">
      {contentType.includes('json') && (
        <p className="text-sm text-warn">Body is not valid JSON; showing it as received.</p>
      )}
      {isForm && parsedBody && <HeadersTable data={parsedBody} />}
      <pre className={preClass}>{rawBody}</pre>
    </div>
  );
}

export default function BodyViewer({ request, slug }) {
  const { rawBody = '', isBinary, contentType = '' } = request;
  const json = useMemo(() => jsonBodyOf(request), [request]);
  const views = slug ? ['Pretty', 'Raw', 'cURL'] : ['Pretty', 'Raw'];
  const [view, setView] = useState('Pretty');

  let content;
  if (view === 'cURL') content = <CurlView requestId={request.id} slug={slug} />;
  else if (!rawBody) content = <p className="text-sm text-muted">Empty body</p>;
  else if (isBinary) content = <BinaryBody rawBody={rawBody} contentType={contentType} />;
  else if (view === 'Raw') content = <pre className={preClass}>{rawBody}</pre>;
  else content = <PrettyBody request={request} json={json} />;

  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-label="Body view"
        className="inline-flex rounded-[var(--radius-control)] border border-border bg-surface-2 p-0.5"
      >
        {views.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={view === name}
            onClick={() => setView(name)}
            className={`rounded-[var(--radius-control)] px-3 py-1 font-mono text-xs transition-colors duration-150 ${
              view === name ? 'bg-surface font-medium text-fg' : 'text-muted hover:text-fg'
            }`}
          >
            {name}
          </button>
        ))}
      </div>
      {content}
    </div>
  );
}
