// Why: faint hairline square grid fading out smoothly via pure CSS (hero & empty/not-found states).
export default function GridBackdrop({ className = '', children }) {
  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div aria-hidden="true" className="hs-grid-bg pointer-events-none absolute inset-0" />
      <div className="relative">{children}</div>
    </div>
  );
}
