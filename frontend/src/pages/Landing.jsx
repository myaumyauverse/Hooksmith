import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createBin } from '../api/endpoints.js';
import { useLocalBins } from '../hooks/useLocalBins.js';
import { useBinStatus } from '../hooks/useBinStatus.js';
import Button from '../components/common/Button.jsx';
import Spinner from '../components/common/Spinner.jsx';
import FeatureGrid from '../components/landing/FeatureGrid.jsx';
import HowItWorks from '../components/landing/HowItWorks.jsx';
import ThemeToggle from '../components/common/ThemeToggle.jsx';

// The list is the only copy of each bin's manage token (the server keeps just a hash), so forgetting
// a bin permanently loses the right to change it, while the bin itself stays live until it expires.
const confirmForget = (slug) =>
  window.confirm(
    `Remove "${slug}" from this list?\n\n` +
      'The bin stays live until it expires, and its URL keeps working. ' +
      "You won't be able to change its response or clear its requests from this browser again.",
  );

export default function Landing({ scrollTo } = {}) {
  const navigate = useNavigate();
  const aliasInputRef = useRef(null);
  const heroRef = useRef(null);
  const { bins, addBin, removeBin } = useLocalBins();
  const status = useBinStatus(bins.map((b) => b.slug));
  const missing = bins.filter((b) => status[b.slug] === 'missing');
  const [alias, setAlias] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (scrollTo !== 'how-it-works') return;
    const el = document.getElementById('how-it-works');
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }, [scrollTo]);

  function handleTryStep(suggestedAlias) {
    if (suggestedAlias) setAlias(suggestedAlias);
    if (heroRef.current && typeof heroRef.current.scrollIntoView === 'function') {
      heroRef.current.scrollIntoView({ behavior: 'smooth' });
    }
    aliasInputRef.current?.focus();
  }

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
    <main className="mx-auto max-w-5xl px-6 pt-6 pb-16">
      <header className="mb-10 flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-6">
          <Link to="/" className="text-sm font-semibold tracking-tight text-slate-900">
            Hooksmith
          </Link>
          <nav
            aria-label="Landing navigation"
            className="hidden items-center gap-4 text-sm sm:flex"
          >
            <a href="#features" className="text-slate-600 hover:text-slate-900">
              Features
            </a>
            <a href="#how-it-works" className="text-slate-600 hover:text-slate-900">
              How it works
            </a>
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <a
            href="#how-it-works"
            className="text-xs font-medium text-indigo-600 hover:underline sm:hidden"
          >
            How it works
          </a>
        </div>
      </header>

      <section ref={heroRef} aria-labelledby="hero-title" className="max-w-2xl">
        <p className="text-sm font-semibold tracking-wide text-indigo-600 uppercase">Hooksmith</p>
        <h1 id="hero-title" className="mt-2 text-4xl font-semibold tracking-tight">
          A webhook playground you control
        </h1>
        <p className="mt-3 text-lg text-slate-600">
          Get a URL, point a webhook at it, watch every request arrive live, then shape the reply:
          status, delay, chaos and templates.
        </p>

        <form onSubmit={handleCreate} className="mt-8 flex flex-wrap items-end gap-3">
          <label className="flex flex-col text-sm">
            <span className="mb-1 text-slate-600">Custom alias (optional)</span>
            <input
              ref={aliasInputRef}
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="my-stripe-test"
              maxLength={32}
              className="w-64 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm focus:border-indigo-500 focus:outline-none"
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
          <ul className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
            {bins.map((b) => {
              const gone = status[b.slug] === 'missing';
              return (
                <li key={b.slug} className="flex items-center justify-between gap-3 px-4 py-2">
                  {gone ? (
                    <span className="min-w-0">
                      <span className="font-mono text-slate-400 line-through">{b.slug}</span>
                      <span className="ml-2 text-xs text-slate-500">
                        expired, or not on this server
                      </span>
                    </span>
                  ) : (
                    <Link to={`/b/${b.slug}`} className="font-mono text-indigo-600 hover:underline">
                      {b.slug}
                    </Link>
                  )}
                  <span className="flex shrink-0 items-center gap-3">
                    {status[b.slug] === 'checking' && (
                      <span className="text-xs text-slate-400">checking…</span>
                    )}
                    {!gone && !b.manageToken && (
                      <span className="text-xs text-slate-400">view only</span>
                    )}
                    <button
                      type="button"
                      // A missing bin has nothing left to manage, so no warning is needed.
                      onClick={() => (gone || confirmForget(b.slug)) && removeBin(b.slug)}
                      className="text-xs text-slate-400 hover:text-red-600"
                      aria-label={`Forget ${b.slug}`}
                      title="Remove from this list. This does not delete the bin."
                    >
                      Forget
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          {missing.length > 0 && (
            <button
              type="button"
              onClick={() => missing.forEach((b) => removeBin(b.slug))}
              className="mt-2 text-sm text-indigo-600 hover:underline"
            >
              Remove {missing.length} missing bin{missing.length === 1 ? '' : 's'} from this list
            </button>
          )}
        </section>
      )}

      <section id="features" aria-labelledby="features-title" className="mt-14">
        <h2 id="features-title" className="sr-only">
          What you can do
        </h2>
        <FeatureGrid />
      </section>

      <HowItWorks onTryStep={handleTryStep} />
    </main>
  );
}
