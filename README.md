# Hooksmith

Self-hostable webhook inspector, simulator and replay tool (MERN). Create a bin, point any webhook at its URL, and watch requests arrive live.

> Full README (features, architecture, screenshots) arrives in M14. This is the v0.1.0 MVP quick start.

## Live demo

- App: https://hooksmith-black.vercel.app
- API and hook URLs: https://hooksmith-api.onrender.com (free tier: sleeps when idle, so the first request can take ~1 minute)

Hosting guide: [docs/DEPLOY.md](docs/DEPLOY.md).

## Quick start

Requirements: Node 20+, a MongoDB URI (Atlas or local Docker).

```bash
npm install
cp .env.example .env      # set MONGODB_URI
npm run dev               # backend on :5000, UI on http://localhost:5173
```

Then open http://localhost:5173, click **Create bin**, and send something to the hook URL:

```bash
curl -X POST http://localhost:5000/hook/<slug> -H 'Content-Type: application/json' -d '{"hello":"world"}'
```

Or press **Send test webhook** to drop a signed Stripe, GitHub or Razorpay sample into the inbox.

## Troubleshooting

- `Port 5000 is already in use` or Vite's `Found another Vite dev process`: an older dev server is still running. Stop it (`Ctrl+C` in its terminal) before starting a new one.
- To stop only the backend (for example to test the UI's reconnect), run the apps in two terminals: `npm run dev -w frontend` and `npm run dev -w backend`.

## Scripts

`npm run dev` · `npm test` · `npm run lint` · `npm run format`

## Docs

`docs/API.md` (endpoints) · `docs/ARCHITECTURE.md` · `docs/PROGRESS.md` · `docs/LIMITATIONS.md`

## License

MIT
