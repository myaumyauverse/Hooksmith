// Why: Postman-style key/value table for headers, query parameters, and form fields with copy actions.
import CopyText from '../common/CopyText.jsx';
import Table, { TableBody, TableHead, TableHeaderCell, TableRow } from '../common/Table.jsx';

const toText = (value) => (typeof value === 'string' ? value : JSON.stringify(value));

export default function HeadersTable({ data, emptyText = 'None' }) {
  const entries = Object.entries(data ?? {});
  if (entries.length === 0) return <p className="text-sm text-muted">{emptyText}</p>;

  return (
    <Table className="table-fixed">
      <TableHead>
        <TableRow>
          <TableHeaderCell className="w-1/3">Key</TableHeaderCell>
          <TableHeaderCell>Value</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {entries.map(([key, value]) => (
          <TableRow key={key} className="group align-top">
            <th
              scope="row"
              className="w-1/3 px-3 py-2 text-left font-mono text-[13px] font-normal break-all text-muted"
            >
              {key}
            </th>
            <td className="px-3 py-2 font-mono text-[13px] break-all whitespace-pre-wrap text-fg">
              {toText(value)}
              <CopyText text={toText(value)} label={key} />
            </td>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
