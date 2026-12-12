// Why: jump between the bins this browser knows without going back to the landing page.
import { Link } from 'react-router-dom';

export default function BinsSidebar({
  bins,
  currentSlug,
  unread = {},
  collapsed = false,
  onToggle,
}) {
  if (collapsed) {
    return (
      <aside
        aria-label="Your bins (collapsed)"
        className="hidden w-10 shrink-0 flex-col items-center border-r border-slate-200 bg-white py-2.5 lg:flex"
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded="false"
          aria-label="Expand bins sidebar"
          title="Show bins sidebar"
          className="rounded px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"
        >
          »
        </button>
      </aside>
    );
  }

  return (
    <nav
      aria-label="Your bins"
      className="hidden w-56 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <Link to="/" className="font-semibold tracking-tight">
          Hooksmith
        </Link>
        <div className="flex items-center gap-1.5">
          <Link
            to="/"
            className="rounded text-xs text-indigo-600 hover:underline"
            title="Create another bin"
          >
            + New
          </Link>
          {onToggle && (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded="true"
              aria-label="Collapse bins sidebar"
              title="Hide bins sidebar"
              className="rounded px-1.5 py-0.5 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              «
            </button>
          )}
        </div>
      </div>
      <p className="px-4 pb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">
        This browser
      </p>
      <ul className="min-h-0 flex-1 overflow-y-auto pb-3">
        {bins.length === 0 && <li className="px-4 py-1 text-xs text-slate-500">No saved bins.</li>}
        {bins.map((b) => (
          <li key={b.slug}>
            <Link
              to={`/b/${b.slug}`}
              aria-current={b.slug === currentSlug ? 'page' : undefined}
              className={`flex items-center justify-between gap-2 px-4 py-1.5 font-mono text-sm ${
                b.slug === currentSlug
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="truncate">{b.name || b.slug}</span>
              {unread[b.slug] > 0 && (
                <span
                  aria-label={`${unread[b.slug]} unread`}
                  className="ml-auto shrink-0 rounded-full bg-indigo-600 px-1.5 text-[10px] text-on-accent"
                >
                  {unread[b.slug]}
                </span>
              )}
              {!b.manageToken && (
                <span className="shrink-0 text-[10px] text-slate-400" title="No manage token">
                  view
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
