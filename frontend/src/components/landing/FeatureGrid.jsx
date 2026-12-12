// Why: one glance at what the playground does before creating a bin.
const FEATURES = [
  ['Live inbox', 'Every request appears the moment it lands, streamed over Server-Sent Events.'],
  ['Simulate', 'Choose the status, headers, body and delay your endpoint sends back.'],
  ['Chaos', 'Fail the first N calls, fail a percentage, or drop the connection to test retries.'],
  ['Templating', 'Echo values from the request into the reply with {{request.body.id}}.'],
  ['Replay', 'Send a captured request again to any URL, with header and body overrides.'],
  ['Signatures', 'Check GitHub, Stripe and HMAC signatures on arrival with your secret.'],
];

export default function FeatureGrid() {
  return (
    <ul aria-label="Features" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {FEATURES.map(([title, text]) => (
        <li
          key={title}
          className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <p className="font-medium">{title}</p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{text}</p>
        </li>
      ))}
    </ul>
  );
}
