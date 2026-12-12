// Why: free export (webhook.site charges for CSV). Plain download links to the API, carrying the
// active search filters, so "export what I see" works. <details> gives an accessible menu with no JS.
import { exportUrl } from '../../api/endpoints.js';

const FORMATS = [
  ['csv', 'CSV', 'Spreadsheet, one row per request'],
  ['json', 'JSON', 'Everything, as the API returns it'],
  ['har', 'HAR', 'Opens in browser dev tools'],
];

export default function ExportMenu({ slug, filters, sort }) {
  return (
    <details className="relative">
      <summary className="cursor-pointer list-none rounded px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-100">
        Export ▾
      </summary>
      <ul
        aria-label="Export formats"
        className="absolute right-0 z-20 mt-1 w-56 rounded-md border border-slate-200 bg-white py-1 shadow-lg"
      >
        {FORMATS.map(([format, label, hint]) => (
          <li key={format}>
            <a
              href={exportUrl(slug, format, { filters, sort })}
              download
              className="block px-3 py-1.5 text-sm hover:bg-slate-50"
            >
              <span className="font-medium">{label}</span>
              <span className="block text-xs text-slate-500">{hint}</span>
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
