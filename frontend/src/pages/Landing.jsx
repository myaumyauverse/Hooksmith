// Why: Hooksmith's landing page, one scrolling story (catch → inspect → answer → replay → forward →
// self-host), with How it works and Docs as sibling routes sharing the same header and footer.
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { apiUrl } from '../api/baseUrl.js';
import { createBin } from '../api/endpoints.js';
import Button from '../components/common/Button.jsx';
import CodeBlock from '../components/common/CodeBlock.jsx';
import { Input } from '../components/common/Field.jsx';
import GridBackdrop from '../components/common/GridBackdrop.jsx';
import {
  BrandMark,
  CloseIcon,
  CompassIcon,
  ExternalLinkIcon,
  MenuIcon,
} from '../components/common/icons.jsx';
import SectionLabel from '../components/common/SectionLabel.jsx';
import Spinner from '../components/common/Spinner.jsx';
import Tabs from '../components/common/Tabs.jsx';
import ThemeToggle from '../components/common/ThemeToggle.jsx';
import DocsTab from '../components/landing/DocsTab.jsx';
import {
  DiffCard,
  ReplayCard,
  ResponseFragment,
  SignatureCard,
  TemplateCard,
} from '../components/landing/FeatureFragments.jsx';
import ForwardDiagram from '../components/landing/ForwardDiagram.jsx';
import HeroCollage from '../components/landing/HeroCollage.jsx';
import HowItWorks from '../components/landing/HowItWorks.jsx';
import LandingFaq from '../components/landing/LandingFaq.jsx';
import LandingHeroMock from '../components/landing/LandingHeroMock.jsx';
import RecentBins from '../components/landing/RecentBins.jsx';
import { useBinStatus } from '../hooks/useBinStatus.js';
import { useLocalBins } from '../hooks/useLocalBins.js';

const REPO_URL = 'https://github.com/myaumyauverse/Hooksmith';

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

const SECTION_LINKS = [
  { href: '/#product', label: 'Product' },
  { href: '/#features', label: 'Features' },
  { href: '/#self-host', label: 'Self-host' },
  { href: '/#faq', label: 'FAQ' },
];

const PAGE_LINKS = [
  { to: '/how-it-works', label: 'How it works' },
  { to: '/docs', label: 'Docs' },
];

// Each landing section fills one screen below the 57px header on large viewports.
const SCREEN = 'lg:min-h-[calc(100svh-57px)]';
const WRAP = 'mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-10';

function SectionHead({ id, label, title, children }) {
  return (
    <div className="max-w-2xl">
      <SectionLabel>{label}</SectionLabel>
      <h2
        id={id}
        className="mt-2 text-[30px] leading-[1.1] font-semibold tracking-[-0.02em] text-fg sm:text-[40px]"
      >
        {title}
      </h2>
      {children && (
        <p className="mt-4 text-base leading-relaxed text-muted sm:text-lg">{children}</p>
      )}
    </div>
  );
}

function Header({ view, onCreate }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const linkClass = 'text-sm text-muted transition-colors hover:text-fg';
  const currentPage = (to) => (view === to.slice(1) ? 'page' : undefined);

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-bg">
      <div className={`${WRAP} flex h-14 items-center justify-between gap-4`}>
        <Link
          to="/"
          className="flex items-center gap-2 text-sm font-semibold tracking-tight text-fg"
        >
          <BrandMark size={18} />
          <span>Hooksmith</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-6 lg:flex">
          {SECTION_LINKS.map((l) => (
            <a key={l.href} href={l.href} className={linkClass}>
              {l.label}
            </a>
          ))}
          {PAGE_LINKS.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              aria-current={currentPage(l.to)}
              className={`${linkClass} aria-[current=page]:text-fg aria-[current=page]:underline aria-[current=page]:underline-offset-[18px]`}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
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
            href="/#start"
            onClick={onCreate}
            className="hidden h-9 items-center rounded-[var(--radius-control)] bg-accent px-3.5 text-sm font-medium text-on-accent transition-[background-color,transform] duration-150 hover:bg-accent-hover active:translate-y-px sm:inline-flex"
          >
            Create playground
          </a>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-controls="landing-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] text-fg hover:bg-surface-2 lg:hidden"
          >
            {menuOpen ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          id="landing-menu"
          aria-label="Menu"
          className="fixed inset-x-0 top-14 bottom-0 z-30 overflow-y-auto border-t border-border bg-bg lg:hidden"
        >
          <ul className={`${WRAP} flex flex-col py-4`}>
            {SECTION_LINKS.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-12 items-center border-b border-border text-lg text-fg"
                >
                  {l.label}
                </a>
              </li>
            ))}
            {PAGE_LINKS.map((l) => (
              <li key={l.to}>
                <Link
                  to={l.to}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-12 items-center border-b border-border text-lg text-fg"
                >
                  {l.label}
                </Link>
              </li>
            ))}
            <li className="pt-6">
              <a
                href="/#start"
                onClick={(e) => {
                  setMenuOpen(false);
                  onCreate(e);
                }}
                className="flex h-12 items-center justify-center rounded-[var(--radius-control)] bg-accent text-base font-medium text-on-accent"
              >
                Create playground
              </a>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}

function Footer() {
  return (
    <footer className="bg-code text-code-fg">
      <div className={`${WRAP} flex flex-wrap items-center justify-between gap-6 py-10 text-sm`}>
        <div className="flex items-center gap-3">
          <BrandMark size={16} />
          <span className="font-medium">Hooksmith</span>
          <span className="opacity-60">MIT Licence · self-hosted</span>
        </div>
        <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 opacity-80">
          {PAGE_LINKS.map((l) => (
            <li key={l.to}>
              <Link to={l.to} className="hover:underline hover:underline-offset-4">
                {l.label}
              </Link>
            </li>
          ))}
          <li>
            <a
              href={apiUrl('/api/docs')}
              target="_blank"
              rel="noreferrer"
              className="hover:underline hover:underline-offset-4"
            >
              Swagger API
            </a>
          </li>
          <li>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:underline hover:underline-offset-4"
            >
              GitHub
            </a>
          </li>
        </ul>
      </div>
    </footer>
  );
}

export default function Landing({ initialTab = 'home' } = {}) {
  const navigate = useNavigate();
  const { hash, state } = useLocation();
  const aliasInputRef = useRef(null);
  const { bins, addBin, removeBin } = useLocalBins();
  const status = useBinStatus(bins.map((b) => b.slug));
  const [alias, setAlias] = useState(state?.alias ?? '');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);
  const [snippetTab, setSnippetTab] = useState('docker');

  const view = initialTab;

  // Arriving at /#section (from another route or the menu) scrolls there; #start also focuses the alias field.
  useEffect(() => {
    if (view !== 'home' || !hash) return;
    const target = document.getElementById(hash.slice(1));
    target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    if (hash === '#start') aliasInputRef.current?.focus();
  }, [view, hash, state]);

  useEffect(() => {
    if (state?.alias) setAlias(state.alias);
  }, [state]);

  function goToCreator(event) {
    event?.preventDefault();
    if (view === 'home') {
      document.getElementById('start')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      aliasInputRef.current?.focus();
    } else {
      navigate('/#start');
    }
  }

  function handleTryStep(suggestedAlias) {
    navigate('/#start', { state: { alias: suggestedAlias ?? '' } });
  }

  async function createAndOpen(event, { withTour = false, useAlias = false } = {}) {
    event?.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const trimmed = useAlias ? alias.trim() : '';
      const { bin, manageToken } = await createBin(trimmed ? { alias: trimmed } : {});
      addBin({ slug: bin.slug, manageToken, name: bin.name });
      navigate(withTour ? `/b/${bin.slug}?tour=1` : `/b/${bin.slug}`);
    } catch (err) {
      // Field validation messages sit in err.details[0]; fall back to top-level message otherwise.
      setError({
        where: useAlias ? 'form' : 'hero',
        message: err.details?.[0]?.message ?? err.message,
      });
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

      <Header view={view} onCreate={goToCreator} />

      <main id="main-content">
        {view === 'how-it-works' && (
          <div className={`${WRAP} py-10`}>
            <HowItWorks onTryStep={handleTryStep} />
          </div>
        )}

        {view === 'docs' && (
          <div className={`${WRAP} py-10`}>
            <DocsTab onCreateClick={goToCreator} />
          </div>
        )}

        {view === 'home' && (
          <>
            {/* Hero: headline left, live UI collage centre, the one action right. */}
            <GridBackdrop className="border-b border-border">
              <section
                aria-labelledby="hero-title"
                className={`${WRAP} grid content-center gap-8 py-10 md:min-h-[calc(100svh-57px)] lg:h-[calc(100svh-57px)] lg:min-h-[620px] lg:grid-cols-12 lg:items-center lg:gap-6 lg:py-12`}
              >
                <div className="hs-stagger-1 min-w-0 lg:col-span-4">
                  <SectionLabel>Self-hosted webhook inspector</SectionLabel>
                  <h1
                    id="hero-title"
                    className="mt-3 text-[40px] leading-[1.04] font-semibold tracking-[-0.03em] text-fg xl:text-[52px]"
                  >
                    A webhook inbox for API developers
                  </h1>
                  <p className="mt-4 max-w-md text-base leading-relaxed text-muted">
                    Point Stripe, GitHub or curl at a URL and watch each request land live. No
                    account, bodies up to 1 MB.
                  </p>
                </div>

                <div className="hs-stagger-2 h-[420px] min-w-0 lg:col-span-6 lg:h-[min(500px,calc(100svh-200px))]">
                  <HeroCollage />
                </div>

                <div className="hs-stagger-3 flex min-w-0 flex-col gap-3 lg:col-span-2 lg:items-end">
                  <Button
                    size="lg"
                    disabled={creating}
                    onClick={(e) => createAndOpen(e)}
                    className="h-14 w-full text-base lg:w-auto lg:px-5"
                  >
                    {creating ? <Spinner label="Creating" /> : 'Create playground'}
                  </Button>
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => createAndOpen(null, { withTour: true })}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 text-sm text-muted underline-offset-4 transition-colors hover:text-fg hover:underline disabled:opacity-50"
                  >
                    <CompassIcon size={13} />
                    <span>Start guided tour</span>
                  </button>
                  {error?.where === 'hero' && !creating && (
                    <p role="alert" className="text-sm text-err lg:text-right">
                      {error.message}
                    </p>
                  )}
                </div>
              </section>
            </GridBackdrop>

            <section
              id="product"
              aria-labelledby="product-title"
              className={`${WRAP} flex flex-col justify-center gap-10 py-16 lg:py-20 ${SCREEN}`}
            >
              <SectionHead
                id="product-title"
                label="Inbox"
                title="Every request, the moment it lands"
              >
                Each hit streams in over SSE with its headers, query and body. Open one to check its
                signature, copy it as cURL, export it as HAR, or replay it to your own server.
              </SectionHead>
              <LandingHeroMock />
            </section>

            <section
              id="features"
              aria-labelledby="reply-title"
              className={`border-y border-border bg-surface ${SCREEN} flex items-center`}
            >
              <div
                className={`${WRAP} grid gap-10 py-16 lg:grid-cols-2 lg:items-start lg:gap-16 lg:py-20`}
              >
                <SectionHead
                  id="reply-title"
                  label="Responses"
                  title="Script the reply, schedule the failures"
                >
                  Set the status, headers and a {'{{ }}'} body template. Add up to 30 s of delay,
                  fail the first N hits or a share of them, or drop the socket. Hold &amp; Respond
                  keeps a request open until you answer it by hand.
                </SectionHead>
                <ResponseFragment />
              </div>
            </section>

            <section
              id="tools"
              aria-labelledby="tools-title"
              className={`${WRAP} flex flex-col justify-center gap-10 py-16 lg:py-20 ${SCREEN}`}
            >
              <SectionHead
                id="tools-title"
                label="Debugging"
                title="Replay, diff and signature checks"
              >
                The tools you reach for when a webhook handler breaks, next to the request that
                broke it.
              </SectionHead>
              <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
                <ReplayCard />
                <DiffCard />
                <SignatureCard />
                <TemplateCard />
              </div>
            </section>

            <section
              id="forward"
              aria-labelledby="forward-title"
              className={`border-t border-border ${SCREEN} flex items-center`}
            >
              <div className={`${WRAP} flex flex-col gap-10 py-16 lg:py-20`}>
                <SectionHead
                  id="forward-title"
                  label="Automation"
                  title="Rules and the CLI carry each hit onward"
                >
                  Up to 10 rules per bin match on request fields and run actions from a retrying job
                  queue. The zero-dependency CLI streams every hit to your localhost.
                </SectionHead>
                <ForwardDiagram />
              </div>
            </section>

            <section
              id="self-host"
              aria-labelledby="self-host-title"
              className={`border-y border-border bg-surface ${SCREEN} flex items-center`}
            >
              <div
                className={`${WRAP} grid gap-10 py-16 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:gap-16 lg:py-20`}
              >
                <div>
                  <SectionHead
                    id="self-host-title"
                    label="Self-hosted"
                    title="Run it on your own machine"
                  >
                    No seats, no request caps. Docker Compose boots MongoDB 7, the API and this UI;
                    the CLI bridges hits from a shared server to your laptop.
                  </SectionHead>
                  <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
                    <a
                      href={REPO_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-fg underline underline-offset-4"
                    >
                      <span>Read the source on GitHub</span>
                      <ExternalLinkIcon />
                    </a>
                    <a
                      href={apiUrl('/api/docs')}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted underline-offset-4 hover:text-fg hover:underline"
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
                  <CodeBlock
                    title={activeSnippet.title}
                    code={activeSnippet.code}
                    preClassName="whitespace-pre-wrap break-all"
                  />
                </div>
              </div>
            </section>

            <section
              id="faq"
              aria-labelledby="faq-title"
              className={`${WRAP} grid gap-10 py-16 lg:grid-cols-2 lg:items-start lg:gap-16 lg:py-24`}
            >
              <SectionHead id="faq-title" label="FAQ" title="Questions about bins and data" />
              <LandingFaq />
            </section>

            {/* Close: the alias form, this browser's bins, and the name set across the page. */}
            <section
              id="start"
              aria-labelledby="start-title"
              className="scroll-mt-14 border-t border-border"
            >
              <div className={`${WRAP} py-16 lg:py-24`}>
                <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
                  <SectionHead
                    id="start-title"
                    label="Start"
                    title="Open a playground and send it a webhook"
                  >
                    Pick an alias for a readable URL, or leave it blank for a random one.
                  </SectionHead>
                  <form
                    onSubmit={(e) => createAndOpen(e, { useAlias: true })}
                    aria-label="Create a playground"
                    className="flex flex-wrap items-end gap-3 lg:justify-end lg:pt-8"
                  >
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
                    <Button
                      type="submit"
                      size="lg"
                      disabled={creating}
                      className="h-11 w-full sm:w-auto"
                    >
                      {creating ? <Spinner label="Creating" /> : 'Create playground'}
                    </Button>
                  </form>
                </div>
                {error?.where === 'form' && !creating && (
                  <p role="alert" className="mt-3 text-sm text-err lg:text-right">
                    {error.message}
                  </p>
                )}

                {bins.length > 0 && (
                  <div className="mt-14">
                    <RecentBins bins={bins} status={status} onRemove={removeBin} />
                  </div>
                )}

                <p
                  aria-hidden="true"
                  className="mt-16 overflow-hidden text-[clamp(56px,18.5vw,262px)] leading-[0.95] font-semibold tracking-[-0.05em] whitespace-nowrap text-fg select-none"
                >
                  Hooksmith
                </p>
              </div>
            </section>
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
