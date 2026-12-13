// Why: inspector Replay tab to re-send a captured request to an external URL via SSRF-guarded fetch.
import { useState } from 'react';
import { loadTarget, useReplay } from '../../hooks/useReplay.js';
import Button from '../common/Button.jsx';
import Panel from '../common/Panel.jsx';
import SectionLabel from '../common/SectionLabel.jsx';
import ReplayHistory, { OutcomeBadge } from './ReplayHistory.jsx';

const HINTS = {
  ECONNREFUSED: 'Nothing is listening at that address. Is your app running?',
  TIMEOUT: 'The target did not answer within 10 seconds.',
  ENOTFOUND: 'That host name could not be found.',
  BLOCKED_PORT: 'Browsers and Node refuse to send HTTP to this port. Pick another one.',
  TOO_MANY_REDIRECTS: 'The target redirected too many times.',
};

const SNIPPET_MAX = 2048;
const inputClass =
  'w-full rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1.5 font-mono text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none';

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
    <Panel as="section" aria-label="Replay result" className="space-y-2 p-3.5 text-sm">
      <div className="flex items-center gap-2">
        <OutcomeBadge status={status} error={error?.code} />
        <span className="font-mono text-xs text-muted">{latencyMs} ms</span>
      </div>
      {error ? (
        <p className="text-err">{HINTS[error.code] ?? error.message}</p>
      ) : (
        <>
          <details>
            <summary className="cursor-pointer font-mono text-xs text-muted hover:text-fg">
              Response headers ({Object.keys(headers ?? {}).length})
            </summary>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-xs">
              {Object.entries(headers ?? {}).map(([name, value]) => (
                <div key={name} className="contents">
                  <dt className="text-muted">{name}</dt>
                  <dd className="break-all text-fg">{value}</dd>
                </div>
              ))}
            </dl>
          </details>
          <pre className="max-h-64 overflow-auto rounded-[var(--radius-control)] border border-border bg-code p-2.5 font-mono text-xs whitespace-pre-wrap text-code-fg">
            {bodySnippet || '(empty response)'}
          </pre>
          {bodySnippet?.length >= SNIPPET_MAX && (
            <p className="text-xs text-muted">Showing the first 2 KB.</p>
          )}
        </>
      )}
    </Panel>
  );
}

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
      <Panel as="form" onSubmit={onSubmit} className="space-y-3 p-4" noValidate>
        <div>
          <label htmlFor="replay-target" className="block text-xs font-medium text-muted">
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
            <p className="mt-1 text-xs text-muted">
              Only the browser that created this bin can replay its requests.
            </p>
          )}
          {formError && (
            <p role="alert" className="mt-1 text-xs text-err">
              {formError}
            </p>
          )}
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-muted">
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
                size="sm"
                aria-label={`Remove header ${i + 1}`}
                onClick={() => setHeaderRows((rows) => rows.filter((_, j) => j !== i))}
              >
                ×
              </Button>
            </div>
          ))}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setHeaderRows((rows) => [...rows, { name: '', value: '' }])}
          >
            Add header
          </Button>
        </fieldset>

        <div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted">
            <input
              type="checkbox"
              checked={changeBody}
              onChange={(e) => setChangeBody(e.target.checked)}
              className="accent-accent"
            />
            <span>Send a different body</span>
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
      </Panel>

      {apiError && (
        <p role="alert" className="text-sm text-err">
          {apiError.message}
        </p>
      )}
      {result && <ResultCard result={result} />}

      <section className="space-y-2">
        <SectionLabel as="h3">History</SectionLabel>
        <ReplayHistory history={request.replayHistory ?? []} />
      </section>
    </div>
  );
}
