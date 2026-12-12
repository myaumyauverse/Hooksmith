// Why: key/value table used for headers, query params and form fields. Values that are arrays or
// objects (repeated query keys, nested form fields) are shown as JSON text. Each value is copyable.
import CopyText from '../common/CopyText.jsx';

const toText = (value) => (typeof value === 'string' ? value : JSON.stringify(value));

export default function HeadersTable({ data, emptyText = 'None' }) {
  const entries = Object.entries(data ?? {});
  if (entries.length === 0) return <p className="text-sm text-slate-500">{emptyText}</p>;

  return (
    <table className="w-full table-fixed border-collapse text-sm">
      <tbody>
        {entries.map(([key, value]) => (
          <tr key={key} className="group border-b border-slate-100 align-top dark:border-slate-800">
            <th
              scope="row"
              className="w-1/3 py-1.5 pr-4 text-left font-mono font-normal break-all text-slate-500"
            >
              {key}
            </th>
            <td className="py-1.5 font-mono break-all whitespace-pre-wrap">
              {toText(value)}
              <CopyText text={toText(value)} label={key} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
