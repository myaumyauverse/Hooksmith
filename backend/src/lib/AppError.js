// Why: a single error type that carries an HTTP status and a stable machine-readable code,
// so services can fail with intent and the central errorHandler can shape every response the same way.
export class AppError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}
