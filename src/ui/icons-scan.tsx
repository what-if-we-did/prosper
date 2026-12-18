const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  width: 22,
  height: 22,
}

export const GalleryIcon = () => (
  <svg {...base}>
    <rect x="3.5" y="5" width="17" height="14" rx="2" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m20.5 16-5-5-8.5 8" />
  </svg>
)

export const PencilIcon = () => (
  <svg {...base}>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <path d="m13.5 6.5 4 4" />
  </svg>
)

export const TorchIcon = () => (
  <svg {...base} width={20} height={20}>
    <path d="M13 3 5.5 13.5H11L10 21l8-11h-5.5z" />
  </svg>
)
