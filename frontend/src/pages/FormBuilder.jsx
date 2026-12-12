// Why: /b/:slug/form. Build an HTML form that posts to this bin, preview it live, test-submit it,
// and copy the HTML. Frontend only: the server just sees ordinary urlencoded POSTs.
import { Link, useParams } from 'react-router-dom';
import { useBin } from '../hooks/useBin.js';
import { useLocalBins } from '../hooks/useLocalBins.js';
import { useFormBuilder } from '../hooks/useFormBuilder.js';
import { useClipboard } from '../hooks/useClipboard.js';
import { useToast } from '../hooks/useToast.js';
import { submitForm } from '../api/endpoints.js';
import { FIELD_TYPES, THEMES } from '../lib/formBuilder.js';
import AppShell from '../components/layout/AppShell.jsx';
import TopBar from '../components/layout/TopBar.jsx';
import Button from '../components/common/Button.jsx';
import FieldEditor from '../components/form/FieldEditor.jsx';
import FormPreview from '../components/form/FormPreview.jsx';
import { WorkspaceSkeleton } from '../components/common/Skeleton.jsx';
import MissingBin from '../components/common/MissingBin.jsx';

export default function FormBuilder() {
  const { slug } = useParams();
  const { bin, loading, notFound, error, retry } = useBin(slug);
  const { bins, removeBin } = useLocalBins();
  const manageToken = bins.find((b) => b.slug === slug)?.manageToken;
  const form = useFormBuilder(bin?.hookUrl ?? '');
  const { copied, copy } = useClipboard();
  const { showToast } = useToast();

  if (notFound) return <MissingBin slug={slug} bins={bins} onRemove={removeBin} />;
  if (loading && !bin) return <WorkspaceSkeleton />;
  if (!bin) {
    return (
      <div className="p-8 text-center">
        <p className="text-red-600">Could not load this bin: {error?.message}</p>
        <Button className="mt-3" onClick={retry}>
          Retry
        </Button>
      </div>
    );
  }

  async function handleCopy() {
    if (!(await copy(form.html)))
      showToast('Copy failed, select the HTML and copy it manually', 'error');
  }

  async function handleTestSubmit(entries) {
    try {
      const status = await submitForm(bin.hookUrl, entries);
      showToast(`Submitted, the bin answered ${status}. Check the inbox.`, 'success');
    } catch (err) {
      showToast(`Submit failed: ${err.message}`, 'error');
    }
  }

  return (
    <AppShell bins={bins} currentSlug={slug}>
      <TopBar hookUrl={bin.hookUrl} slug={slug} manageToken={manageToken}>
        <Link
          to={`/b/${encodeURIComponent(slug)}`}
          className="text-sm font-medium text-indigo-600 hover:underline"
        >
          ← Back to inbox
        </Link>
      </TopBar>
      <main className="grid min-h-0 flex-1 gap-6 overflow-auto p-4 lg:grid-cols-2">
        <section aria-labelledby="fields-heading" className="min-w-0">
          <h1 id="fields-heading" className="text-lg font-semibold">
            Form builder
          </h1>
          <p className="mb-3 text-sm text-slate-600">
            Build a form that posts to this bin as <code>application/x-www-form-urlencoded</code>,
            then paste the HTML into any page.
          </p>

          <div className="mb-3 flex flex-wrap items-end gap-3">
            <fieldset className="flex gap-1" aria-label="Theme">
              <legend className="sr-only">Theme</legend>
              {THEMES.map(([id, label, hint]) => (
                <label
                  key={id}
                  title={hint}
                  className={`cursor-pointer rounded-md border px-3 py-1 text-sm ${
                    form.theme === id
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="theme"
                    value={id}
                    checked={form.theme === id}
                    onChange={() => form.setTheme(id)}
                    className="sr-only"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <label className="text-xs font-medium text-slate-600">
              Button text
              <input
                value={form.submitLabel}
                maxLength={40}
                onChange={(e) => form.setSubmitLabel(e.target.value)}
                className="mt-1 block w-32 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
              />
            </label>
          </div>

          {form.errors.form && (
            <p role="alert" className="mb-2 text-sm text-red-600">
              {form.errors.form}
            </p>
          )}
          <ol aria-label="Fields" className="space-y-2">
            {form.fields.map((f, i) => (
              <FieldEditor
                key={f.id}
                field={f}
                index={i}
                count={form.fields.length}
                error={form.errors[f.id]}
                onChange={(patch) => form.update(f.id, patch)}
                onMove={(d) => form.move(f.id, d)}
                onRemove={() => form.remove(f.id)}
              />
            ))}
          </ol>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-sm text-slate-600">Add:</span>
            {FIELD_TYPES.map(([type, label]) => (
              <Button
                key={type}
                variant="secondary"
                disabled={form.full}
                onClick={() => form.add(type)}
              >
                + {label}
              </Button>
            ))}
          </div>
        </section>

        <section aria-labelledby="preview-heading" className="min-w-0 space-y-4">
          <div>
            <h2 id="preview-heading" className="mb-2 font-semibold">
              Live preview
            </h2>
            <p className="mb-2 text-xs text-slate-500">
              Submitting the preview sends a real request to this bin.
            </p>
            <FormPreview
              fields={form.fields}
              theme={form.theme}
              submitLabel={form.submitLabel}
              disabled={!form.valid}
              onSubmit={handleTestSubmit}
            />
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold">HTML</h2>
              <Button onClick={handleCopy} disabled={!form.valid}>
                {copied ? 'Copied' : 'Copy HTML'}
              </Button>
            </div>
            <pre
              data-testid="form-html"
              className="max-h-96 overflow-auto rounded-lg bg-code p-3 font-mono text-xs text-code-fg"
            >
              {form.html}
            </pre>
          </div>
        </section>
      </main>
    </AppShell>
  );
}
