// Why: server-side search over the whole history (the quick filter only sees loaded rows).
import { useState } from 'react';
import { EMPTY_FILTERS, SINCE_OPTIONS, validateFilters } from '../../lib/requestFilters.js';
import Button from '../common/Button.jsx';
import { Input, Select } from '../common/Field.jsx';

const METHODS = ['', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];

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
      className="space-y-2.5 border-b border-border bg-surface-2/70 p-3 text-sm"
    >
      <Input
        label="Search text"
        srOnlyLabel
        placeholder="Text in path, body, note or tags"
        value={values.q}
        onChange={(e) => set('q', e.target.value)}
        maxLength={100}
        className="py-1 text-xs"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Select
          label="Method"
          srOnlyLabel
          value={values.method}
          onChange={(e) => set('method', e.target.value)}
          wrapperClassName="w-28"
          className="py-1 text-xs"
        >
          {METHODS.map((m) => (
            <option key={m} value={m}>
              {m || 'Any method'}
            </option>
          ))}
        </Select>
        <Input
          label="Status"
          srOnlyLabel
          mono
          error={errors.status}
          placeholder="Status: 404, 5xx"
          value={values.status}
          onChange={(e) => set('status', e.target.value)}
          wrapperClassName="w-32"
          className="py-1 text-xs"
        />
        <Select
          label="Received"
          srOnlyLabel
          value={values.since}
          onChange={(e) => set('since', e.target.value)}
          wrapperClassName="w-28"
          className="py-1 text-xs"
        >
          {SINCE_OPTIONS.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </Select>
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted">
          <input
            type="checkbox"
            checked={values.pinned}
            onChange={(e) => set('pinned', e.target.checked)}
            className="accent-accent"
          />
          <span>Pinned only</span>
        </label>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm">
          Search
        </Button>
        <Button
          variant="secondary"
          size="sm"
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
