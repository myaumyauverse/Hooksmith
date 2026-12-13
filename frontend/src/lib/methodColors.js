// Why: fixed semantic token colour per HTTP method across list, inspector, replay, and diff views.
const COLORS = {
  GET: 'bg-ok-bg text-ok border-ok-border',
  POST: 'bg-warn-bg text-warn border-warn-border',
  PUT: 'bg-info-bg text-info border-info-border',
  PATCH: 'bg-teal-bg text-teal border-teal-border',
  DELETE: 'bg-err-bg text-err border-err-border',
  OPTIONS: 'bg-surface-2 text-muted border-border',
  HEAD: 'bg-surface-2 text-muted border-border',
};

export const methodColor = (method) =>
  COLORS[String(method).toUpperCase()] ?? 'bg-surface-2 text-muted border-border';
