// Why: server-side search over the whole history (the quick filter only sees loaded rows).
import { useState } from 'react';
import { EMPTY_FILTERS, SINCE_OPTIONS, validateFilters } from '../../lib/requestFilters.js';
import Button from '../common/Button.jsx';

const METHODS = ['', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];
const input =
  'rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-indigo-500 focus:outline-none';

export default function SearchPanel({ initial = EMPTY_FILTERS, onApply, onClear }) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const set = (k, v) => {
    setValues((s) => ({ ...s, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  function submit(e) {
    e.preventDefault();
    const found = validateFilters(values);
    setErrors(found);
    if (Object.keys(found).length === 0) onApply({ ...values });
  }

  return (
    <form
      role="search"
      aria-label="Search all requests"
      onSubmit={submit}
      className="space-y-2 border-b border-slate-200 bg-slate-50 p-2 text-sm"
    >
      <input
        aria-label="Search text"
        placeholder="Text in path, body, note or tags"
        value={values.q}
        onChange={(e) => set('q', e.target.value)}
        maxLength={100}
        className={`${input} w-full`}
      />
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Method"
          value={values.method}
          onChange={(e) => set('method', e.target.value)}
          className={input}
        >
          {METHODS.map((m) => (
            <option key={m} value={m}>
              {m || 'Any method'}
            </option>
          ))}
        </select>
        <input
          aria-label="Status"
          aria-invalid={Boolean(errors.status)}
          placeholder="Status: 404, 5xx"
          value={values.status}
          onChange={(e) => set('status', e.target.value)}
          className={`${input} w-32`}
        />
        <select
          aria-label="Received"
          value={values.since}
          onChange={(e) => set('since', e.target.value)}
          className={input}
        >
          {SINCE_OPTIONS.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-xs text-slate-600">
          <input
            type="checkbox"
            checked={values.pinned}
            onChange={(e) => set('pinned', e.target.checked)}
          />
          Pinned only
        </label>
      </div>
      {errors.status && <p className="text-xs text-red-600">{errors.status}</p>}
      <div className="flex gap-2">
        <Button type="submit" className="py-1 text-xs">
          Search
        </Button>
        <Button
          variant="secondary"
          className="py-1 text-xs"
          onClick={() => {
            setValues(EMPTY_FILTERS);
            onClear();
          }}
        >
          Clear
        </Button>
      </div>
    </form>
  );
}
