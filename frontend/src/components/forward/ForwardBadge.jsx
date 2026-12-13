// Why: what happened when this browser forwarded a request: pending, a status, or an error.
import { StatusPill } from '../common/Badge.jsx';

export default function ForwardBadge({ result }) {
  if (!result) return null;
  if (result.pending) {
    return (
      <StatusPill tone="neutral" title="Forwarding from this browser…">
        ⇢ …
      </StatusPill>
    );
  }
  if (result.error) {
    return (
      <StatusPill tone="err" title={`Forward failed: ${result.error}`}>
        ⇢ failed
      </StatusPill>
    );
  }
  const ok = result.status < 400;
  return (
    <StatusPill
      tone={ok ? 'ok' : 'warn'}
      title={`Forwarded from this browser: ${result.status} in ${result.latencyMs} ms`}
    >
      ⇢ {result.status}
    </StatusPill>
  );
}
