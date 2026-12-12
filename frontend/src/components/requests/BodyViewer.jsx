// Why: shows a captured body safely in three views. Pretty is a JSON tree (or formatted text), Raw is
// the body exactly as received, cURL is the command to send it again. Everything is rendered as React
// text, so a body containing HTML or <script> is displayed, never executed.
import { useMemo, useState } from 'react';
import { jsonBodyOf } from '../../lib/jsonTree.js';
import HeadersTable from './HeadersTable.jsx';
import JsonTree from './JsonTree.jsx';
import CurlView from './CurlView.jsx';

const BINARY_PREVIEW_CHARS = 2000;
const pre =
  'overflow-x-auto rounded-md bg-slate-900 p-3 font-mono text-sm whitespace-pre-wrap text-slate-100';

function BinaryBody({ rawBody, contentType }) {
  const truncated = rawBody.length > BINARY_PREVIEW_CHARS;
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        Binary body ({contentType || 'unknown type'}), shown as base64
        {truncated ? ', truncated' : ''}.
      </p>
      <pre className={`${pre} break-all`}>{rawBody.slice(0, BINARY_PREVIEW_CHARS)}</pre>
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
        <p className="text-sm text-amber-700 dark:text-amber-400">
          Body is not valid JSON; showing it as received.
        </p>
      )}
      {isForm && parsedBody && <HeadersTable data={parsedBody} />}
      <pre className={pre}>{rawBody}</pre>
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
  else if (!rawBody) content = <p className="text-sm text-slate-500">Empty body</p>;
  else if (isBinary) content = <BinaryBody rawBody={rawBody} contentType={contentType} />;
  else if (view === 'Raw') content = <pre className={pre}>{rawBody}</pre>;
  else content = <PrettyBody request={request} json={json} />;

  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-label="Body view"
        className="inline-flex rounded-md border border-slate-300 dark:border-slate-700"
      >
        {views.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={view === name}
            onClick={() => setView(name)}
            className={`px-3 py-1 text-xs first:rounded-l-md last:rounded-r-md ${
              view === name
                ? 'bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-900'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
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
