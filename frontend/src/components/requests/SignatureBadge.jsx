// Why: shows at a glance whether a webhook's HMAC signature checked out. Hidden when checks are off.
import { StatusPill } from '../common/Badge.jsx';

export const REASONS = {
  no_secret: 'No secret is set for this bin',
  missing_header: 'The signature header is missing',
  malformed_header: 'The signature header is not in the expected format',
  mismatch: 'The signature does not match (wrong secret or changed body)',
  stale_timestamp: 'The signature is right but its timestamp is too old or too new',
  error: 'The signature could not be checked',
};

export const reasonText = (reason) => REASONS[reason] ?? reason ?? 'Unknown reason';

export default function SignatureBadge({ signature }) {
  if (!signature?.checked) return null;
  const scheme = signature.scheme ? `${signature.scheme} ` : '';
  if (signature.valid) {
    return (
      <StatusPill tone="ok" title={`Valid ${scheme}signature`}>
        ✔ sig
      </StatusPill>
    );
  }
  return (
    <StatusPill tone="err" title={`Invalid ${scheme}signature: ${reasonText(signature.reason)}`}>
      ✘ sig
    </StatusPill>
  );
}
