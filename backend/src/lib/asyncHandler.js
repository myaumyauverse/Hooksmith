// Why: Express 4 does not catch rejected promises from async handlers. Without this wrapper a thrown
// error in an async controller becomes an unhandled rejection and the request hangs.
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
