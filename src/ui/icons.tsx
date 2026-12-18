const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

export const SunIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
)

export const CameraIcon = () => (
  <svg {...base}>
    <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
)

export const BookIcon = () => (
  <svg {...base}>
    <path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4z" />
    <path d="M9 9h6M9 13h4" />
  </svg>
)

export const GearIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
)

export const LeafIcon = () => (
  <svg {...base}>
    <path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z" />
    <path d="M5 19l7-7" />
  </svg>
)

/* 1I-A: small line icons for summary tiles (decorative; labels always carry the meaning). */
export const FlameIcon = () => (
  <svg {...base}>
    <path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2-5.5 1 1 1.5 2 1.5 3 1.5-1.5 2-4 1.5-7.5z" />
  </svg>
)

export const DropIcon = () => (
  <svg {...base}>
    <path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z" />
  </svg>
)

export const GrainIcon = () => (
  <svg {...base}>
    <path d="M12 21V8" />
    <path d="M12 8c-2-1-3-3-2.5-5 2 .5 3 2.5 2.5 5zM12 8c2-1 3-3 2.5-5-2 .5-3 2.5-2.5 5z" />
    <path d="M12 13c-2.5 0-4-1.5-4.5-3.5 2.5 0 4 1.5 4.5 3.5zM12 13c2.5 0 4-1.5 4.5-3.5-2.5 0-4 1.5-4.5 3.5z" />
    <path d="M12 18c-2.5 0-4-1.5-4.5-3.5 2.5 0 4 1.5 4.5 3.5zM12 18c2.5 0 4-1.5 4.5-3.5-2.5 0-4 1.5-4.5 3.5z" />
  </svg>
)

export const EggIcon = () => (
  <svg {...base}>
    <path d="M12 3c3.5 0 6 5.5 6 10a6 6 0 0 1-12 0c0-4.5 2.5-10 6-10z" />
  </svg>
)

export const OliveIcon = () => (
  <svg {...base}>
    <ellipse cx="10" cy="14" rx="4.5" ry="5.5" transform="rotate(-20 10 14)" />
    <path d="M12.5 9c1-3 3.5-5 7-5.5-.5 3-3 5-6 5.5" />
  </svg>
)

/* Overhaul 01: navigation and header icons. */
export const HomeIcon = () => (
  <svg {...base}>
    <path d="M4 11.5 12 5l8 6.5" />
    <path d="M6 10v9h4.5v-5h3v5H18v-9" />
  </svg>
)

export const AppleIcon = () => (
  <svg {...base}>
    <path d="M12 8c-1.6-1.2-3.4-1.4-4.8-.6C5 8.6 4.6 11.6 5.6 14.4 6.6 17.4 8.6 20 10.4 20c.8 0 1-.4 1.6-.4s.8.4 1.6.4c1.8 0 3.8-2.6 4.8-5.6 1-2.8.6-5.8-1.6-7-1.4-.8-3.2-.6-4.8.6z" />
    <path d="M12 8c0-2 1-3.5 3-4" />
  </svg>
)

export const ActivityIcon = () => (
  <svg {...base}>
    <circle cx="14.5" cy="4.5" r="1.8" />
    <path d="M9 21l2.5-5.5L14 17v4" />
    <path d="M11.5 15.5 12.8 10l-3.3 1.2L8 14" />
    <path d="M12.8 10l2.4 2.4H18" />
  </svg>
)

export const ProfileIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="9.5" />
    <circle cx="12" cy="10" r="3.2" />
    <path d="M6.2 18.6c1.2-2.3 3.3-3.6 5.8-3.6s4.6 1.3 5.8 3.6" />
  </svg>
)

/* Overhaul 02: Today quick actions and lists. */
export const UtensilsIcon = () => (
  <svg {...base}>
    <path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10" />
    <path d="M17 21V3c-2 1-3 4-3 7v3h3" />
  </svg>
)

export const ChartIcon = () => (
  <svg {...base}>
    <path d="M5 20V12M10 20V6M15 20v-9M20 20V4" />
  </svg>
)

export const CheckIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.5 2.8 2.7L16.5 9.5" />
  </svg>
)

export const PlusIcon = () => (
  <svg {...base}>
    <path d="M12 5v14M5 12h14" />
  </svg>
)

export const MinusIcon = () => (
  <svg {...base}>
    <path d="M5 12h14" />
  </svg>
)

export const HeartIcon = () => (
  <svg {...base}>
    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
  </svg>
)

export const BookmarkIcon = () => (
  <svg {...base}>
    <path d="M7 4h10v16l-5-3.5L7 20z" />
  </svg>
)

export const ChevronIcon = () => (
  <svg {...base}>
    <path d="m9 6 6 6-6 6" />
  </svg>
)

export const ScaleIcon = () => (
  <svg {...base}>
    <path d="M6 7h12l2 13H4zM9 7a3 3 0 0 1 6 0" />
    <path d="M12 11v3" />
  </svg>
)

export const TrophyIcon = () => (
  <svg {...base}>
    <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
    <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4" />
  </svg>
)

export const CalendarIcon = () => (
  <svg {...base}>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M9 3v4M15 3v4" />
  </svg>
)

/** Supplements (Assignment 11): a capsule. */
export const PillIcon = () => (
  <svg {...base}>
    <rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-35 12 12)" />
    <path d="M9.6 8.6l4.8 6.8" />
  </svg>
)
