/**
 * Floral art pack (1I-A): watercolour-style blossoms, leaves and a pastel
 * meadow landscape. Original artwork, hand-written SVG. Colours come only
 * from the theme's `--color-decor-*` tokens, so light and dark appearances
 * (and future pink or seasonal variants) re-tint it without new files.
 * Decorative only: always rendered inside an aria-hidden, pointer-events:none layer.
 */
import { useId } from 'react'

const D = (n: number) => `var(--color-decor-${n})`
const PETAL = 'M0 0C-8-5-11-19-4-27C-2-29 2-29 4-27C11-19 8-5 0 0Z'
const LEAF = 'M0 0C7-7 21-8 32 0C21 8 7 7 0 0Z'

/** Soft watercolour edge: a little turbulence displaces the outlines. */
function Wash({ id }: { id: string }) {
  return (
    <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" />
      <feDisplacementMap in="SourceGraphic" scale="4" />
      <feGaussianBlur stdDeviation="0.35" />
    </filter>
  )
}

function Blossom({ x, y, r = 1, rot = 0, deep = false }: { x: number; y: number; r?: number; rot?: number; deep?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${r})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <path d={PETAL} fill={D(deep ? 2 : 1)} opacity={0.82} />
          <path d={PETAL} transform="scale(0.62)" fill={D(2)} opacity={deep ? 0.55 : 0.38} />
        </g>
      ))}
      <circle r="4.2" fill={D(5)} />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <circle key={a} r="0.9" cx={6.5 * Math.cos((a * Math.PI) / 180)} cy={6.5 * Math.sin((a * Math.PI) / 180)} fill={D(5)} opacity="0.9" />
      ))}
    </g>
  )
}

function Leaf({ x, y, rot, s = 1, o = 0.75 }: { x: number; y: number; rot: number; s?: number; o?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <path d={LEAF} fill={D(3)} opacity={o} />
      <path d="M2 0H28" stroke={D(3)} strokeWidth="0.8" opacity={Math.min(1, o + 0.15)} />
    </g>
  )
}

const Bud = ({ x, y, rot = 0 }: { x: number; y: number; rot?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${rot})`}>
    <ellipse rx="4" ry="6.5" fill={D(2)} opacity="0.75" />
    <path d="M-4 3C-2 7 2 7 4 3" fill={D(3)} opacity="0.8" />
  </g>
)

/** Header: a blossoming branch from the top-right corner, a small sprig top-left and far hills. */
export function FloralTop() {
  const f = useId()
  return (
    <svg viewBox="0 0 400 230" preserveAspectRatio="xMidYMin slice" width="100%" height="100%">
      <defs>
        <Wash id={f} />
        <filter id={`${f}b`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <radialGradient id={`${f}g`} cx="85%" cy="10%" r="70%">
          <stop offset="0" stopColor={D(1)} stopOpacity="0.45" />
          <stop offset="1" stopColor={D(1)} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="230" fill={`url(#${f}g)`} />
      {/* Far pastel hills */}
      <path d="M0 196C40 170 70 160 104 174C136 150 170 138 206 162C240 140 268 146 300 166C330 150 366 148 400 168V230H0Z" fill={D(4)} opacity="0.45" />
      <path d="M0 214C60 196 120 192 180 204C240 190 320 192 400 206V230H0Z" fill={D(3)} opacity="0.22" />
      {/* Watercolour blooms of colour behind the flowers */}
      <g filter={`url(#${f}b)`}>
        <circle cx="362" cy="58" r="34" fill={D(1)} opacity="0.4" />
        <circle cx="318" cy="104" r="22" fill={D(1)} opacity="0.3" />
        <circle cx="30" cy="12" r="26" fill={D(1)} opacity="0.32" />
        <circle cx="392" cy="140" r="20" fill={D(3)} opacity="0.18" />
      </g>
      <g filter={`url(#${f})`}>
        {/* Right branch */}
        <path d="M404 4C372 28 348 58 334 94C324 120 328 146 342 172" fill="none" stroke={D(3)} strokeWidth="2.2" opacity="0.6" />
        <path d="M366 38C346 30 322 34 300 50" fill="none" stroke={D(3)} strokeWidth="1.5" opacity="0.5" />
        <path d="M336 108C352 112 368 124 380 142" fill="none" stroke={D(3)} strokeWidth="1.4" opacity="0.5" />
        <Leaf x={352} y={36} rot={200} s={1} />
        <Leaf x={312} y={46} rot={160} s={0.8} o={0.6} />
        <Leaf x={344} y={84} rot={150} s={0.9} o={0.65} />
        <Leaf x={334} y={124} rot={110} s={0.85} />
        <Leaf x={340} y={158} rot={60} s={0.75} o={0.6} />
        <Leaf x={386} y={22} rot={165} s={0.8} o={0.55} />
        <Leaf x={366} y={130} rot={20} s={0.7} o={0.6} />
        <Blossom x={370} y={62} r={1.35} rot={12} />
        <Blossom x={308} y={52} r={0.85} rot={-20} deep />
        <Blossom x={384} y={138} r={1.0} rot={30} />
        <Blossom x={340} y={104} r={0.6} rot={50} deep />
        <Bud x={296} y={44} rot={-60} />
        <Bud x={326} y={92} rot={-30} />
        <Bud x={352} y={176} rot={20} />
        {/* Left sprig, kept above the title */}
        <path d="M-4 40C18 30 40 16 60 -4" fill="none" stroke={D(3)} strokeWidth="1.6" opacity="0.55" />
        <Leaf x={6} y={36} rot={-30} s={0.75} o={0.6} />
        <Leaf x={28} y={22} rot={-75} s={0.7} />
        <Leaf x={46} y={8} rot={-20} s={0.6} o={0.6} />
        <Blossom x={16} y={10} r={0.85} rot={10} />
        <Blossom x={58} y={4} r={0.55} rot={40} deep />
        <Bud x={40} y={30} rot={-50} />
      </g>
    </svg>
  )
}

/** Page foot: a meadow under pastel mountains, with blossoms at the edges. */
export function FloralFoot() {
  const f = useId()
  const dots: Array<[number, number, number]> = [
    [40, 128, 1], [72, 136, 2], [110, 130, 1], [150, 140, 2], [196, 134, 1], [232, 142, 2], [268, 132, 1], [300, 140, 2], [336, 130, 1], [92, 146, 1], [178, 148, 2], [252, 150, 1], [318, 150, 2],
  ]
  return (
    <svg viewBox="0 0 400 170" preserveAspectRatio="xMidYMax slice" width="100%" height="100%">
      <defs>
        <Wash id={f} />
      </defs>
      <g filter={`url(#${f})`}>
        <path d="M0 110C20 96 34 82 48 80C60 82 66 90 76 90C92 76 106 56 120 54C134 56 146 76 158 82C170 74 180 66 192 66C208 70 222 88 236 94C250 80 264 62 278 60C292 62 306 80 318 86C330 78 342 72 354 74C370 80 386 92 400 98V170H0Z" fill={D(4)} opacity="0.5" />
        <path d="M108 66C114 60 118 56 120 54C124 56 128 60 132 66C126 64 122 68 118 66C114 68 112 64 108 66ZM268 70C272 64 276 61 278 60C282 62 286 66 290 72C284 70 280 73 278 71C274 73 272 69 268 70Z" fill={D(5)} opacity="0.4" />
      </g>
      <path d="M0 122C60 104 120 106 180 116C250 100 330 104 400 118V170H0Z" fill={D(3)} opacity="0.3" />
      <path d="M0 140C80 126 160 128 240 136C300 128 360 130 400 138V170H0Z" fill={D(3)} opacity="0.32" />
      {dots.map(([x, y, c], i) => (
        <circle key={i} cx={x} cy={y} r={c === 1 ? 2.2 : 1.8} fill={D(c)} opacity="0.8" />
      ))}
      <g filter={`url(#${f})`}>
        <Leaf x={8} y={150} rot={-60} s={0.8} />
        <Leaf x={22} y={156} rot={-100} s={0.7} o={0.6} />
        <Blossom x={30} y={132} r={0.75} rot={8} />
        <Blossom x={6} y={116} r={0.55} rot={40} deep />
        <Leaf x={392} y={154} rot={-120} s={0.8} />
        <Leaf x={376} y={160} rot={-80} s={0.7} o={0.6} />
        <Blossom x={370} y={134} r={0.7} rot={-14} />
        <Bud x={392} y={118} rot={12} />
      </g>
    </svg>
  )
}
