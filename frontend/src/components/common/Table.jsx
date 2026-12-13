// Why: Render/Postman-inspired data & key/value table with mono uppercase column heads and hairline rows.
export default function Table({ className = '', containerClassName = '', children, ...props }) {
  return (
    <div
      className={`w-full overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-surface ${containerClassName}`}
    >
      <table className={`w-full border-collapse text-left text-sm ${className}`} {...props}>
        {children}
      </table>
    </div>
  );
}

export function TableHead({ className = '', children, ...props }) {
  return (
    <thead className={`border-b border-border bg-surface-2/70 ${className}`} {...props}>
      {children}
    </thead>
  );
}

export function TableBody({ className = '', children, ...props }) {
  return (
    <tbody className={`divide-y divide-border ${className}`} {...props}>
      {children}
    </tbody>
  );
}

export function TableRow({ className = '', interactive = false, children, ...props }) {
  return (
    <tr
      className={`${interactive ? 'transition-colors duration-150 hover:bg-surface-2/70' : ''} ${className}`}
      {...props}
    >
      {children}
    </tr>
  );
}

export function TableHeaderCell({ className = '', children, ...props }) {
  return (
    <th
      scope="col"
      className={`px-3 py-2 font-mono text-xs font-semibold tracking-wider text-muted uppercase ${className}`}
      {...props}
    >
      {children}
    </th>
  );
}

export function TableCell({ mono = false, className = '', children, ...props }) {
  return (
    <td
      className={`px-3 py-2 text-fg ${mono ? 'font-mono text-[13px]' : ''} ${className}`}
      {...props}
    >
      {children}
    </td>
  );
}
