// Why: Hooksmith marketing & quickstart landing page with underline top tabs (Home, How it works, Docs).
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { apiUrl } from '../api/baseUrl.js';
import { createBin } from '../api/endpoints.js';
import { StatusPill } from '../components/common/Badge.jsx';
import Button from '../components/common/Button.jsx';
import CodeBlock from '../components/common/CodeBlock.jsx';
import { Input } from '../components/common/Field.jsx';
import GridBackdrop from '../components/common/GridBackdrop.jsx';
import {
  BrandMark,
  ChevronRightIcon,
  ExternalLinkIcon,
  SenderGlyph,
} from '../components/common/icons.jsx';
import Panel from '../components/common/Panel.jsx';
import SectionLabel from '../components/common/SectionLabel.jsx';
import Spinner from '../components/common/Spinner.jsx';
import Table, {
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../components/common/Table.jsx';
import Tabs, { TabPanel } from '../components/common/Tabs.jsx';
import ThemeToggle from '../components/common/ThemeToggle.jsx';
import DocsTab from '../components/landing/DocsTab.jsx';
import FeatureGrid from '../components/landing/FeatureGrid.jsx';
import HowItWorks from '../components/landing/HowItWorks.jsx';
import LandingHeroMock from '../components/landing/LandingHeroMock.jsx';
import { useBinStatus } from '../hooks/useBinStatus.js';
import { useLocalBins } from '../hooks/useLocalBins.js';

const REPO_URL = 'https://github.com/myaumyauverse/Hooksmith';

const SENDERS = ['Stripe', 'GitHub', 'Razorpay', 'Shopify', 'Slack', 'Discord', 'curl'];

const SPECS = [
  ['1 MB', 'Raw payload limit (413 above)'],
  ['10–5,000', 'Requests per bin · 1h–30d / never TTL'],
  ['0–30s', 'Hold & Respond live socket timer'],
  ['SSRF + DNS', 'Pinned safeFetch on replay, rules & probes'],
  ['Zero signup', 'SHA-256 manage token in browser'],
];

const QUICKSTART_TABS = [
  { id: 'docker', label: 'Docker Compose' },
  { id: 'cli', label: 'Localhost CLI' },
  { id: 'curl', label: 'cURL' },
];

const QUICKSTART_SNIPPETS = {
  docker: {
    title: 'docker-compose.yml stack (Mongo 7 + backend + nginx)',
    code: `git clone ${REPO_URL}.git && cd Hooksmith
docker compose up -d
# Web UI: http://localhost:3000 · API & Swagger: http://localhost:5000/api/docs`,
  },
  cli: {
    title: 'Zero-dependency SSE bridge to localhost',
    code: `node cli/bin.js listen my-stripe-test \\
  --server http://localhost:5000 \\
  --forward http://localhost:3000`,
  },
  curl: {
    title: 'Create a bin and fire your first webhook',
    code: `curl -sS -X POST http://localhost:5000/api/bins -H 'Content-Type: application/json' -d '{"alias":"demo"}'
curl -X POST http://localhost:5000/hook/demo -H 'Content-Type: application/json' -d '{"ok":true}'`,
  },
};

const LANDING_TABS = [
  { id: 'home', label: 'Home' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'docs', label: 'Docs' },
];

const confirmForget = (slug) =>
  window.confirm(
    `Remove "${slug}" from this list?\n\n` +
      'The bin stays live until it expires, and its URL keeps working. ' +
      "You won't be able to change its response or clear its requests from this browser again.",
  );

function resolveInitialTab(pathname, hash, initialTab) {
  if (pathname === '/how-it-works' || hash === '#how-it-works') return 'how-it-works';
  if (pathname === '/docs' || hash === '#docs') return 'docs';
  return initialTab;
}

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
  const [snippetTab, setSnippetTab] = useState('docker');

  const routeTab = resolveInitialTab(pathname, hash, initialTab);
  const [activeTab, setActiveTab] = useState(routeTab);

  useEffect(() => {
    setActiveTab(routeTab);
  }, [routeTab]);

  useEffect(() => {
    if (activeTab !== 'home' || !pendingFocusRef.current) return;
    pendingFocusRef.current = false;
    heroRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    aliasInputRef.current?.focus();
  }, [activeTab]);

  function switchTab(nextTab) {
    setActiveTab(nextTab);
    if (nextTab === 'home' && (pathname === '/how-it-works' || pathname === '/docs')) {
      navigate('/');
    }
  }

  function focusCreator(event) {
    event?.preventDefault();
    pendingFocusRef.current = true;
    switchTab('home');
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
      // Field validation messages sit in err.details[0]; fall back to top-level message otherwise.
      setError(err.details?.[0]?.message ?? err.message);
      setCreating(false);
    }
  }

  const activeSnippet = QUICKSTART_SNIPPETS[snippetTab] ?? QUICKSTART_SNIPPETS.docker;

  return (
    <div className="min-h-screen bg-bg text-fg">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--radius-control)] focus:bg-accent focus:px-3 focus:py-1.5 focus:text-sm focus:font-medium focus:text-on-accent"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-border bg-bg/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <Link
              to="/"
              onClick={() => switchTab('home')}
              className="flex items-center gap-2 text-sm font-semibold tracking-tight text-fg"
            >
              <BrandMark size={18} />
              <span>Hooksmith</span>
            </Link>
            <Tabs
              tabs={LANDING_TABS}
              value={activeTab}
              onChange={switchTab}
              ariaLabel="Landing tabs"
              idPrefix="landing"
              variant="underline"
              bordered={false}
            />
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 text-sm text-muted transition-colors hover:text-fg md:inline-flex"
            >
              <span>GitHub</span>
              <ExternalLinkIcon size={14} />
            </a>
            <ThemeToggle />
            <a
              href="#create-playground"
              onClick={focusCreator}
              className="hidden items-center justify-center rounded-[var(--radius-control)] bg-accent px-3 py-1.5 text-sm font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover sm:inline-flex"
            >
              Create playground
            </a>
          </div>
        </div>
      </header>

      <main id="main-content">
        <TabPanel idPrefix="landing" id="home" active={activeTab === 'home'}>
          <GridBackdrop className="border-b border-border">
            <section
              ref={heroRef}
              id="create-playground"
              aria-labelledby="hero-title"
              className="mx-auto grid max-w-[1440px] gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:py-16"
            >
              <div className="min-w-0">
                <SectionLabel>Webhook inspector · simulator · replay</SectionLabel>
                <h1
                  id="hero-title"
                  className="mt-3 text-[40px] leading-[1.06] font-semibold tracking-[-0.03em] text-fg sm:text-[56px] xl:text-[68px]"
                >
                  Catch, inspect and answer webhooks in real time
                </h1>
                <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
                  A self-hosted webhook inspector, simulator and replay studio. Get a URL with zero
                  sign-up, watch requests land over SSE, and shape every reply.
                </p>

                <form onSubmit={handleCreate} className="mt-7 flex flex-wrap items-end gap-3">
                  <Input
                    ref={aliasInputRef}
                    label="Custom alias (optional)"
                    mono
                    value={alias}
                    onChange={(e) => setAlias(e.target.value)}
                    placeholder="my-stripe-test"
                    maxLength={32}
                    wrapperClassName="w-full sm:w-64"
                  />
                  <Button type="submit" size="lg" disabled={creating} className="w-full sm:w-auto">
                    {creating ? <Spinner label="Creating" /> : 'Create playground'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={() => switchTab('how-it-works')}
                    className="w-full sm:w-auto"
                  >
                    <span>See how it works</span>
                    <ChevronRightIcon />
                  </Button>
                </form>

                {error && (
                  <p role="alert" className="mt-3 text-sm text-err">
                    {error}
                  </p>
                )}
                <p className="mt-3 font-mono text-xs text-muted">
                  No account needed. This browser keeps the key that lets you manage the bin.
                </p>
              </div>

              <div className="min-w-0">
                <LandingHeroMock />
              </div>
            </section>
          </GridBackdrop>

          <section
            aria-label="Supported webhook senders"
            className="border-b border-border bg-surface/60"
          >
            <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
              <SectionLabel>Point any sender at it</SectionLabel>
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                {SENDERS.map((name) => (
                  <li
                    key={name}
                    className="flex items-center gap-2 rounded-[var(--radius-control)] border border-border bg-surface px-3 py-2 font-mono text-xs text-muted"
                  >
                    <SenderGlyph name={name} className="text-fg" />
                    <span>{name}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section
            aria-labelledby="quickstart-steps-title"
            className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6"
          >
            <div className="max-w-2xl">
              <SectionLabel>Workflow</SectionLabel>
              <h2
                id="quickstart-steps-title"
                className="mt-1.5 text-[28px] leading-tight font-semibold tracking-tight text-fg sm:text-[36px]"
              >
                From zero to live response simulation in three steps
              </h2>
            </div>

            <div className="mt-8 grid gap-4 lg:grid-cols-3">
              <Panel className="flex flex-col justify-between gap-4 p-5">
                <div>
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-control)] border border-border-strong bg-surface-2 font-mono text-xs font-semibold text-accent">
                    01
                  </span>
                  <h3 className="mt-3 text-lg font-semibold text-fg">Create a bin</h3>
                  <p className="mt-1 text-sm text-muted">
                    Choose a custom alias or random slug. Receive an instant endpoint and manage key
                    locally.
                  </p>
                </div>
                <div className="space-y-2 rounded-[var(--radius-control)] border border-border bg-surface-2 p-3 font-mono text-xs">
                  <p className="text-muted">POST /api/bins → 201 Created</p>
                  <p className="truncate text-fg">
                    /hook/<span className="text-accent">my-stripe-test</span>
                  </p>
                </div>
              </Panel>

              <Panel className="flex flex-col justify-between gap-4 p-5">
                <div>
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-control)] border border-border-strong bg-surface-2 font-mono text-xs font-semibold text-accent">
                    02
                  </span>
                  <h3 className="mt-3 text-lg font-semibold text-fg">Point a webhook at it</h3>
                  <p className="mt-1 text-sm text-muted">
                    Send any method or payload up to 1 MB. Every byte streams live into the inbox.
                  </p>
                </div>
                <CodeBlock
                  copyable={false}
                  code={`curl -X POST /hook/my-stripe-test \\
  -d '{"event":"order.paid"}'`}
                />
              </Panel>

              <Panel className="flex flex-col justify-between gap-4 p-5">
                <div>
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-control)] border border-border-strong bg-surface-2 font-mono text-xs font-semibold text-accent">
                    03
                  </span>
                  <h3 className="mt-3 text-lg font-semibold text-fg">Shape the reply</h3>
                  <p className="mt-1 text-sm text-muted">
                    Configure delays, chaos errors, templates, or pause open sockets with Hold &amp;
                    Respond.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 rounded-[var(--radius-control)] border border-border bg-surface-2 p-3">
                  <StatusPill tone="ok">200 OK</StatusPill>
                  <StatusPill tone="info">delay 1200ms</StatusPill>
                  <StatusPill tone="warn">hold 15s</StatusPill>
                  <StatusPill tone="err">failFirstN 2</StatusPill>
                </div>
              </Panel>
            </div>
          </section>

          <section
            id="features"
            aria-labelledby="features-title"
            className="mx-auto max-w-[1440px] border-t border-border px-4 py-14 sm:px-6"
          >
            <div className="mb-8 max-w-2xl">
              <SectionLabel>Capabilities</SectionLabel>
              <h2
                id="features-title"
                className="mt-1.5 text-[28px] leading-tight font-semibold tracking-tight text-fg sm:text-[36px]"
              >
                Built for backend webhook debugging
              </h2>
            </div>
            <FeatureGrid />
          </section>

          <section
            aria-label="Verified technical limits"
            className="border-y border-border bg-surface/60"
          >
            <div className="mx-auto grid max-w-[1440px] gap-4 px-4 py-8 sm:grid-cols-2 sm:px-6 lg:grid-cols-5">
              {SPECS.map(([metric, note]) => (
                <div key={metric} className="border-l-2 border-border-strong pl-3">
                  <p className="font-mono text-lg font-semibold text-fg">{metric}</p>
                  <p className="mt-0.5 text-xs text-muted">{note}</p>
                </div>
              ))}
            </div>
          </section>

          {bins.length > 0 && (
            <section
              aria-labelledby="recent-bins-title"
              className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <SectionLabel as="h2" id="recent-bins-title">
                    Your recent bins
                  </SectionLabel>
                </div>
                {missing.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => missing.forEach((b) => removeBin(b.slug))}
                  >
                    Remove {missing.length} missing bin{missing.length === 1 ? '' : 's'} from this
                    list
                  </Button>
                )}
              </div>

              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Slug</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell className="text-right">Actions</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {bins.map((b) => {
                    const gone = status[b.slug] === 'missing';
                    const checking = status[b.slug] === 'checking';
                    return (
                      <TableRow key={b.slug} interactive>
                        <TableCell mono>
                          {gone ? (
                            <span>
                              <span className="text-muted line-through">{b.slug}</span>
                              <span className="ml-2 font-sans text-xs text-muted">
                                expired, or not on this server
                              </span>
                            </span>
                          ) : (
                            <Link
                              to={`/b/${b.slug}`}
                              className="text-accent underline-offset-2 hover:underline"
                            >
                              {b.slug}
                            </Link>
                          )}
                        </TableCell>
                        <TableCell>
                          {gone ? (
                            <StatusPill tone="err">expired</StatusPill>
                          ) : checking ? (
                            <StatusPill tone="neutral">checking…</StatusPill>
                          ) : !b.manageToken ? (
                            <StatusPill tone="warn">view only</StatusPill>
                          ) : (
                            <StatusPill tone="ok" dot>
                              live
                            </StatusPill>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <span className="inline-flex items-center justify-end gap-3">
                            {!gone && (
                              <Link
                                to={`/b/${b.slug}`}
                                className="text-xs font-medium text-fg hover:text-accent"
                              >
                                Open
                              </Link>
                            )}
                            <button
                              type="button"
                              // A missing bin has nothing left to manage, so no warning is needed.
                              onClick={() => (gone || confirmForget(b.slug)) && removeBin(b.slug)}
                              className="text-xs text-muted transition-colors hover:text-err"
                              aria-label={`Forget ${b.slug}`}
                              title="Remove from this list. This does not delete the bin."
                            >
                              Forget
                            </button>
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </section>
          )}

          <section
            id="self-host"
            aria-labelledby="self-host-title"
            className="mx-auto max-w-[1440px] border-t border-border px-4 py-14 sm:px-6"
          >
            <Panel className="grid gap-8 p-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
              <div>
                <SectionLabel>Self-hosted</SectionLabel>
                <h2
                  id="self-host-title"
                  className="mt-1.5 text-[28px] leading-tight font-semibold tracking-tight text-fg"
                >
                  Runs on your own box
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  No vendor lock-in or per-seat limits. Boot Mongo 7, the Express worker API, and
                  the React studio with Docker Compose—or forward cloud hits straight to your laptop
                  via the Node CLI.
                </p>
                <div className="mt-5 flex flex-wrap gap-2">
                  <a
                    href={REPO_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-border-strong bg-surface-2 px-3 py-1.5 text-sm font-medium text-fg hover:border-accent"
                  >
                    <span>View on GitHub</span>
                    <ExternalLinkIcon />
                  </a>
                  <a
                    href={apiUrl('/api/docs')}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-border bg-surface px-3 py-1.5 text-sm font-medium text-muted hover:text-fg"
                  >
                    <span>OpenAPI Swagger UI</span>
                    <ExternalLinkIcon />
                  </a>
                </div>
              </div>

              <div className="min-w-0 space-y-3">
                <Tabs
                  tabs={QUICKSTART_TABS}
                  value={snippetTab}
                  onChange={setSnippetTab}
                  ariaLabel="Quickstart snippet selector"
                  idPrefix="selfhost"
                  variant="underline"
                />
                <CodeBlock title={activeSnippet.title} code={activeSnippet.code} />
              </div>
            </Panel>
          </section>
        </TabPanel>

        <TabPanel
          idPrefix="landing"
          id="how-it-works"
          active={activeTab === 'how-it-works'}
          className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6"
        >
          <HowItWorks onTryStep={handleTryStep} />
        </TabPanel>

        <TabPanel
          idPrefix="landing"
          id="docs"
          active={activeTab === 'docs'}
          className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6"
        >
          <DocsTab onCreateClick={focusCreator} />
        </TabPanel>
      </main>

      <footer className="border-t border-border bg-surface/50">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-muted sm:px-6">
          <div className="flex items-center gap-3">
            <BrandMark size={16} />
            <span className="font-medium text-fg">Hooksmith</span>
            <span>·</span>
            <span>MIT Licence</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => switchTab('home')} className="hover:text-fg">
              Home
            </button>
            <button
              type="button"
              onClick={() => switchTab('how-it-works')}
              className="hover:text-fg"
            >
              How it works
            </button>
            <button type="button" onClick={() => switchTab('docs')} className="hover:text-fg">
              Docs
            </button>
            <a
              href={apiUrl('/api/docs')}
              target="_blank"
              rel="noreferrer"
              className="hover:text-fg"
            >
              Swagger API
            </a>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="hover:text-fg">
              GitHub
            </a>
            <ThemeToggle />
          </div>
        </div>
      </footer>
    </div>
  );
}
