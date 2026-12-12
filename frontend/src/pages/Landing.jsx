import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createBin } from '../api/endpoints.js';
import { useLocalBins } from '../hooks/useLocalBins.js';
import Button from '../components/common/Button.jsx';
import Spinner from '../components/common/Spinner.jsx';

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
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Hooksmith</h1>
      <p className="mt-2 text-slate-600">
        Get a URL, point a webhook at it, and watch every request arrive live.
      </p>

      <form onSubmit={handleCreate} className="mt-8 flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm">
          <span className="mb-1 text-slate-600">Custom alias (optional)</span>
          <input
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            placeholder="my-stripe-test"
            maxLength={32}
            className="w-64 rounded-md border border-slate-300 px-3 py-1.5 font-mono text-sm focus:border-indigo-500 focus:outline-none"
          />
        </label>
        <Button type="submit" disabled={creating}>
          {creating ? <Spinner label="Creating" /> : 'Create bin'}
        </Button>
      </form>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}

      {bins.length > 0 && (
        <section className="mt-12">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
            Your recent bins
          </h2>
          <ul className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
            {bins.map((b) => (
              <li key={b.slug} className="flex items-center justify-between px-4 py-2">
                <Link to={`/b/${b.slug}`} className="font-mono text-indigo-600 hover:underline">
                  {b.slug}
                </Link>
                <button
                  type="button"
                  onClick={() => confirmForget(b.slug) && removeBin(b.slug)}
                  className="text-xs text-slate-400 hover:text-red-600"
                  aria-label={`Forget ${b.slug}`}
                  title="Remove from this list. This does not delete the bin."
                >
                  Forget
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
