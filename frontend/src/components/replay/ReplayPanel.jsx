import { useState } from 'react';
import { useReplay, loadTarget } from '../../hooks/useReplay.js';
import Button from '../common/Button.jsx';
import ReplayHistory, { OutcomeBadge } from './ReplayHistory.jsx';

// Plain-language hints for the codes safeFetch returns; anything else shows the server's message.
const HINTS = {
  ECONNREFUSED: 'Nothing is listening at that address. Is your app running?',
  TIMEOUT: 'The target did not answer within 10 seconds.',
  ENOTFOUND: 'That host name could not be found.',
  BLOCKED_PORT: 'Browsers and Node refuse to send HTTP to this port. Pick another one.',
  TOO_MANY_REDIRECTS: 'The target redirected too many times.',
};

const SNIPPET_MAX = 2048;
const inputClass =
  'w-full rounded-md border border-slate-300 px-2 py-1.5 font-mono text-sm focus:border-indigo-500 focus:outline-none';

const isHttpUrl = (value) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

function ResultCard({ result }) {
  const { status, latencyMs, headers, bodySnippet, error } = result;
  return (
    <section aria-label="Replay result" className="rounded-md border border-slate-200 p-3 text-sm">
      <div className="flex items-center gap-2">
        <OutcomeBadge status={status} error={error?.code} />
        <span className="text-slate-500">{latencyMs} ms</span>
      </div>
      {error ? (
        <p className="mt-2 text-red-700">{HINTS[error.code] ?? error.message}</p>
      ) : (
        <>
          <details className="mt-2">
            <summary className="cursor-pointer text-xs text-slate-500">
              Response headers ({Object.keys(headers ?? {}).length})
            </summary>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 font-mono text-xs">
              {Object.entries(headers ?? {}).map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-slate-500">{name}</dt>
                  <dd className="break-all">{value}</dd>
                </div>
              ))}
            </dl>
          </details>
          <pre className="mt-2 max-h-64 overflow-auto rounded bg-slate-50 p-2 text-xs whitespace-pre-wrap">
            {bodySnippet || '(empty response)'}
          </pre>
          {bodySnippet?.length >= SNIPPET_MAX && (
            <p className="mt-1 text-xs text-slate-400">Showing the first 2 KB.</p>
          )}
        </>
      )}
    </section>
  );
}

/** Re-send a captured request to a URL of your choice, optionally with other headers or body. */
export default function ReplayPanel({ request, slug, manageToken, onReplayed }) {
  const { running, result, apiError, replay } = useReplay({
    slug,
    requestId: request.id,
    manageToken,
    onReplayed,
  });
  const [targetUrl, setTargetUrl] = useState(() => loadTarget(slug));
  const [headerRows, setHeaderRows] = useState([]);
  const [changeBody, setChangeBody] = useState(false);
  const [body, setBody] = useState(request.isBinary ? '' : (request.rawBody ?? ''));
  const [formError, setFormError] = useState(null);

  const setRow = (index, field, value) =>
    setHeaderRows((rows) => rows.map((r, i) => (i === index ? { ...r, [field]: value } : r)));

  const onSubmit = (event) => {
    event.preventDefault();
    const url = targetUrl.trim();
    if (!isHttpUrl(url)) {
      setFormError('Enter an http:// or https:// URL.');
      return;
    }
    setFormError(null);
    const overrideHeaders = {};
    for (const { name, value } of headerRows) {
      if (name.trim()) overrideHeaders[name.trim()] = value;
    }
    replay({ targetUrl: url, overrideHeaders, overrideBody: changeBody ? body : undefined });
  };

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <div>
          <label htmlFor="replay-target" className="block text-xs font-medium text-slate-600">
            Send to
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="replay-target"
              type="url"
              className={inputClass}
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="http://localhost:3000/webhook"
            />
            <Button
              type="submit"
              disabled={!manageToken || running}
              title={
                manageToken
                  ? undefined
                  : 'Only the browser that created this bin can replay requests'
              }
            >
              {running ? 'Sending…' : 'Replay'}
            </Button>
          </div>
          {!manageToken && (
            <p className="mt-1 text-xs text-slate-500">
              Only the browser that created this bin can replay its requests.
            </p>
          )}
          {formError && (
            <p role="alert" className="mt-1 text-xs text-red-600">
              {formError}
            </p>
          )}
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-slate-600">
            Extra or replaced headers (hop-by-hop headers such as Host are never sent)
          </legend>
          {headerRows.map((row, i) => (
            <div key={i} className="flex gap-2">
              <input
                aria-label={`Header ${i + 1} name`}
                className={inputClass}
                value={row.name}
                onChange={(e) => setRow(i, 'name', e.target.value)}
                placeholder="X-Header"
              />
              <input
                aria-label={`Header ${i + 1} value`}
                className={inputClass}
                value={row.value}
                onChange={(e) => setRow(i, 'value', e.target.value)}
                placeholder="value"
              />
              <Button
                variant="secondary"
                aria-label={`Remove header ${i + 1}`}
                onClick={() => setHeaderRows((rows) => rows.filter((_, j) => j !== i))}
              >
                ×
              </Button>
            </div>
          ))}
          <Button
            variant="secondary"
            onClick={() => setHeaderRows((rows) => [...rows, { name: '', value: '' }])}
          >
            Add header
          </Button>
        </fieldset>

        <div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={changeBody}
              onChange={(e) => setChangeBody(e.target.checked)}
            />
            Send a different body
          </label>
          {changeBody && (
            <textarea
              aria-label="Body to send"
              className={`${inputClass} mt-2 h-40`}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          )}
        </div>
      </form>

      {apiError && (
        <p role="alert" className="text-sm text-red-600">
          {apiError.message}
        </p>
      )}
      {result && <ResultCard result={result} />}

      <section>
        <h3 className="mb-1 text-xs font-medium text-slate-600">History</h3>
        <ReplayHistory history={request.replayHistory ?? []} />
      </section>
    </div>
  );
}
