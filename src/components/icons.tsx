const ICONS = {
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  x: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  swap: <path d="M4 8h13l-3-3M20 16H7l3 3" />,
  pin: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0113 0C18.5 15.4 12 21 12 21z" />
      <circle cx="12" cy="10.5" r="2.2" />
    </>
  ),
  bell: <path d="M6 16.5V11a6 6 0 1112 0v5.5l1.5 2h-15l1.5-2zM10 20.8a2 2 0 004 0" />,
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  home: <path d="M4 11l8-6.5 8 6.5V20h-5.5v-5h-5v5H4z" />,
  users: (
    <>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M16 5.8a3 3 0 010 5.6M17.5 14.8c1.7.6 2.7 2.2 3 4.7" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
    </>
  ),
  book: <path d="M5 4.5h10.5a3 3 0 013 3v12H8a3 3 0 01-3-3zM5 16.5a3 3 0 013-3h10.5" />,
  megaphone: <path d="M4 10v4h3l8 4.5v-13L7 10H4zM18 9.5a3.5 3.5 0 010 5M7.5 14.5l1.5 5h2.5" />,
  chart: <path d="M4.5 19.5h15M7.5 16v-5M12 16V6.5M16.5 16V8" />,
  sliders: (
    <>
      <path d="M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9" />
      <circle cx="15" cy="7.5" r="2" />
      <circle cx="9" cy="16.5" r="2" />
    </>
  ),
  history: <path d="M4.5 12a7.5 7.5 0 107.5-7.5c-2.4 0-4.5 1.1-5.9 2.9M4.5 4.5V8H8M12 8v4.2l2.8 1.8" />,
  logout: (
    <path d="M10 4.5H6A1.5 1.5 0 004.5 6v12A1.5 1.5 0 006 19.5h4M14.5 8l4 4-4 4M18.5 12h-9" />
  ),
  alert: <path d="M12 4.5l8.5 14.5h-17zM12 10v4M12 16.6v.4" />,
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  arrow: <path d="M5 12h14M13.5 6.5L19 12l-5.5 5.5" />,
  left: <path d="M14.5 6l-6 6 6 6" />,
  right: <path d="M9.5 6l6 6-6 6" />,
  download: <path d="M12 4.5v10M7.5 10.5L12 15l4.5-4.5M5 19.5h14" />,
};

export type IconName = keyof typeof ICONS;

export function Icon({ name, className = "size-4" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      // Always sized: a caller that only passes a colour still gets the default 16px.
      className={`shrink-0 ${/(^|\s)size-/.test(className) ? "" : "size-4"} ${className}`}
    >
      {ICONS[name]}
    </svg>
  );
}

export function Logo({ onBoard = false, className = "" }: { onBoard?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill={onBoard ? "#eef0e6" : "#0f2a22"} />
        <path
          d="M8.5 16.5l5 5L23.5 11"
          fill="none"
          stroke={onBoard ? "#0f2a22" : "#eef0e6"}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="24.5" cy="7.5" r="3.5" fill="#f4c542" />
      </svg>
      <span className="font-display text-lg font-semibold tracking-tight">SmartLecture</span>
    </span>
  );
}
