// Why: one document per HTTP request that hit a bin, stored exactly as received (raw body kept even
// when parsing fails) so it can be inspected, diffed, replayed and exported later.
//
// Expiry uses a per-document `expiresAt` + TTL index (expireAfterSeconds: 0) rather than a fixed TTL on
// receivedAt: each bin can choose its own expiry (M10), and pinned or 'never' requests set expiresAt to
// null, which the TTL monitor skips. A fixed-length TTL index could not do either without a rebuild.
import mongoose from 'mongoose';

const { Schema } = mongoose;

const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const actionResultSchema = new Schema(
  {
    ruleId: String,
    actionType: String,
    status: Number,
    latencyMs: Number,
    error: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const replaySchema = new Schema(
  {
    targetUrl: String,
    status: Number,
    latencyMs: Number,
    error: String,
    responseSnippet: String,
    replayedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const capturedRequestSchema = new Schema(
  {
    binSlug: { type: String, required: true },
    // Per-bin sequence number; also used as the SSE event id for Last-Event-ID resume (M6).
    seq: { type: Number, required: true },
    method: { type: String, required: true },
    path: { type: String, default: '/' },
    fullUrl: String,
    query: { type: Schema.Types.Mixed, default: {} },
    // Lowercased header names.
    headers: { type: Schema.Types.Mixed, default: {} },
    contentType: String,
    // UTF-8 text, or base64 when isBinary is true.
    rawBody: { type: String, default: '' },
    isBinary: { type: Boolean, default: false },
    // Parsed JSON/form body, or null when the body could not be parsed.
    parsedBody: { type: Schema.Types.Mixed, default: null },
    sizeBytes: { type: Number, default: 0 },
    ip: String,
    userAgent: String,
    responseStatus: Number,
    responseLatencyMs: Number,
    // M15 Hold & Respond: true while a catcher connection is waiting for POST /api/requests/:id/respond.
    pending: { type: Boolean, default: false },
    pendingUntil: { type: Date, default: null },
    chaosTriggered: { type: Boolean, default: false },
    chaosReason: { type: String, enum: ['failFirstN', 'failRate', 'drop', null], default: null },
    signature: {
      checked: { type: Boolean, default: false },
      valid: { type: Boolean, default: null },
      reason: { type: String, default: null },
      scheme: { type: String, default: null },
    },
    actionResults: { type: [actionResultSchema], default: [] },
    replayHistory: { type: [replaySchema], default: [] },
    // True when the bin's redaction settings masked a header or body value at ingest (M10).
    redacted: { type: Boolean, default: false },
    tags: { type: [String], default: [] },
    // Free text from the bin owner (M10); searchable with ?q=.
    note: { type: String, maxlength: 1000, default: '' },
    pinned: { type: Boolean, default: false },
    receivedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, default: () => new Date(Date.now() + DEFAULT_TTL_MS) },
  },
  // Keep empty query/headers objects instead of dropping them, so clients always get an object.
  { minimize: false },
);

// Inbox listing: newest first within a bin.
capturedRequestSchema.index({ binSlug: 1, receivedAt: -1 });
// Uniqueness guards against two concurrent hits being given the same seq; also serves seq lookups.
capturedRequestSchema.index({ binSlug: 1, seq: 1 }, { unique: true });
capturedRequestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const CapturedRequest = mongoose.model('CapturedRequest', capturedRequestSchema);
