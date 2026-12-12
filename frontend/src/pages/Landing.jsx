import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createBin } from '../api/endpoints.js';
import { useLocalBins } from '../hooks/useLocalBins.js';
import Button from '../components/common/Button.jsx';
import Spinner from '../components/common/Spinner.jsx';
import FeatureGrid from '../components/landing/FeatureGrid.jsx';

// The list is the only copy of each bin's manage token (the server keeps just a hash), so forgetting
// a bin permanently loses the right to change it, while the bin itself stays live until it expires.
const confirmForget = (slug) =>
  window.confirm(
    `Remove "${slug}" from this list?\n\n` +
      'The bin stays live until it expires, and its URL keeps working. ' +
      "You won't be able to change its response or clear its requests from this browser again.",
  );

export default function Landing() {
  const navigate = useNavigate();
  const { bins, addBin, removeBin } = useLocalBins();
  const [alias, setAlias] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  async function handleCreate(event) {
    event.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const trimmed = alias.trim();
      const { bin, manageToken } = await createBin(trimmed ? { alias: trimmed } : {});
      addBin({ slug: bin.slug, manageToken, name: bin.name });
      navigate(`/b/${bin.slug}`);
    } catch (err) {
      // A validation error carries the reason per field; show the first one, it is the useful part.
      setError(err.details?.[0]?.message ?? err.message);
      setCreating(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-16">
      <section aria-labelledby="hero-title" className="max-w-2xl">
        <p className="text-sm font-semibold tracking-wide text-indigo-600 uppercase dark:text-indigo-400">
          Hooksmith
        </p>
        <h1 id="hero-title" className="mt-2 text-4xl font-semibold tracking-tight">
          A webhook playground you control
        </h1>
        <p className="mt-3 text-lg text-slate-600 dark:text-slate-400">
          Get a URL, point a webhook at it, watch every request arrive live, then shape the reply:
          status, delay, chaos and templates.
        </p>

        <form onSubmit={handleCreate} className="mt-8 flex flex-wrap items-end gap-3">
          <label className="flex flex-col text-sm">
            <span className="mb-1 text-slate-600 dark:text-slate-400">Custom alias (optional)</span>
            <input
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="my-stripe-test"
              maxLength={32}
              className="w-64 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
            />
          </label>
          <Button type="submit" disabled={creating} className="px-4 py-2">
            {creating ? <Spinner label="Creating" /> : 'Create playground'}
          </Button>
        </form>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {error}
          </p>
        )}
        <p className="mt-3 text-xs text-slate-500">
          No account needed. This browser keeps the key that lets you change the bin.
        </p>
      </section>

      {bins.length > 0 && (
        <section className="mt-12 max-w-2xl">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
            Your recent bins
          </h2>
          <ul className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
            {bins.map((b) => (
              <li key={b.slug} className="flex items-center justify-between px-4 py-2">
                <Link
                  to={`/b/${b.slug}`}
                  className="font-mono text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  {b.slug}
                </Link>
                <span className="flex items-center gap-3">
                  {!b.manageToken && <span className="text-xs text-slate-400">view only</span>}
                  <button
                    type="button"
                    onClick={() => confirmForget(b.slug) && removeBin(b.slug)}
                    className="text-xs text-slate-400 hover:text-red-600"
                    aria-label={`Forget ${b.slug}`}
                    title="Remove from this list. This does not delete the bin."
                  >
                    Forget
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="features-title" className="mt-14">
        <h2 id="features-title" className="sr-only">
          What you can do
        </h2>
        <FeatureGrid />
      </section>
    </main>
  );
}
