// Why: one editable row of the form builder: type, label, name, extras per type, required,
// reorder and remove. All edits go back through onChange(patch).
import { FIELD_TYPES, nameFromLabel } from '../../lib/formBuilder.js';

const input =
  'w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';

export default function FieldEditor({ field, index, count, error, onChange, onMove, onRemove }) {
  const id = (k) => `${field.id}-${k}`;
  const nameTouched = field.name !== nameFromLabel(field.label);

  function changeLabel(label) {
    // Keep the name in step with the label until the user edits the name themselves.
    onChange(nameTouched ? { label } : { label, name: nameFromLabel(label) });
  }

  return (
    <li
      className="rounded-lg border border-slate-200 bg-white p-3"
      aria-label={`Field ${index + 1}: ${field.label || field.type}`}
    >
      <div className="grid gap-2 sm:grid-cols-[8rem_1fr_1fr]">
        <label className="text-xs font-medium text-slate-600" htmlFor={id('type')}>
          Type
          <select
            id={id('type')}
            value={field.type}
            onChange={(e) => {
              const type = e.target.value;
              onChange({
                type,
                options:
                  type === 'select' && field.options.length === 0 ? ['Option 1'] : field.options,
              });
            }}
            className={`${input} mt-1`}
          >
            {FIELD_TYPES.map(([t, label]) => (
              <option key={t} value={t}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600" htmlFor={id('label')}>
          Label
          <input
            id={id('label')}
            value={field.label}
            maxLength={120}
            onChange={(e) => changeLabel(e.target.value)}
            className={`${input} mt-1`}
          />
        </label>
        <label className="text-xs font-medium text-slate-600" htmlFor={id('name')}>
          Name
          <input
            id={id('name')}
            value={field.name}
            maxLength={64}
            onChange={(e) => onChange({ name: e.target.value })}
            aria-invalid={Boolean(error)}
            className={`${input} mt-1 font-mono`}
          />
        </label>
      </div>

      {field.type === 'select' && (
        <label className="mt-2 block text-xs font-medium text-slate-600" htmlFor={id('options')}>
          Options (one per line)
          <textarea
            id={id('options')}
            rows={3}
            value={field.options.join('\n')}
            onChange={(e) => onChange({ options: e.target.value.split('\n').slice(0, 50) })}
            className={`${input} mt-1`}
          />
        </label>
      )}
      {field.type === 'hidden' ? (
        <label className="mt-2 block text-xs font-medium text-slate-600" htmlFor={id('value')}>
          Value
          <input
            id={id('value')}
            value={field.value}
            maxLength={500}
            onChange={(e) => onChange({ value: e.target.value })}
            className={`${input} mt-1`}
          />
        </label>
      ) : (
        field.type !== 'checkbox' &&
        field.type !== 'select' &&
        field.type !== 'date' && (
          <label className="mt-2 block text-xs font-medium text-slate-600" htmlFor={id('ph')}>
            Placeholder
            <input
              id={id('ph')}
              value={field.placeholder}
              maxLength={120}
              onChange={(e) => onChange({ placeholder: e.target.value })}
              className={`${input} mt-1`}
            />
          </label>
        )
      )}

      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {error}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        {field.type !== 'hidden' && (
          <label className="mr-auto flex items-center gap-1.5 text-slate-700">
            <input
              type="checkbox"
              checked={field.required}
              onChange={(e) => onChange({ required: e.target.checked })}
            />
            Required
          </label>
        )}
        <span className="ml-auto flex gap-1">
          <IconButton label="Move up" disabled={index === 0} onClick={() => onMove(-1)}>
            ↑
          </IconButton>
          <IconButton label="Move down" disabled={index === count - 1} onClick={() => onMove(1)}>
            ↓
          </IconButton>
          <IconButton label="Remove field" onClick={onRemove}>
            ✕
          </IconButton>
        </span>
      </div>
    </li>
  );
}

function IconButton({ label, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="rounded border border-slate-300 px-2 py-0.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
      {...props}
    >
      {children}
    </button>
  );
}
