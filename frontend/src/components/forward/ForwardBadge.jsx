// Why: what happened when this browser forwarded a request: pending, a status, or an error.
import Badge from '../common/Badge.jsx';

export default function ForwardBadge({ result }) {
  if (!result) return null;
  if (result.pending) {
    return (
      <Badge className="bg-slate-100 text-slate-500" title="Forwarding from this browser…">
        ⇢ …
      </Badge>
    );
  }
  if (result.error) {
    return (
      <Badge className="bg-red-50 text-red-700" title={`Forward failed: ${result.error}`}>
        ⇢ failed
      </Badge>
    );
  }
  const ok = result.status < 400;
  return (
    <Badge
      className={ok ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}
      title={`Forwarded from this browser: ${result.status} in ${result.latencyMs} ms`}
    >
      ⇢ {result.status}
    </Badge>
  );
}
