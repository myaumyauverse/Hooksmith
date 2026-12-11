// Why: shows a captured body safely. Everything is rendered as React text inside <pre>, so a body
// containing HTML or <script> is displayed, never executed.
import { prettyJson } from '../../lib/format.js';
import HeadersTable from './HeadersTable.jsx';

const BINARY_PREVIEW_CHARS = 2000;
const pre = 'overflow-x-auto rounded-md bg-slate-900 p-3 font-mono text-sm text-slate-100';

export default function BodyViewer({ request }) {
  const { rawBody = '', isBinary, parsedBody, contentType = '' } = request;

  if (!rawBody) return <p className="text-sm text-slate-500">Empty body</p>;

  if (isBinary) {
    const truncated = rawBody.length > BINARY_PREVIEW_CHARS;
    return (
      <div className="space-y-2">
        <p className="text-sm text-slate-600">
          Binary body ({contentType || 'unknown type'}), shown as base64
          {truncated ? ', truncated' : ''}.
        </p>
        <pre className={`${pre} break-all whitespace-pre-wrap`}>
          {rawBody.slice(0, BINARY_PREVIEW_CHARS)}
        </pre>
      </div>
    );
  }

  const pretty = prettyJson(rawBody);
  if (pretty !== null) return <pre className={pre}>{pretty}</pre>;

  const isForm = contentType.includes('application/x-www-form-urlencoded');
  return (
    <div className="space-y-3">
      {contentType.includes('json') && (
        <p className="text-sm text-amber-700">Body is not valid JSON; showing it as received.</p>
      )}
      {isForm && parsedBody && <HeadersTable data={parsedBody} />}
      <pre className={`${pre} whitespace-pre-wrap`}>{rawBody}</pre>
    </div>
  );
}
