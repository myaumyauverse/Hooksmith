import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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

export default function Landing({ initialTab = 'home' } = {}) {
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const aliasInputRef = useRef(null);
  const heroRef = useRef(null);
  const pendingFocusRef = useRef(false);
  const { bins, addBin, removeBin } = useLocalBins();
  const status = useBinStatus(bins.map((b) => b.slug));
  const missing = bins.filter((b) => status[b.slug] === 'missing');
  const [alias, setAlias] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  const routeTab =
    pathname === '/how-it-works' || hash === '#how-it-works' ? 'how-it-works' : initialTab;
  const [activeTab, setActiveTab] = useState(routeTab);

  useEffect(() => {
    setActiveTab(routeTab);
  }, [routeTab]);

  useEffect(() => {
    if (activeTab !== 'home' || !pendingFocusRef.current) return;
    pendingFocusRef.current = false;
    if (heroRef.current && typeof heroRef.current.scrollIntoView === 'function') {
      heroRef.current.scrollIntoView({ behavior: 'smooth' });
    }
    aliasInputRef.current?.focus();
  }, [activeTab]);

  function switchTab(nextTab) {
    setActiveTab(nextTab);
    if (nextTab === 'home' && pathname === '/how-it-works') {
      navigate('/');
    }
  }

  function handleTryStep(suggestedAlias) {
    if (suggestedAlias) setAlias(suggestedAlias);
    pendingFocusRef.current = true;
    switchTab('home');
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
      <header className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <Link
            to="/"
            onClick={() => switchTab('home')}
            className="text-sm font-semibold tracking-tight text-slate-900"
          >
            Hooksmith
          </Link>
          <div
            role="tablist"
            aria-label="Landing tabs"
            className="flex items-center gap-1 rounded-lg bg-slate-100 p-1"
          >
            <button
              id="landing-tab-home"
              type="button"
              role="tab"
              aria-selected={activeTab === 'home'}
              aria-controls="landing-panel-home"
              onClick={() => switchTab('home')}
              className={`rounded-md px-3 py-1 text-sm font-medium transition ${
                activeTab === 'home'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Home
            </button>
            <button
              id="landing-tab-how-it-works"
              type="button"
              role="tab"
              aria-selected={activeTab === 'how-it-works'}
              aria-controls="landing-panel-how-it-works"
              onClick={() => switchTab('how-it-works')}
              className={`rounded-md px-3 py-1 text-sm font-medium transition ${
                activeTab === 'how-it-works'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              How it works
            </button>
          </div>
        </div>
        <ThemeToggle />
      </header>

      {activeTab === 'home' ? (
        <div id="landing-panel-home" role="tabpanel" aria-labelledby="landing-tab-home">
          <section ref={heroRef} aria-labelledby="hero-title" className="max-w-2xl">
            <p className="text-sm font-semibold tracking-wide text-indigo-600 uppercase">
              Hooksmith
            </p>
            <h1 id="hero-title" className="mt-2 text-4xl font-semibold tracking-tight">
              A webhook playground you control
            </h1>
            <p className="mt-3 text-lg text-slate-600">
              Get a URL, point a webhook at it, watch every request arrive live, then shape the
              reply: status, delay, chaos and templates.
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
                        <Link
                          to={`/b/${b.slug}`}
                          className="font-mono text-indigo-600 hover:underline"
                        >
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
                  Remove {missing.length} missing bin{missing.length === 1 ? '' : 's'} from this
                  list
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
        </div>
      ) : (
        <div
          id="landing-panel-how-it-works"
          role="tabpanel"
          aria-labelledby="landing-tab-how-it-works"
        >
          <HowItWorks onTryStep={handleTryStep} />
        </div>
      )}
    </main>
  );
}
