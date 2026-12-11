// Why: bins have no accounts; the X-Manage-Token header (returned once at creation) proves ownership
// for destructive or config-changing routes. On success the bin document is left in res.locals.bin.
import { Bin } from '../models/Bin.js';
import { AppError } from '../lib/AppError.js';
import { asyncHandler } from '../lib/asyncHandler.js';
import { verifyManageToken } from '../lib/manageToken.js';

export const requireManageToken = asyncHandler(async (req, res, next) => {
  const token = req.get('x-manage-token');
  if (!token) throw new AppError(401, 'MANAGE_TOKEN_REQUIRED', 'X-Manage-Token header is required');

  const bin = await Bin.findOne({ slug: String(req.params.slug).toLowerCase() }).select(
    '+manageTokenHash',
  );
  if (!bin) throw new AppError(404, 'BIN_NOT_FOUND', `Bin "${req.params.slug}" not found`);
  if (!verifyManageToken(token, bin.manageTokenHash)) {
    throw new AppError(403, 'INVALID_MANAGE_TOKEN', 'Manage token does not match this bin');
  }

  res.locals.bin = bin;
  next();
});
