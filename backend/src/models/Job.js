// Why: durable MongoDB job queue document for M11 async rule actions (forward, http_request, notify).
// Atomic findOneAndUpdate claims prevent two workers from running the same job, and the unique
// compound index guarantees idempotent enqueueing per capture (with rerunKey for manual reruns).
import mongoose from 'mongoose';

const { Schema } = mongoose;

const jobSchema = new Schema(
  {
    binSlug: { type: String, required: true, trim: true, lowercase: true },
    requestId: { type: Schema.Types.ObjectId, ref: 'CapturedRequest', required: true },
    ruleId: { type: String, required: true },
    ruleName: { type: String, default: '' },
    actionIndex: { type: Number, required: true },
    // Empty string for capture-time enqueue; unique id per manual rerun.
    rerunKey: { type: String, default: '' },
    action: { type: Schema.Types.Mixed, required: true },
    queue: {
      concurrency: { type: Number, default: 1 },
      ratePerMin: { type: Number, default: 60 },
    },
    status: {
      type: String,
      enum: ['pending', 'running', 'done', 'failed', 'dead'],
      default: 'pending',
    },
    attempts: { type: Number, default: 0 },
    maxRetries: { type: Number, default: 3 },
    nextRunAt: { type: Date, default: Date.now },
    lockedAt: { type: Date, default: null },
    lastError: { type: String, default: null },
    result: { type: Schema.Types.Mixed, default: null },
    // Set when the job finishes (done or dead); the TTL index then removes it. Null while active.
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true },
);

jobSchema.index({ requestId: 1, ruleId: 1, actionIndex: 1, rerunKey: 1 }, { unique: true });
jobSchema.index({ status: 1, nextRunAt: 1 });
jobSchema.index({ status: 1, lockedAt: 1 });
jobSchema.index({ binSlug: 1, createdAt: -1 });
jobSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Job = mongoose.model('Job', jobSchema);
