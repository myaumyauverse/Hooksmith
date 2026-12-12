// Why: the form builder's state (fields, theme, submit label) and its edits. Everything the page
// shows, the preview and the HTML output, is derived from this one model.
import { useCallback, useMemo, useState } from 'react';
import {
  DEFAULT_FIELDS,
  MAX_FIELDS,
  buildFormHtml,
  newField,
  validateForm,
} from '../lib/formBuilder.js';

export function useFormBuilder(action) {
  const [fields, setFields] = useState(DEFAULT_FIELDS);
  const [theme, setTheme] = useState('card');
  const [submitLabel, setSubmitLabel] = useState('Send');

  const add = useCallback(
    (type) => setFields((fs) => (fs.length >= MAX_FIELDS ? fs : [...fs, newField(type)])),
    [],
  );
  const update = useCallback(
    (id, patch) => setFields((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f))),
    [],
  );
  const remove = useCallback((id) => setFields((fs) => fs.filter((f) => f.id !== id)), []);
  const move = useCallback(
    (id, delta) =>
      setFields((fs) => {
        const i = fs.findIndex((f) => f.id === id);
        const j = i + delta;
        if (i < 0 || j < 0 || j >= fs.length) return fs;
        const next = [...fs];
        [next[i], next[j]] = [next[j], next[i]];
        return next;
      }),
    [],
  );

  const errors = useMemo(() => validateForm(fields), [fields]);
  const valid = Object.keys(errors).length === 0;
  const html = useMemo(
    () => buildFormHtml({ action, fields, theme, submitLabel }),
    [action, fields, theme, submitLabel],
  );

  return {
    fields,
    theme,
    setTheme,
    submitLabel,
    setSubmitLabel,
    add,
    update,
    remove,
    move,
    errors,
    valid,
    html,
    full: fields.length >= MAX_FIELDS,
  };
}
