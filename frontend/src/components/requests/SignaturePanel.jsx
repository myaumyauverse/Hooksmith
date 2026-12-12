// Why: the inspector's Signature tab: the result stored at capture, plus "Verify now" to try a secret
// (or scheme) against this request without saving it. Verifying needs the manage token.
import { useId, useState } from 'react';
import { verifySignature } from '../../api/endpoints.js';
import Button from '../common/Button.jsx';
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
    <p className="flex items-center gap-2 text-sm">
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
      <section aria-label="Checked on arrival" className="space-y-1">
        <h3 className="text-sm font-semibold">Checked on arrival</h3>
        {request.signature?.checked ? (
          <Result signature={request.signature} />
        ) : (
          <p className="text-sm text-slate-500">
            Signature checks were off for this bin when the request arrived. Turn them on under
            Signatures, or verify it below.
          </p>
        )}
      </section>

      {manageToken ? (
        <form onSubmit={handleVerify} className="space-y-2" aria-label="Verify now">
          <h3 className="text-sm font-semibold">Verify now</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor={`${id}-secret`} className="mb-1 block text-xs font-medium">
                Secret (empty = the bin's saved secret)
              </label>
              <input
                id={`${id}-secret`}
                type="password"
                autoComplete="off"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2 py-1.5 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor={`${id}-scheme`} className="mb-1 block text-xs font-medium">
                Scheme
              </label>
              <select
                id={`${id}-scheme`}
                value={scheme}
                onChange={(e) => setScheme(e.target.value)}
                className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              >
                {SCHEMES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <Button type="submit" disabled={busy}>
            {busy ? 'Verifying…' : 'Verify'}
          </Button>
          {result && (
            <div role="status">
              <Result signature={result} />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <p className="text-xs text-slate-400">
            Nothing is saved. The secret is only sent to this server.
          </p>
        </form>
      ) : (
        <p className="text-sm text-slate-500">
          Only the browser that created this bin can verify with a secret.
        </p>
      )}
    </div>
  );
}
