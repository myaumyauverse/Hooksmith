// Why: a Bin is one webhook endpoint (/hook/:slug) plus everything that controls how it responds,
// fails, retains, redacts and automates. Owners prove control with a manage token; only its SHA-256
// hash is stored. (`listenSeconds` configures M15 Hold & Respond.)
import mongoose from 'mongoose';

const { Schema } = mongoose;

const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const headerSchema = new Schema(
  { key: { type: String, required: true }, value: { type: String, default: '' } },
  { _id: false },
);

const responseSchema = new Schema(
  {
    // 1xx excluded: they are interim responses, not something a webhook sender can receive as final.
    status: { type: Number, min: 200, max: 599, default: 200 },
    headers: {
      type: [headerSchema],
      default: [],
      validate: [(v) => v.length <= 20, 'at most 20 response headers'],
    },
    contentType: { type: String, default: 'application/json' },
    body: { type: String, maxlength: 100 * 1024, default: '{"ok":true}' },
    templating: { type: Boolean, default: false },
    delayMs: { type: Number, min: 0, max: 30_000, default: 0 },
    jitterPct: { type: Number, min: 0, max: 50, default: 0 },
    listenSeconds: { type: Number, min: 0, max: 30, default: 0 },
    cors: { type: Boolean, default: true },
  },
  { _id: false },
);

const chaosSchema = new Schema(
  {
    failRatePct: { type: Number, min: 0, max: 100, default: 0 },
    failStatus: { type: Number, min: 400, max: 599, default: 503 },
    failFirstN: { type: Number, min: 0, max: 50, default: 0 },
    dropConnection: { type: Boolean, default: false },
    // Hits since the chaos settings were last saved (reset to 0 on save, $inc per hit). failFirstN
    // counts from here, not from requestCount, so "fail the first 2" works on a bin with history.
    hits: { type: Number, default: 0 },
  },
  { _id: false },
);

const retentionSchema = new Schema(
  {
    maxRequests: { type: Number, min: 10, max: 5000, default: 1000 },
    expiry: { type: String, enum: ['1h', '1d', '7d', '30d', 'never'], default: '7d' },
  },
  { _id: false },
);

const redactionSchema = new Schema(
  {
    headers: { type: [String], default: [] },
    bodyPaths: { type: [String], default: [] },
  },
  { _id: false },
);

const signatureSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    // Write-only: never returned by the API (toPublicBin reports hasSecret instead).
    secret: { type: String, default: '' },
    scheme: { type: String, enum: ['auto', 'github', 'stripe', 'generic'], default: 'auto' },
    header: { type: String, default: '' },
    algo: { type: String, enum: ['sha1', 'sha256', 'sha512'], default: 'sha256' },
    encoding: { type: String, enum: ['hex', 'base64'], default: 'hex' },
    prefix: { type: String, default: '' },
  },
  { _id: false },
);

const conditionSchema = new Schema(
  {
    path: { type: String, required: true, trim: true },
    op: {
      type: String,
      required: true,
      enum: ['eq', 'neq', 'contains', 'startsWith', 'exists', 'gt', 'lt', 'in'],
    },
    value: { type: Schema.Types.Mixed, default: '' },
  },
  { _id: false },
);

const actionSchema = new Schema(
  {
    type: {
      type: String,
      required: true,
      enum: ['respond', 'forward', 'http_request', 'notify'],
    },
    // respond
    status: { type: Number, min: 200, max: 599 },
    headers: { type: [headerSchema], default: undefined },
    contentType: { type: String },
    body: { type: String },
    // forward
    targetUrl: { type: String },
    // http_request
    url: { type: String },
    method: { type: String },
    // notify
    provider: { type: String, enum: ['slack', 'discord', 'generic'] },
    webhookUrl: { type: String },
    message: { type: String },
  },
  { _id: false },
);

const ruleQueueSchema = new Schema(
  {
    concurrency: { type: Number, min: 1, max: 5, default: 1 },
    ratePerMin: { type: Number, min: 1, max: 600, default: 60 },
    maxRetries: { type: Number, min: 0, max: 8, default: 3 },
  },
  { _id: false },
);

const ruleSchema = new Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    enabled: { type: Boolean, default: true },
    match: { type: String, enum: ['all', 'any'], default: 'all' },
    conditions: { type: [conditionSchema], default: [] },
    actions: { type: [actionSchema], default: [] },
    queue: { type: ruleQueueSchema, default: () => ({}) },
  },
  { _id: false },
);

const binSchema = new Schema(
  {
    // Random 8-hex id, or the custom alias when one was chosen (aliases are stored as the slug).
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    manageTokenHash: { type: String, required: true, select: false },
    name: { type: String, trim: true, maxlength: 100 },
    response: { type: responseSchema, default: () => ({}) },
    chaos: { type: chaosSchema, default: () => ({}) },
    retention: { type: retentionSchema, default: () => ({}) },
    redaction: { type: redactionSchema, default: () => ({}) },
    signature: { type: signatureSchema, default: () => ({}) },
    rules: {
      type: [ruleSchema],
      default: [],
      validate: [(v) => v.length <= 10, 'at most 10 rules per bin'],
    },
    // Per-bin variables ({{vars.name}}); write-only over the public API.
    vars: { type: Map, of: String, default: () => new Map() },
    // Incremented atomically per hit; also the source of CapturedRequest.seq and chaos.failFirstN.
    requestCount: { type: Number, default: 0 },
    // null = never expires (retention.expiry 'never'); a TTL index ignores documents without a date.
    expiresAt: { type: Date, default: () => new Date(Date.now() + DEFAULT_TTL_MS) },
  },
  { timestamps: true },
);

// MongoDB deletes the bin once expiresAt passes (the background sweep runs about once a minute).
binSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Bin = mongoose.model('Bin', binSchema);
