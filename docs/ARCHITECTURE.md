# Architecture

> Why this file exists: explains how Hooksmith is put together (layers, catch pipeline, queue lifecycle, CLI, data flow) so a reader can find their way around the code.

## Layers

`routes → controllers → services → models`, with pure helpers in `backend/src/lib/`. See PROJECT_SPEC.md §2–§3.

## Catch pipeline (`ALL /hook/:slug` and `/hook/:slug/*`)

First drafted by Code0 (Task 1), then corrected against the code and confirmed by logging each step
(see `CODE0_LOG.md`, Task 1). The diagram shows that core path. Later milestones add steps around it, in this order:
redaction at ingest (M10), rule matching and the `respond` override (M11), chaos and delay (M5), the stream event (M6),
and enqueueing the async rule actions as jobs before the reply is sent (M11, see Automation below).

```mermaid
flowchart TD
    A[Request: ANY method /hook/:slug] --> B["helmet + pino-http request log<br/>(app.js)"]
    B --> C["loadBin: findActiveBin<br/>(routes/hookRoutes.js)"]
    C -- "missing or expiresAt passed" --> X1[404 BIN_NOT_FOUND]
    C -- found --> D["express.raw: body as Buffer, any content type<br/>(limit BODY_LIMIT_BYTES)"]
    D -- "over 1MB" --> X2[413 PAYLOAD_TOO_LARGE, nothing stored]
    D --> E["hookController.catchHook<br/>method, sub-path, query, headers, ip"]
    E --> F["parseBody: rawBody text or base64,<br/>parsedBody or null (never throws)"]
    F --> G["nextSeq: atomic $inc requestCount<br/>(returns the new seq)"]
    G -- "bin deleted since lookup" --> X1
    G --> H["saveRecord: CapturedRequest.create"]
    H -- "MongoDB rejects parsed keys" --> H2[retry without parsedBody and query]
    H --> I{"seq > retention.maxRequests?"}
    H2 --> I
    I -- yes --> J["pruneBin: delete oldest unpinned<br/>(errors logged, capture still succeeds)"]
    I -- no --> K
    J --> K["send bin.response: configured status,<br/>contentType, body"]
    style X1 fill:#fdd,stroke:#c00
    style X2 fill:#fdd,stroke:#c00
```

Why this order:

- The bin is looked up **before** the body is read, so an unknown slug gets a 404 without buffering up to 1MB.
- The body is read raw, so no parser can reject it; `parseBody` decides what it means afterwards.
- `seq` comes from one atomic `$inc`, so concurrent hits never share a number; the unique `{binSlug, seq}` index is a backstop.
- The record is saved **before** responding, so a sender that gets a response can trust it was stored.
- If MongoDB is unreachable, the sender gets a 500: the only failure a capture cannot avoid.

```mermaid
sequenceDiagram
    participant S as Sender
    participant R as hookRoutes (raw + loadBin)
    participant C as hookController
    participant CAP as captureService
    participant SIG as signatureService + redact
    participant ENG as ruleEngine + chaos + delay
    participant Q as queueService
    participant DB as MongoDB
    participant HUB as eventHub (SSE)

    S->>R: ANY /hook/:slug/*
    R->>DB: findActiveBin(slug)
    alt missing or expired
        R-->>S: 404 BIN_NOT_FOUND (body unread)
    end
    R->>C: express.raw(Buffer <= 1MB)
    C->>CAP: prepareIncoming(raw body, headers)
    CAP->>SIG: verifySignature(rawBytes) -> redactRecord(headers, parsedBody)
    C->>ENG: matchingRules(bin, prepared) -> reply override?
    C->>CAP: nextSeq(bin._id) [atomic $inc requestCount + chaos.hits]
    C->>ENG: decide chaos + computeDelay + acquireHeldSlot
    C->>CAP: storePrepared(prepared, seq, outcome)
    CAP->>DB: CapturedRequest.create (retry raw on bad keys) + pruneBin
    CAP->>HUB: publish("request", seq)
    C->>Q: enqueueMatchingRules -> Job.insertMany
    C->>ENG: await delay (abortable on res close)
    ENG-->>S: chaos drop / chaos status / rule respond / bin response
```

## Live updates (SSE)

```mermaid
sequenceDiagram
    participant UI as Browser (useRequests)
    participant API as streamController / streamService
    participant Hub as lib/eventHub (in memory)
    participant DB as MongoDB
    UI->>API: GET /requests?limit=50 (first page)
    UI->>API: GET /stream?lastEventId=<newest seq>
    API->>Hub: subscribe(slug), hold live events
    API->>DB: listSince(seq - 10), batches of 100
    API-->>UI: replayed request events
    API-->>UI: held events not already replayed
    Note over Hub: captureService.storeRequest publishes after the DB write,<br/>requestService.clearRequests publishes "cleared"
    Hub-->>API: request / cleared
    API-->>UI: id: seq, event: request
    UI->>UI: addRequest: merge by id, seq order, keep 50
```

- `lib/eventHub.js` is a plain in-memory publish/subscribe keyed by slug. The capture and clear services publish to it, so they never import the stream code, and a subscriber that throws cannot fail a capture.
- The event payload is built only when a stream of that bin is open, and formatted once per event for all its streams.
- A heartbeat comment every 25s keeps proxies from closing idle streams; `X-Accel-Buffering: no` and `no-transform` stop buffering proxies.
- Hang-ups are detected with `res.on('close')` (not `req`, see the held-connection entry in PROBLEMS_SOLVED.md), which clears the timer and unsubscribes. Shutdown calls `closeAllStreams()` first so `server.close` is not held open.
- The UI falls back to polling when the stream never opens or the browser closes it (see PROBLEMS_SOLVED.md).

## Automation (M11): rules and the durable job queue

```mermaid
flowchart LR
    H["catchHook / test webhook"] --> M["ruleEngine.matchingRules<br/>(no regex, no eval)"]
    M -- "respond action" --> R["reply override<br/>(before the response)"]
    M -- "async actions" --> E["ruleService.enqueueMatchingRules<br/>Job.insertMany (unique per request+rule+action+rerunKey)"]
    E --> Q[("Job collection<br/>pending / running / done / dead")]
    W["queueService worker (1s tick)"] -- "atomic findOneAndUpdate claim" --> Q
    W --> A["actionRunner → safeFetch<br/>forward / http_request / notify"]
    A -- "result" --> C["CapturedRequest.actionResults + SSE 'updated'"]
    W -- "job event" --> S["SSE 'job' → Jobs tab"]
```

```mermaid
sequenceDiagram
    participant C as hookController / rerunRule
    participant DB as MongoDB (jobs)
    participant W as queueService Worker
    participant LIM as RuleRateLimiter + Concurrency
    participant RUN as actionRunner (safeFetch + ssrfGuard)
    participant T as Target Server
    participant SSE as eventHub (SSE)

    C->>DB: Job.insertMany(status: pending, nextRunAt: now)
    loop every tick (1s) / notify
        W->>DB: recoverStaleLocks (lockedAt older than 60s -> pending)
        W->>DB: atomic findOneAndUpdate(pending, nextRunAt <= now -> running, lockedAt)
        W->>LIM: check rule concurrency & token bucket
        alt limit exceeded
            W->>DB: releaseDeferredJob(ownedBy) -> pending (short delay)
        else slot acquired
            W->>RUN: execute action (pinned DNS lookup, manual redirects <= 3, hop header + 1)
            RUN->>T: outbound HTTP request
            alt HTTP response or ok
                W->>DB: completeJob(ownedBy) -> status: done (+ 7d expiresAt)
                W->>DB: CapturedRequest.actionResults ($push, $slice -50)
                W->>SSE: emit "updated" + "job"
            else network error or 5xx
                alt attempts < maxRetries
                    W->>DB: schedule retry with jittered exponential backoff -> pending
                else attempts exhausted (or request deleted)
                    W->>DB: status: dead (+ 7d expiresAt)
                end
                W->>SSE: emit "job"
            end
        end
    end
```

- The catcher never waits on a target: it only inserts jobs, and an enqueue error is logged, not thrown.
- The worker claims one due job at a time with a single atomic update, recovers locks older than 60s, applies per-rule concurrency and a token bucket for `ratePerMin`, and retries with jittered exponential backoff until `maxRetries`, then `dead`.
- Only the worker holding a job's lock (`lockedAt`) may finish it, so a late result after lock recovery cannot overwrite the newer run.
- A job whose request was deleted goes straight to `dead`. Finished jobs expire after 7 days through a TTL index.
- Graceful shutdown stops claiming and waits for in-flight jobs.

## CLI (M12)

`cli/` is a zero-dependency Node 20 package. `hooksmith listen <slug> --forward <url>` reads the bin's SSE stream with `fetch`, resumes with `Last-Event-ID` after disconnects (exponential backoff), drops replayed duplicates, and re-sends each request to the local target one at a time with hop-by-hop headers stripped. A local target that is down is reported per request and never stops the listener. This is the hosted answer for `localhost`, since the server's `safeFetch` refuses private addresses.
