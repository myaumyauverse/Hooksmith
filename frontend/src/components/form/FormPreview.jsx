// Why: the live preview, built as React elements from the same field model as the HTML output.
// React escapes every value, and the HTML string is never injected. Submitting it sends a real
// urlencoded POST to the bin, so the result shows up in the inbox like a pasted form's would.
import { useState } from 'react';

// Inline colours, not Tailwind palette classes: the app's dark mode remaps the palette, but the
// preview must look like the pasted form, whatever theme the app is in. Same values as THEME_CSS.
const THEME = {
  plain: {
    box: { padding: '0.25rem', color: '#0f172a', background: '#fff' },
    field: { border: '1px solid #94a3b8', background: '#fff', color: '#0f172a' },
    button: { border: '1px solid #64748b', background: '#f1f5f9', color: '#0f172a' },
  },
  card: {
    box: {
      padding: '1.5rem',
      borderRadius: '0.75rem',
      background: '#fff',
      color: '#0f172a',
      boxShadow: '0 10px 30px rgba(15,23,42,.12)',
    },
    field: {
      border: '1px solid #cbd5e1',
      borderRadius: '0.5rem',
      background: '#fff',
      color: '#0f172a',
    },
    button: {
      border: 0,
      borderRadius: '0.5rem',
      background: '#4f46e5',
      color: '#fff',
      fontWeight: 600,
    },
  },
  dark: {
    box: { padding: '1.5rem', borderRadius: '0.75rem', background: '#0f172a', color: '#e2e8f0' },
    field: {
      border: '1px solid #334155',
      borderRadius: '0.5rem',
      background: '#1e293b',
      color: '#e2e8f0',
    },
    button: {
      border: 0,
      borderRadius: '0.5rem',
      background: '#818cf8',
      color: '#0f172a',
      fontWeight: 600,
    },
  },
};

export default function FormPreview({ fields, theme, submitLabel, onSubmit, disabled }) {
  const t = THEME[theme] ?? THEME.card;
  const [busy, setBusy] = useState(false);
  const control = 'mt-1 block w-full px-2.5 py-1.5 text-sm font-normal';

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit([...new FormData(e.currentTarget).entries()]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form aria-label="Form preview" onSubmit={handleSubmit} className="max-w-md" style={t.box}>
      {fields.map((f) => {
        if (f.type === 'hidden')
          return <input key={f.id} type="hidden" name={f.name} value={f.value} />;
        if (f.type === 'checkbox') {
          return (
            <label key={f.id} className="mb-4 flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" name={f.name} value="yes" required={f.required} />
              {f.label}
            </label>
          );
        }
        return (
          <label key={f.id} className="mb-4 block text-sm font-semibold">
            {f.label}
            {f.type === 'textarea' ? (
              <textarea
                name={f.name}
                rows={4}
                placeholder={f.placeholder}
                required={f.required}
                className={control}
                style={t.field}
              />
            ) : f.type === 'select' ? (
              <select name={f.name} required={f.required} className={control} style={t.field}>
                {f.options
                  .filter((o) => o.trim())
                  .map((o, i) => (
                    <option key={`${i}-${o}`} value={o}>
                      {o}
                    </option>
                  ))}
              </select>
            ) : (
              <input
                type={f.type}
                name={f.name}
                placeholder={f.placeholder}
                required={f.required}
                className={control}
                style={t.field}
              />
            )}
          </label>
        );
      })}
      <button
        type="submit"
        disabled={disabled || busy}
        className="px-4 py-2 text-sm disabled:opacity-50"
        style={t.button}
      >
        {busy ? 'Sending…' : submitLabel}
      </button>
    </form>
  );
}
