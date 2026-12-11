export default function Badge({ className = '', children }) {
  return (
    <span
      className={`inline-block rounded px-1.5 py-0.5 font-mono text-xs font-semibold ${className}`}
    >
      {children}
    </span>
  );
}
