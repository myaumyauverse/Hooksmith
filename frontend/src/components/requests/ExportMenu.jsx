// Why: free export menu carrying active search filters so users export exactly what is displayed.
import { exportUrl } from '../../api/endpoints.js';
import { ChevronDownIcon } from '../common/icons.jsx';

const FORMATS = [
  ['csv', 'CSV', 'Spreadsheet, one row per request'],
  ['json', 'JSON', 'Everything, as the API returns it'],
  ['har', 'HAR', 'Opens in browser dev tools'],
];

export default function ExportMenu({ slug, filters, sort }) {
  return (
    <details className="relative">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-[var(--radius-control)] px-2 py-0.5 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-fg">
        <span>Export</span>
        <ChevronDownIcon size={12} />
      </summary>
      <ul
        aria-label="Export formats"
        className="absolute right-0 z-20 mt-1 w-56 rounded-[var(--radius-panel)] border border-border bg-surface py-1"
      >
        {FORMATS.map(([format, label, hint]) => (
          <li key={format}>
            <a
              href={exportUrl(slug, format, { filters, sort })}
              download
              className="block px-3 py-1.5 text-sm transition-colors hover:bg-surface-2"
            >
              <span className="font-mono text-xs font-semibold text-fg">{label}</span>
              <span className="block text-xs text-muted">{hint}</span>
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
