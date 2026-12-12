// Why: bins have no accounts; the X-Manage-Token header (returned once at creation) proves ownership
// for destructive or config-changing routes. On success the bin document is left in res.locals.bin.
// Routes on one captured request (/api/requests/:id/...) check the token of the bin it belongs to.
import { Bin } from '../models/Bin.js';
import { CapturedRequest } from '../models/CapturedRequest.js';
import { Job } from '../models/Job.js';
import { AppError } from '../lib/AppError.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { verifyManageToken } from '../lib/manageToken.js';

function readToken(req) {
  const token = req.get('x-manage-token');
  if (!token) throw new AppError(401, 'MANAGE_TOKEN_REQUIRED', 'X-Manage-Token header is required');
  return token;
}

async function authorizeBin(slug, token) {
  const bin = await Bin.findOne({ slug: String(slug).toLowerCase() }).select('+manageTokenHash');
  if (!bin) throw new AppError(404, 'BIN_NOT_FOUND', `Bin "${slug}" not found`);
  if (!verifyManageToken(token, bin.manageTokenHash)) {
    throw new AppError(403, 'INVALID_MANAGE_TOKEN', 'Manage token does not match this bin');
  }
  return bin;
}

export const requireManageToken = asyncHandler(async (req, res, next) => {
  const token = readToken(req);
  res.locals.bin = await authorizeBin(req.params.slug, token);
  next();
});

/** For /requests/:id routes: loads the request (lean) into res.locals.capturedRequest. */
export const requireRequestManageToken = asyncHandler(async (req, res, next) => {
  const token = readToken(req);
  const captured = await CapturedRequest.findById(req.params.id).lean();
  if (!captured) throw new AppError(404, 'REQUEST_NOT_FOUND', 'Request not found');
  res.locals.bin = await authorizeBin(captured.binSlug, token);
  res.locals.capturedRequest = captured;
  next();
});

/** For /jobs/:id routes: loads the job (lean) into res.locals.job. */
export const requireJobManageToken = asyncHandler(async (req, res, next) => {
  const token = readToken(req);
  const job = await Job.findById(req.params.id).lean();
  if (!job) throw new AppError(404, 'JOB_NOT_FOUND', 'Job not found');
  res.locals.bin = await authorizeBin(job.binSlug, token);
  res.locals.job = job;
  next();
});
