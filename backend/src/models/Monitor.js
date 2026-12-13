// Why: scheduled endpoint monitors for M16, tracking state transitions (unknown/up/down),
// locking against concurrent ticks, and bounded check history.
import mongoose from 'mongoose';

const { Schema } = mongoose;

const checkHistorySchema = new Schema(
  {
    checkedAt: { type: Date, required: true },
    state: { type: String, enum: ['up', 'down'], required: true },
    status: { type: Number, default: null },
    latencyMs: { type: Number, default: 0 },
    error: { type: String, default: null },
  },
  { _id: false },
);

const monitorSchema = new Schema(
  {
    binSlug: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    url: { type: String, required: true, maxlength: 2048 },
    method: { type: String, enum: ['GET', 'HEAD', 'POST'], default: 'GET' },
    intervalSeconds: { type: Number, min: 30, max: 86_400, default: 60 },
    timeoutMs: { type: Number, min: 1000, max: 15_000, default: 5000 },
    expectedStatus: { type: Number, min: 100, max: 599, default: null },
    keyword: { type: String, maxlength: 200, default: '' },
    enabled: { type: Boolean, default: true },
    state: { type: String, enum: ['unknown', 'up', 'down'], default: 'unknown' },
    nextCheckAt: { type: Date, default: Date.now },
    lastCheckedAt: { type: Date, default: null },
    lockedAt: { type: Date, default: null },
    notify: {
      enabled: { type: Boolean, default: false },
      provider: { type: String, enum: ['slack', 'discord', 'generic'], default: 'discord' },
      webhookUrl: { type: String, maxlength: 2048, default: '' },
    },
    history: { type: [checkHistorySchema], default: [] },
  },
  { timestamps: true },
);

monitorSchema.index({ enabled: 1, nextCheckAt: 1 });
monitorSchema.index({ binSlug: 1, createdAt: -1 });

export const Monitor = mongoose.model('Monitor', monitorSchema);
