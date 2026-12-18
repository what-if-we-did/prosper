/**
 * Art registry (1I-A, extended in overhaul 01). A theme names an art pack
 * (`ThemeStyle.art`); each pack supplies, per appearance:
 *   - band: a wide landscape strip behind the page header (and inside art banners);
 *   - foot: a strip at the foot of the page, above the navigation.
 * Raster strips are decorative regions cut from the owner's approved mocks
 * (reference/, see docs/overhaul/ARTWORK_MAP.md): landscape and flowers only,
 * no text, data or controls, optimised to WebP in src/assets/art. Where no mock
 * covers an appearance (Floral dark), the pack's hand-drawn SVG scene is used,
 * re-tinted by the theme's decor tokens so dark mode never shows a bright
 * rectangle. Both appearances are in the markup; CSS shows the one matching
 * `<html data-mode>`, so System light/dark switches need no re-render.
 * Artwork is decoration only: aria-hidden, no pointer events, behind content.
 */
import type { ComponentType, CSSProperties, ReactNode } from 'react'
import type { ArtId, ThemeDefinition } from '../../styles/themes'

import { FloralFoot, FloralTop } from './floral'
import floralBand from '../../assets/art/floral-band.webp'
import floralMeadow from '../../assets/art/floral-meadow.webp'
import alpineBand from '../../assets/art/alpine-band.webp'
import alpineDusk from '../../assets/art/alpine-dusk.webp'

type Mode = 'light' | 'dark'
/** A raster strip (URL) or an SVG scene. */
type Layer = string | ComponentType

interface ArtPack {
  band: Record<Mode, Layer>
  foot: Record<Mode, Layer>
}

const ART: Record<Exclude<ArtId, 'none'>, ArtPack> = {
  floral: {
    band: { light: floralBand, dark: FloralTop },
    foot: { light: floralMeadow, dark: FloralFoot },
  },
  alpine: {
    band: { light: alpineBand, dark: alpineDusk },
    foot: { light: alpineBand, dark: alpineDusk },
  },
}

const artPack = (id: ArtId | string | undefined): ArtPack | null => (id && id in ART ? ART[id as keyof typeof ART] : null)

function Layered({ layer, mode, eager }: { layer: Layer; mode: Mode; eager?: boolean }) {
  if (typeof layer === 'string')
    return <img className={`art__img art--${mode}`} src={layer} alt="" decoding="async" loading={eager ? 'eager' : 'lazy'} draggable={false} />
  const Svg = layer
  return (
    <span className={`art__svg art--${mode}`}>
      <Svg />
    </span>
  )
}

function Both({ layers, eager }: { layers: Record<Mode, Layer>; eager?: boolean }) {
  return (
    <>
      <Layered layer={layers.light} mode="light" eager={eager} />
      <Layered layer={layers.dark} mode="dark" eager={eager} />
    </>
  )
}

/** Header scene behind the top of every page. */
export function ArtTop({ art }: { art: ArtId }) {
  const pack = artPack(art)
  if (!pack) return null
  return (
    <div className="art art--top" aria-hidden="true">
      <Both layers={pack.band} eager />
    </div>
  )
}

/** Scene at the foot of every page, above the navigation. */
export function ArtFoot({ art }: { art: ArtId }) {
  const pack = artPack(art)
  if (!pack) return null
  return (
    <div className="art art--foot" aria-hidden="true">
      <Both layers={pack.foot} />
    </div>
  )
}

/**
 * Contextual banner (01 primitive for later phases): a card whose top carries
 * the theme's landscape, with a live title, text and actions over a calm area.
 * Themes without art get a plain card. Never put information in the art.
 */
export function ArtBanner({ art, title, children, action, titleId }: { art: ArtId; title: string; children?: ReactNode; action?: ReactNode; titleId?: string }) {
  const pack = artPack(art)
  return (
    <section className={pack ? 'card art-banner' : 'card'} aria-labelledby={titleId}>
      {pack && (
        <div className="art art-banner__art" aria-hidden="true">
          <Both layers={pack.band} />
        </div>
      )}
      <div className="art-banner__body">
        <h2 className="card__title art-banner__title" id={titleId}>
          {title}
        </h2>
        {children}
        {action && <div className="row art-banner__actions">{action}</div>}
      </div>
    </section>
  )
}

/** Small preview for the theme picker, in that theme's own palette and the given appearance. */
export function ArtThumb({ theme, mode }: { theme: ThemeDefinition; mode: Mode }) {
  const pack = artPack(theme.style.art)
  if (!pack) return null
  const p = theme[mode]
  const layer = pack.band[mode]
  const style = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`--color-decor-${n}`, p[`decor-${n}` as keyof typeof p]])) as CSSProperties
  if (typeof layer === 'string')
    return (
      <span className="theme__art" aria-hidden="true" style={{ ['--color-bg' as string]: p.bg }}>
        <img src={layer} alt="" decoding="async" loading="lazy" draggable={false} />
      </span>
    )
  const Svg = layer
  return (
    <span className="theme__art" aria-hidden="true" style={{ ...style, ['--color-bg' as string]: p.bg }}>
      <Svg />
    </span>
  )
}
