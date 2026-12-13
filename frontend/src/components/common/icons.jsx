// Why: single local library of crisp 16px inline SVG icons (1.5px stroke) + Hooksmith mark.
// Avoids external icon pack dependencies while keeping stroke weight consistent everywhere.

function Svg({ className = '', size = 16, children, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      {...props}
    >
      {children}
    </svg>
  );
}

/** Monochrome geometric anvil-and-hook mark for Hooksmith. */
export function BrandMark({ className = '', size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect
        x="1.5"
        y="1.5"
        width="17"
        height="17"
        rx="3"
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />
      <path
        d="M6 6.5h5.5a2.5 2.5 0 0 1 0 5H9v2.25a1.25 1.25 0 0 1-2.5 0"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="13.5" cy="13.5" r="1.25" fill="currentColor" />
    </svg>
  );
}

export function ChevronRightIcon(props) {
  return (
    <Svg {...props}>
      <path d="M6 3.5L10.5 8 6 12.5" />
    </Svg>
  );
}

export function ChevronLeftIcon(props) {
  return (
    <Svg {...props}>
      <path d="M10 3.5L5.5 8 10 12.5" />
    </Svg>
  );
}

export function ChevronDownIcon(props) {
  return (
    <Svg {...props}>
      <path d="M3.5 6L8 10.5 12.5 6" />
    </Svg>
  );
}

export function CopyIcon(props) {
  return (
    <Svg {...props}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
      <path d="M3 10.5H2.5a1 1 0 0 1-1-1V2.5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1V3" />
    </Svg>
  );
}

export function CheckIcon(props) {
  return (
    <Svg {...props}>
      <path d="M3 8.5l3.25 3.25L13 4.5" />
    </Svg>
  );
}

export function SearchIcon(props) {
  return (
    <Svg {...props}>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L14 14" />
    </Svg>
  );
}

export function TerminalIcon(props) {
  return (
    <Svg {...props}>
      <rect x="1.5" y="2.5" width="13" height="11" rx="1" />
      <path d="M4.5 6l2.5 2-2.5 2" />
      <path d="M8.5 10h3" />
    </Svg>
  );
}

export function SendIcon(props) {
  return (
    <Svg {...props}>
      <path d="M14 2L7 9" />
      <path d="M14 2l-4.5 12-2.5-5-5-2.5L14 2z" />
    </Svg>
  );
}

export function TrashIcon(props) {
  return (
    <Svg {...props}>
      <path d="M2.5 4h11" />
      <path d="M6 4V2.5h4V4" />
      <path d="M4 4l.75 9.5h6.5L12 4" />
    </Svg>
  );
}

export function ShareIcon(props) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="3.5" r="1.75" />
      <circle cx="4" cy="8" r="1.75" />
      <circle cx="12" cy="12.5" r="1.75" />
      <path d="M5.5 7.1l5-2.7" />
      <path d="M5.5 8.9l5 2.7" />
    </Svg>
  );
}

export function SlidersIcon(props) {
  return (
    <Svg {...props}>
      <path d="M2.5 4h11" />
      <path d="M2.5 8h11" />
      <path d="M2.5 12h11" />
      <circle cx="5.5" cy="4" r="1.25" fill="var(--color-surface)" />
      <circle cx="10.5" cy="8" r="1.25" fill="var(--color-surface)" />
      <circle cx="6.5" cy="12" r="1.25" fill="var(--color-surface)" />
    </Svg>
  );
}

export function ShieldIcon(props) {
  return (
    <Svg {...props}>
      <path d="M8 1.5l5.5 2v4c0 3.3-2.3 5.9-5.5 7-3.2-1.1-5.5-3.7-5.5-7v-4l5.5-2z" />
    </Svg>
  );
}

export function DiffIcon(props) {
  return (
    <Svg {...props}>
      <rect x="2" y="2.5" width="5" height="11" rx="1" />
      <rect x="9" y="2.5" width="5" height="11" rx="1" />
      <path d="M3.5 6h2" />
      <path d="M10.5 6h2" />
      <path d="M11.5 5v2" />
    </Svg>
  );
}

export function ActivityIcon(props) {
  return (
    <Svg {...props}>
      <path d="M1.5 8h3l2-5 3 10 2-5h3" />
    </Svg>
  );
}

export function ClockIcon(props) {
  return (
    <Svg {...props}>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5V8l2.5 1.5" />
    </Svg>
  );
}

export function ArchiveIcon(props) {
  return (
    <Svg {...props}>
      <rect x="2" y="2.5" width="12" height="3" rx="0.5" />
      <path d="M3 5.5v8h10v-8" />
      <path d="M6.5 8.5h3" />
    </Svg>
  );
}

export function ForwardIcon(props) {
  return (
    <Svg {...props}>
      <path d="M9.5 3.5L14 8l-4.5 4.5" />
      <path d="M2 8h12" />
    </Svg>
  );
}

export function MenuIcon(props) {
  return (
    <Svg {...props}>
      <path d="M2.5 4.5h11" />
      <path d="M2.5 8h11" />
      <path d="M2.5 11.5h11" />
    </Svg>
  );
}

export function CloseIcon(props) {
  return (
    <Svg {...props}>
      <path d="M3.5 3.5l9 9" />
      <path d="M12.5 3.5l-9 9" />
    </Svg>
  );
}

export function SunIcon(props) {
  return (
    <Svg {...props}>
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1.5v1.25M8 13.25V14.5M1.5 8h1.25M13.25 8H14.5M3.4 3.4l.9.9M11.7 11.7l.9.9M12.6 3.4l-.9.9M4.3 11.7l-.9.9" />
    </Svg>
  );
}

export function MoonIcon(props) {
  return (
    <Svg {...props}>
      <path d="M12.5 9.8A5.25 5.25 0 0 1 6.2 3.5a5.25 5.25 0 1 0 6.3 6.3z" />
    </Svg>
  );
}

export function AlertIcon(props) {
  return (
    <Svg {...props}>
      <path d="M8 2L14 13H2L8 2z" />
      <path d="M8 6.5v3" />
      <path d="M8 11.25v.25" />
    </Svg>
  );
}

export function ExternalLinkIcon(props) {
  return (
    <Svg {...props}>
      <path d="M9.5 2.5h4v4" />
      <path d="M7.5 8.5l6-6" />
      <path d="M12.5 9.5v4h-10v-10h4" />
    </Svg>
  );
}

export function PlusIcon(props) {
  return (
    <Svg {...props}>
      <path d="M8 3v10" />
      <path d="M3 8h10" />
    </Svg>
  );
}

export function SidebarIcon(props) {
  return (
    <Svg {...props}>
      <rect x="2" y="2.5" width="12" height="11" rx="1" />
      <path d="M6 2.5v11" />
    </Svg>
  );
}

export function CompassIcon(props) {
  return (
    <Svg {...props}>
      <circle cx="8" cy="8" r="6" />
      <polygon points="10.2 5.8 8.9 8.9 5.8 10.2 7.1 7.1" />
    </Svg>
  );
}

/** Monochrome inline glyph tiles for supported webhook senders (landing strip & signature badges). */
export function SenderGlyph({ name, className = '' }) {
  switch (String(name).toLowerCase()) {
    case 'stripe':
      return (
        <Svg className={className}>
          <path d="M10.5 5.2c0-.9-.7-1.4-2-1.4-1.6 0-2.6.8-2.6 1.9 0 2.2 4.8 1.4 4.8 4 0 1.4-1.2 2.4-3.1 2.4-1.4 0-2.5-.4-3.1-.9" />
        </Svg>
      );
    case 'github':
      return (
        <Svg className={className}>
          <path d="M8 2a6 6 0 0 0-1.9 11.7c.3.05.4-.13.4-.28v-1c-1.67.36-2.02-.8-2.02-.8-.27-.7-.67-.88-.67-.88-.55-.37.04-.37.04-.37.6.04.93.62.93.62.54.92 1.41.66 1.75.5.05-.39.21-.66.38-.81-1.33-.15-2.73-.67-2.73-2.97 0-.66.23-1.2.62-1.62-.06-.15-.27-.77.06-1.6 0 0 .51-.16 1.66.62a5.8 5.8 0 0 1 3 0c1.15-.78 1.66-.62 1.66-.62.33.83.12 1.45.06 1.6.39.42.62.96.62 1.62 0 2.31-1.41 2.82-2.75 2.97.22.19.41.55.41 1.12v1.66c0 .16.11.34.41.28A6 6 0 0 0 8 2z" />
        </Svg>
      );
    case 'razorpay':
      return (
        <Svg className={className}>
          <path d="M5 13.5l2.5-11 4.5 2-2.5 5.5H6" />
          <path d="M9.5 13.5l2-4.5" />
        </Svg>
      );
    case 'shopify':
      return (
        <Svg className={className}>
          <path d="M4 5l.8-2.2h6.4L12 5l1 8.5H3L4 5z" />
          <path d="M6 5a2 2 0 0 1 4 0" />
        </Svg>
      );
    case 'slack':
      return (
        <Svg className={className}>
          <path d="M5.5 2.5v11M10.5 2.5v11M2.5 5.5h11M2.5 10.5h11" />
        </Svg>
      );
    case 'discord':
      return (
        <Svg className={className}>
          <rect x="2" y="3.5" width="12" height="8.5" rx="2" />
          <circle cx="5.75" cy="7.75" r="0.85" fill="currentColor" />
          <circle cx="10.25" cy="7.75" r="0.85" fill="currentColor" />
        </Svg>
      );
    case 'curl':
    default:
      return <TerminalIcon className={className} />;
  }
}
