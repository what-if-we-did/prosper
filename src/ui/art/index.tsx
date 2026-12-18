/**
 * Art registry (1I-A). A theme names an art pack (`ThemeStyle.art`); each pack
 * supplies a header scene and a page-foot scene. Adding a pack = one file here
 * plus an entry in ART; themes then refer to it by id. Artwork is decoration
 * only: the layers are aria-hidden, ignore pointer events, sit behind content
 * and never carry information.
 */
import type { ComponentType, CSSProperties } from 'react'
import type { ArtId, ThemeDefinition } from '../../styles/themes'
import { AlpineFoot, AlpineTop } from './alpine'
import { FloralFoot, FloralTop } from './floral'

interface ArtPack {
  Top: ComponentType
  Foot: ComponentType
}

const ART: Record<Exclude<ArtId, 'none'>, ArtPack> = {
  floral: { Top: FloralTop, Foot: FloralFoot },
  alpine: { Top: AlpineTop, Foot: AlpineFoot },
}

const artPack = (id: ArtId | string | undefined): ArtPack | null => (id && id in ART ? ART[id as keyof typeof ART] : null)

/** Header scene behind the top of every page. */
export function ArtTop({ art }: { art: ArtId }) {
  const pack = artPack(art)
  if (!pack) return null
  return (
    <div className="art art--top" aria-hidden="true">
      <pack.Top />
    </div>
  )
}

/** Scene at the foot of every page, above the navigation. */
export function ArtFoot({ art }: { art: ArtId }) {
  const pack = artPack(art)
  if (!pack) return null
  return (
    <div className="art art--foot" aria-hidden="true">
      <pack.Foot />
    </div>
  )
}

/** Small preview for the theme picker, tinted with that theme's palette rather than the current one. */
export function ArtThumb({ theme, mode }: { theme: ThemeDefinition; mode: 'light' | 'dark' }) {
  const pack = artPack(theme.style.art)
  if (!pack) return null
  const p = theme[mode]
  const style = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`--color-decor-${n}`, p[`decor-${n}` as keyof typeof p]])) as CSSProperties
  return (
    <span className="theme__art" aria-hidden="true" style={{ ...style, ['--color-bg' as string]: p.bg }}>
      <pack.Top />
    </span>
  )
}
