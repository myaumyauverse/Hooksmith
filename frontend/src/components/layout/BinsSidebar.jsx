// Why: jump between the bins this browser knows without going back to the landing page.
import { Link } from 'react-router-dom';

export default function BinsSidebar({ bins, currentSlug }) {
  return (
    <nav
      aria-label="Your bins"
      className="hidden w-56 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between px-4 py-3">
        <Link to="/" className="font-semibold tracking-tight">
          Hooksmith
        </Link>
        <Link
          to="/"
          className="rounded text-xs text-indigo-600 hover:underline dark:text-indigo-400"
          title="Create another bin"
        >
          + New
        </Link>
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
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                  : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <span className="truncate">{b.name || b.slug}</span>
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
