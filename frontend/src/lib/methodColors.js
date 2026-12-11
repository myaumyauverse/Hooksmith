// Why: one colour per HTTP method so the eye can scan the inbox; unknown methods fall back to grey.
const COLORS = {
  GET: 'bg-sky-100 text-sky-800',
  POST: 'bg-emerald-100 text-emerald-800',
  PUT: 'bg-amber-100 text-amber-800',
  PATCH: 'bg-violet-100 text-violet-800',
  DELETE: 'bg-red-100 text-red-800',
  OPTIONS: 'bg-slate-200 text-slate-700',
  HEAD: 'bg-slate-200 text-slate-700',
};

export const methodColor = (method) =>
  COLORS[String(method).toUpperCase()] ?? 'bg-slate-100 text-slate-700';
