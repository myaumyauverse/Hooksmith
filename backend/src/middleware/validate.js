// Why: controllers should receive already-validated, already-coerced input. This runs zod schemas
// for body/query/params and replaces them with the parsed values; failures go to errorHandler as 400s.
export const validate = (schemas) => (req, res, next) => {
  try {
    for (const key of ['params', 'query', 'body']) {
      if (schemas[key]) req[key] = schemas[key].parse(req[key]);
    }
    next();
  } catch (err) {
    next(err);
  }
};
