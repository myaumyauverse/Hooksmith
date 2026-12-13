// Why: inspector Signature tab showing stored HMAC check + ephemeral Verify now form.
import { useId, useState } from 'react';
import { verifySignature } from '../../api/endpoints.js';
import Button from '../common/Button.jsx';
import { Input, Select } from '../common/Field.jsx';
import Panel from '../common/Panel.jsx';
import SectionLabel from '../common/SectionLabel.jsx';
import SignatureBadge, { reasonText } from './SignatureBadge.jsx';

const SCHEMES = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'github', label: 'GitHub (X-Hub-Signature-256)' },
  { value: 'stripe', label: 'Stripe (Stripe-Signature)' },
  { value: 'generic', label: 'Generic (bin settings)' },
];

function Result({ signature }) {
  if (!signature?.checked) return null;
  return (
    <p className="flex items-center gap-2 text-sm text-fg">
      <SignatureBadge signature={signature} />
      <span>
        {signature.valid
          ? `Valid ${signature.scheme ?? ''} signature`
          : reasonText(signature.reason)}
      </span>
    </p>
  );
}

export default function SignaturePanel({ request, manageToken }) {
  const id = useId();
  const [secret, setSecret] = useState('');
  const [scheme, setScheme] = useState('auto');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function handleVerify(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const overrides = { scheme };
      if (secret) overrides.secret = secret;
      setResult(await verifySignature(request.id, overrides, manageToken));
    } catch (err) {
      setResult(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Panel as="section" aria-label="Checked on arrival" className="space-y-2 p-4">
        <SectionLabel as="h3">Checked on arrival</SectionLabel>
        {request.signature?.checked ? (
          <Result signature={request.signature} />
        ) : (
          <p className="text-sm text-muted">
            Signature checks were off for this bin when the request arrived. Turn them on under
            Signatures, or verify it below.
          </p>
        )}
      </Panel>

      {manageToken ? (
        <Panel as="form" onSubmit={handleVerify} className="space-y-3 p-4" aria-label="Verify now">
          <SectionLabel as="h3">Verify now</SectionLabel>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              id={`${id}-secret`}
              label="Secret (empty = the bin's saved secret)"
              type="password"
              mono
              autoComplete="off"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
            />
            <Select
              id={`${id}-scheme`}
              label="Scheme"
              value={scheme}
              onChange={(e) => setScheme(e.target.value)}
            >
              {SCHEMES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? 'Verifying…' : 'Verify'}
          </Button>
          {result && (
            <div role="status">
              <Result signature={result} />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-err">
              {error}
            </p>
          )}
          <p className="text-xs text-muted">
            Nothing is saved. The secret is only sent to this server.
          </p>
        </Panel>
      ) : (
        <p className="text-sm text-muted">
          Only the browser that created this bin can verify with a secret.
        </p>
      )}
    </div>
  );
}
