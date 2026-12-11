# Architecture

> Why this file exists: explains how Hooksmith is put together (layers, catch pipeline, data flow) so a reader can find their way around the code.

_To be written as milestones land. Final version in M14 (Mermaid sequence diagram of the catch pipeline; Code0 Task 1 feeds into it)._

## Layers

`routes → controllers → services → models`, with pure helpers in `backend/src/lib/`. See PROJECT_SPEC.md §2–§3.

## Catch pipeline (`ALL /hook/:slug` and `/hook/:slug/*`)

First drafted by Code0 (Task 1), then corrected against the code and confirmed by logging each step
(see `CODE0_LOG.md`, Task 1). Delay, chaos, templating, SSE and rules join this pipeline in later milestones.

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
