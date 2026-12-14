// Why: answers the questions people ask before trusting a webhook catcher (lifetime, ownership,
// limits, secrets, hosting) using only facts the backend actually enforces.
const FAQ = [
  {
    q: 'How long does a bin last?',
    a: 'Seven days after its last activity by default. You can set expiry from 1 hour to 30 days, or never, and keep up to 5,000 requests per bin.',
  },
  {
    q: 'Do I need an account?',
    a: 'No. Creating a bin gives this browser a manage key. Anyone with the URL can send to it; only the key can change its response or clear it. A share link moves the key to another browser.',
  },
  {
    q: 'How large can a request be?',
    a: 'Bodies up to 1 MB are captured. Larger ones get a 413 with a JSON error, and the bin keeps working.',
  },
  {
    q: 'Can I keep secrets out of storage?',
    a: 'Yes. List the headers and JSON body paths to redact, and their values are stored as [REDACTED] before the request is saved or streamed to the inbox.',
  },
  {
    q: 'Where does my data live?',
    a: 'In the MongoDB you point Hooksmith at. It is MIT-licensed and runs with Docker Compose on your own machine.',
  },
];

export default function LandingFaq() {
  return (
    <div className="divide-y divide-border border-y border-border">
      {FAQ.map(({ q, a }) => (
        <details key={q} className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-4 text-base font-medium text-fg [&::-webkit-details-marker]:hidden">
            <span>{q}</span>
            <span
              aria-hidden="true"
              className="font-mono text-muted transition-transform duration-150 group-open:rotate-45"
            >
              +
            </span>
          </summary>
          <p className="max-w-2xl pb-5 text-base leading-relaxed text-muted">{a}</p>
        </details>
      ))}
    </div>
  );
}
