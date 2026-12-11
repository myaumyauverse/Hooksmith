import { methodColor } from '../../lib/methodColors.js';
import { formatBytes, formatRelativeTime } from '../../lib/format.js';
import Badge from '../common/Badge.jsx';

export default function RequestRow({ request, now, selected, onSelect }) {
  return (
    <li>
      <button
        type="button"
        aria-current={selected ? 'true' : undefined}
        onClick={() => onSelect(request.id)}
        className={`flex w-full flex-col gap-1 border-l-2 px-3 py-2 text-left hover:bg-slate-50 ${
          selected ? 'border-indigo-600 bg-indigo-50' : 'border-transparent'
        }`}
      >
        <span className="flex items-center gap-2">
          <Badge className={methodColor(request.method)}>{request.method}</Badge>
          <span className="truncate font-mono text-sm">{request.path}</span>
          <span className="ml-auto text-xs text-slate-400">#{request.seq}</span>
        </span>
        <span className="flex gap-2 text-xs text-slate-500">
          <span>{formatRelativeTime(request.receivedAt, now)}</span>
          <span>·</span>
          <span>{formatBytes(request.sizeBytes)}</span>
        </span>
      </button>
    </li>
  );
}
