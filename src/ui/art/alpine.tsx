/**
 * Alpine art pack (1I-A): layered mountain ranges with snow, evergreen forest
 * and mist. Original artwork, hand-written SVG; colours come only from the
 * theme's `--color-decor-*` tokens (light and dark re-tint it). Decorative
 * only: always rendered inside an aria-hidden, pointer-events:none layer.
 */
import { useId } from 'react'

const D = (n: number) => `var(--color-decor-${n})`

/** One fir: stacked tiers, `h` tall, base centred at (x, y). */
function Fir({ x, y, h, c = 3, o = 1 }: { x: number; y: number; h: number; c?: number; o?: number }) {
  const w = h * 0.38
  const tiers = [0, 0.28, 0.52]
  return (
    <g transform={`translate(${x} ${y})`} fill={D(c)} opacity={o}>
      <rect x={-h * 0.025} y={-h * 0.08} width={h * 0.05} height={h * 0.08} />
      {tiers.map((t, i) => {
        const top = -h + t * h * 0.95
        const bw = w * (0.55 + i * 0.25)
        return <path key={i} d={`M0 ${top}L${bw} ${top + h * 0.48}H${-bw}Z`} />
      })}
    </g>
  )
}

/** A row of firs of varying height along a baseline. */
function Treeline({ from, to, y, h, step, c, o, seed = 1 }: { from: number; to: number; y: number; h: number; step: number; c: number; o: number; seed?: number }) {
  const trees = []
  for (let x = from, i = 0; x <= to; x += step, i++) {
    const v = ((i * 37 + seed * 11) % 10) / 10
    trees.push(<Fir key={x} x={x + v * step * 0.4} y={y + v * 3} h={h * (0.75 + v * 0.45)} c={c} o={o} />)
  }
  return <g>{trees}</g>
}

/** Header: sky wash, far and near ranges with snow, framing firs at the right edge. Kept pale behind text. */
export function AlpineTop() {
  const f = useId()
  return (
    <svg viewBox="0 0 400 230" preserveAspectRatio="xMidYMin slice" width="100%" height="100%">
      <defs>
        <linearGradient id={`${f}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={D(1)} stopOpacity="0.75" />
          <stop offset="1" stopColor={D(1)} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${f}mist`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--color-bg)" stopOpacity="0" />
          <stop offset="1" stopColor="var(--color-bg)" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      <rect width="400" height="160" fill={`url(#${f}sky)`} />
      {/* Far range */}
      <path d="M150 150L196 92L214 104L252 58L276 80L298 66L340 112L372 96L400 120V170H150Z" fill={D(1)} opacity="0.95" />
      {/* Near range with snow */}
      <path d="M170 170L222 112L244 124L284 76L318 114L340 104L400 150V180H170Z" fill={D(2)} opacity="0.7" />
      <path d="M284 76L298 92L290 90L284 98L278 91L270 94ZM222 112L231 122L224 121L219 125Z" fill={D(5)} opacity="0.85" />
      <path d="M252 58L262 70L255 69L251 74L246 69Z" fill={D(5)} opacity="0.7" />
      <rect y="140" width="400" height="60" fill={`url(#${f}mist)`} />
      {/* Treeline only at the far right, clear of header text (titles keep 22% right padding) */}
      <Treeline from={330} to={404} y={196} h={30} step={11} c={4} o={0.5} seed={2} />
      {/* Framing firs, right edge (behind the view toggle) */}
      <Fir x={392} y={200} h={150} c={3} o={0.9} />
      <Fir x={372} y={204} h={104} c={3} o={0.75} />
      <Fir x={4} y={206} h={70} c={3} o={0.55} />
    </svg>
  )
}

/** Page foot: misty ranges and a dense evergreen forest. */
export function AlpineFoot() {
  const f = useId()
  return (
    <svg viewBox="0 0 400 170" preserveAspectRatio="xMidYMax slice" width="100%" height="100%">
      <defs>
        <linearGradient id={`${f}m`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--color-bg)" stopOpacity="0" />
          <stop offset="1" stopColor="var(--color-bg)" stopOpacity="0.7" />
        </linearGradient>
      </defs>
      <path d="M0 100L40 70L64 84L104 40L136 74L170 58L214 92L254 50L292 82L330 62L366 86L400 66V170H0Z" fill={D(1)} />
      <path d="M104 40L116 52L109 51L104 57L98 51L92 53ZM254 50L266 63L259 62L254 68L248 62L242 64Z" fill={D(5)} opacity="0.85" />
      <path d="M0 120L50 96L90 110L140 86L190 108L240 90L290 112L340 94L400 110V170H0Z" fill={D(2)} opacity="0.65" />
      <rect y="96" width="400" height="40" fill={`url(#${f}m)`} />
      <Treeline from={-6} to={406} y={150} h={40} step={10} c={4} o={0.75} seed={3} />
      <Treeline from={0} to={404} y={172} h={52} step={13} c={3} o={0.95} seed={7} />
    </svg>
  )
}
