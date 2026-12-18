/**
 * Theme definitions (1E, extended in 1I-A). A theme is:
 *   - a set of semantic colour tokens for a light and a dark appearance
 *     (`--color-*`, including `decor-1..5`, the tints used by decorative art);
 *   - a style: heading typography, corner radii, card shadows (`--font-heading`,
 *     `--heading-*`, `--radius-*`, `--shadow-card`);
 *   - an art pack id (`none`, `floral`, `alpine`) naming the decorative artwork
 *     drawn behind page headers and at the foot of each page (src/ui/art).
 * Components only use these custom properties and the `data-art` attribute, so
 * a new theme (seasonal, minimalist, pink…) is one more entry here, plus an
 * art pack if it wants one — no screen changes. Spacing and layout live in
 * tokens.css and are shared. Theme, appearance (system / light / dark) and
 * view (visual / data) are chosen independently.
 *
 * tokens.css carries the default theme (Floral) as the static fallback used
 * before scripts run; a test keeps the two in step.
 */

export const TOKEN_NAMES = [
  'bg', // page background
  'surface', // cards
  'surface-alt', // quiet tinted surface
  'surface-info', // informational surface
  'border',
  'input-bg',
  'text', // primary text
  'text-muted', // secondary text
  'text-faint', // tertiary text (hints)
  'primary', // primary buttons, links, selection
  'primary-contrast', // text on primary
  'accent', // secondary accent (gold, honey…)
  'accent-text', // text on accent
  'slate', // secondary accent
  'estimated', // estimated-value marker
  'badge',
  'badge-text',
  'danger', // destructive actions
  'success',
  'warning',
  'error',
  'focus',
  'nav-bg',
  'nav-active',
  'chart-1',
  'chart-2',
  'chart-3',
  'decor-1', // decorative artwork tints (art packs); never used for text
  'decor-2',
  'decor-3',
  'decor-4',
  'decor-5',
] as const

export type TokenName = (typeof TOKEN_NAMES)[number]
export type Palette = Record<TokenName, string>
export type ThemeId = 'botanical' | 'golden-hour' | 'open-air' | 'floral' | 'alpine'
/** Decorative art packs (src/ui/art). `none` draws nothing. */
export type ArtId = 'none' | 'floral' | 'alpine'

export interface ThemeStyle {
  /** CSS font-family list for headings. Bundled fonts are declared in global.css. */
  headingFont: string
  headingWeight: number
  headingTracking: string
  radius: { sm: string; md: string; lg: string }
  shadow: { light: string; dark: string }
  art: ArtId
}

export interface ThemeDefinition {
  id: ThemeId
  name: string
  description: string
  light: Palette
  dark: Palette
  style: ThemeStyle
  /**
   * Retired from the theme picker in the overhaul (01). Still applied for anyone
   * who chose it, and still restored from backups; the picker lists it only
   * while it is the current choice. See LEGACY_THEME_MAP.
   */
  legacy?: boolean
}

const SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, 'Times New Roman', serif"
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"

/** The 1E look: shared by Botanical, Golden Hour and Open Air (unchanged). */
const CLASSIC_STYLE: ThemeStyle = {
  headingFont: SERIF,
  headingWeight: 600,
  headingTracking: '0.005em',
  radius: { sm: '8px', md: '14px', lg: '22px' },
  shadow: { light: '0 1px 2px rgb(38 43 34 / 6%), 0 4px 14px rgb(38 43 34 / 4%)', dark: 'none' },
  art: 'none',
}

const botanical: ThemeDefinition = {
  id: 'botanical',
  name: 'Botanical',
  description: 'Ivory, sage, olive and muted gold',
  light: {
    bg: '#f6f3e9',
    surface: '#fcfaf4',
    'surface-alt': '#e6ebdc',
    'surface-info': '#e3e8ec',
    border: '#e2ddcd',
    'input-bg': '#ffffff',
    text: '#262b22',
    'text-muted': '#5b6253',
    'text-faint': '#868c7e',
    primary: '#56613a',
    'primary-contrast': '#ffffff',
    accent: '#c9a24c',
    'accent-text': '#2a2412',
    slate: '#4f6577',
    estimated: '#7f6420',
    badge: '#ece7d8',
    'badge-text': '#4d5446',
    danger: '#9a3f2c',
    success: '#4d6b33',
    warning: '#7f6420',
    error: '#9a3f2c',
    focus: '#c9a24c',
    'nav-bg': 'rgb(252 250 244 / 94%)',
    'nav-active': '#56613a',
    'chart-1': '#56613a',
    'chart-2': '#c9a24c',
    'chart-3': '#4f6577',
    'decor-1': '#c8d2b4',
    'decor-2': '#9aab78',
    'decor-3': '#56613a',
    'decor-4': '#c9a24c',
    'decor-5': '#ffffff',
  },
  dark: {
    bg: '#151b17',
    surface: '#1c241f',
    'surface-alt': '#243029',
    'surface-info': '#212b33',
    border: '#2c3831',
    'input-bg': '#111612',
    text: '#e5e8df',
    'text-muted': '#a7b0a1',
    'text-faint': '#7a8476',
    primary: '#a3b582',
    'primary-contrast': '#141b12',
    accent: '#d3b46c',
    'accent-text': '#1d1a10',
    slate: '#93abbf',
    estimated: '#d8bd78',
    badge: '#2a352e',
    'badge-text': '#c3cbbd',
    danger: '#d77c66',
    success: '#9cc27f',
    warning: '#d8bd78',
    error: '#d77c66',
    focus: '#d3b46c',
    'nav-bg': 'rgb(28 36 31 / 94%)',
    'nav-active': '#a3b582',
    'chart-1': '#a3b582',
    'chart-2': '#d3b46c',
    'chart-3': '#93abbf',
    'decor-1': '#2f3b31',
    'decor-2': '#4a5a44',
    'decor-3': '#a3b582',
    'decor-4': '#d3b46c',
    'decor-5': '#e5e8df',
  },
  style: CLASSIC_STYLE,
  legacy: true,
}

const goldenHour: ThemeDefinition = {
  id: 'golden-hour',
  name: 'Golden Hour',
  description: 'Warm cream, honey, amber and terracotta',
  light: {
    bg: '#f8f1e4',
    surface: '#fdf9f1',
    'surface-alt': '#f3e4c6',
    'surface-info': '#f1e2d8',
    border: '#e8dac2',
    'input-bg': '#ffffff',
    text: '#2e2418',
    'text-muted': '#665640',
    'text-faint': '#8c7a62',
    primary: '#8f4f23',
    'primary-contrast': '#ffffff',
    accent: '#d9a441',
    'accent-text': '#2b1f0c',
    slate: '#9a5640',
    estimated: '#84561a',
    badge: '#f1e5cf',
    'badge-text': '#5a4830',
    danger: '#a3372a',
    success: '#5d6b2c',
    warning: '#84561a',
    error: '#a3372a',
    focus: '#d9a441',
    'nav-bg': 'rgb(253 249 241 / 94%)',
    'nav-active': '#8f4f23',
    'chart-1': '#8f4f23',
    'chart-2': '#d9a441',
    'chart-3': '#b5654a',
    'decor-1': '#f1d7a8',
    'decor-2': '#d9a441',
    'decor-3': '#8f4f23',
    'decor-4': '#b5654a',
    'decor-5': '#ffffff',
  },
  dark: {
    bg: '#1b1713',
    surface: '#241f19',
    'surface-alt': '#2f271e',
    'surface-info': '#2c231f',
    border: '#3a3128',
    'input-bg': '#15120f',
    text: '#efe6d8',
    'text-muted': '#bfae96',
    'text-faint': '#8f806c',
    primary: '#d4a067',
    'primary-contrast': '#1d150b',
    accent: '#e0b45e',
    'accent-text': '#1d160a',
    slate: '#d59b80',
    estimated: '#e2c27c',
    badge: '#33291f',
    'badge-text': '#d8c9b3',
    danger: '#e48b72',
    success: '#b7c27f',
    warning: '#e2c27c',
    error: '#e48b72',
    focus: '#e0b45e',
    'nav-bg': 'rgb(36 31 25 / 94%)',
    'nav-active': '#d4a067',
    'chart-1': '#d4a067',
    'chart-2': '#e0b45e',
    'chart-3': '#d59b80',
    'decor-1': '#3a2f22',
    'decor-2': '#5a4630',
    'decor-3': '#d4a067',
    'decor-4': '#e0b45e',
    'decor-5': '#efe6d8',
  },
  style: CLASSIC_STYLE,
  legacy: true,
}

const openAir: ThemeDefinition = {
  id: 'open-air',
  name: 'Open Air',
  description: 'Soft white, sky blue, eucalyptus and slate',
  light: {
    bg: '#f3f6f7',
    surface: '#fbfdfd',
    'surface-alt': '#e1eee8',
    'surface-info': '#e0eaf3',
    border: '#d8e1e5',
    'input-bg': '#ffffff',
    text: '#1f2a30',
    'text-muted': '#4d5c65',
    'text-faint': '#7a878e',
    primary: '#2d6a88',
    'primary-contrast': '#ffffff',
    accent: '#7fb3a2',
    'accent-text': '#10241e',
    slate: '#4a6272',
    estimated: '#6d5a1c',
    badge: '#e5ecef',
    'badge-text': '#41515a',
    danger: '#a2402f',
    success: '#3c6e58',
    warning: '#6d5a1c',
    error: '#a2402f',
    focus: '#5b9fc1',
    'nav-bg': 'rgb(251 253 253 / 94%)',
    'nav-active': '#2d6a88',
    'chart-1': '#2d6a88',
    'chart-2': '#7fb3a2',
    'chart-3': '#4a6272',
    'decor-1': '#cfe2ec',
    'decor-2': '#7fb3a2',
    'decor-3': '#2d6a88',
    'decor-4': '#4a6272',
    'decor-5': '#ffffff',
  },
  dark: {
    bg: '#141b21',
    surface: '#1b242c',
    'surface-alt': '#203030',
    'surface-info': '#1f2b36',
    border: '#2a3641',
    'input-bg': '#10161b',
    text: '#e3eaee',
    'text-muted': '#a3b2bb',
    'text-faint': '#76858e',
    primary: '#8fbcd6',
    'primary-contrast': '#0f1a21',
    accent: '#8ec5b0',
    'accent-text': '#0f1d18',
    slate: '#9fb3c2',
    estimated: '#d6c27e',
    badge: '#25313b',
    'badge-text': '#c0ccd4',
    danger: '#e08773',
    success: '#93c9a8',
    warning: '#d6c27e',
    error: '#e08773',
    focus: '#8fbcd6',
    'nav-bg': 'rgb(27 36 44 / 94%)',
    'nav-active': '#8fbcd6',
    'chart-1': '#8fbcd6',
    'chart-2': '#8ec5b0',
    'chart-3': '#9fb3c2',
    'decor-1': '#22313b',
    'decor-2': '#36505c',
    'decor-3': '#8fbcd6',
    'decor-4': '#8ec5b0',
    'decor-5': '#e3eaee',
  },
  style: CLASSIC_STYLE,
  legacy: true,
}

/**
 * Floral (1I-A): warm ivory and parchment, watercolour flowers, dusty rose,
 * olive, sage and muted gold; an elegant serif for headings; soft, rounded cards.
 */
const floral: ThemeDefinition = {
  id: 'floral',
  name: 'Floral',
  description: 'Parchment, watercolour blossoms, olive, dusty rose and gold',
  light: {
    bg: '#f8f0e6',
    surface: '#fffaf3',
    'surface-alt': '#f3e7de',
    'surface-info': '#e8ece3',
    border: '#eadccf',
    'input-bg': '#fffdf9',
    text: '#2f2326',
    'text-muted': '#655458',
    'text-faint': '#94848a',
    primary: '#56632f', // olive: controls, selection, primary actions
    'primary-contrast': '#ffffff',
    accent: '#c9a45e', // antique gold
    'accent-text': '#2c2110',
    slate: '#8a4457', // dusty rose
    estimated: '#835f1d',
    badge: '#f2e6df',
    'badge-text': '#5d494e',
    danger: '#a03b32',
    success: '#56672f',
    warning: '#835f1d',
    error: '#a03b32',
    focus: '#b0687b',
    'nav-bg': 'rgb(255 250 243 / 94%)',
    'nav-active': '#8a4457',
    'chart-1': '#b0687b',
    'chart-2': '#7f8f55',
    'chart-3': '#c99f58',
    'decor-1': '#f0c3c9',
    'decor-2': '#cf8797',
    'decor-3': '#97a66f',
    'decor-4': '#d9c7cc',
    'decor-5': '#d9b566',
  },
  // Botanical twilight: deep green charcoal (not burgundy), ivory text, sage controls, muted flowers.
  dark: {
    bg: '#171e19',
    surface: '#222c24',
    'surface-alt': '#2d392e',
    'surface-info': '#24302f',
    border: '#39463b',
    'input-bg': '#131914',
    text: '#f0e9dd',
    'text-muted': '#b5bdb0',
    'text-faint': '#8a9486',
    primary: '#a8bc91',
    'primary-contrast': '#18200f',
    accent: '#c9ac73',
    'accent-text': '#221a08',
    slate: '#c18f98',
    estimated: '#d9bd7e',
    badge: '#2d392e',
    'badge-text': '#d0d6c9',
    danger: '#e39382',
    success: '#a8c98b',
    warning: '#d9bd7e',
    error: '#e39382',
    focus: '#c9ac73',
    'nav-bg': 'rgb(34 44 36 / 94%)',
    'nav-active': '#c18f98',
    'chart-1': '#c18f98',
    'chart-2': '#a8bc91',
    'chart-3': '#c9ac73',
    'decor-1': '#6e4a55',
    'decor-2': '#8f6672',
    'decor-3': '#5a7049',
    'decor-4': '#2c372e',
    'decor-5': '#a38b58',
  },
  style: {
    headingFont: `'Playfair Display', ${SERIF}`,
    headingWeight: 600,
    headingTracking: '0.01em',
    radius: { sm: '12px', md: '20px', lg: '28px' },
    shadow: { light: '0 1px 2px rgb(110 60 72 / 6%), 0 8px 24px rgb(130 80 90 / 8%)', dark: '0 1px 0 rgb(255 255 255 / 3%) inset, 0 6px 18px rgb(0 0 0 / 22%)' },
    art: 'floral',
  },
}

/**
 * Alpine (1I-A): mountain ranges and evergreen forest; slate blue, forest
 * green, cool ivory and muted teal; clean, confident sans-serif headings;
 * structured cards.
 */
const alpine: ThemeDefinition = {
  id: 'alpine',
  name: 'Alpine',
  description: 'Cool ivory, evergreen forest, slate blue and teal',
  light: {
    bg: '#edf1f1',
    surface: '#fbfcfb',
    'surface-alt': '#e0eae4',
    'surface-info': '#dce7ed',
    border: '#d3dddd',
    'input-bg': '#ffffff',
    text: '#17242a',
    'text-muted': '#45555c',
    'text-faint': '#74848a',
    primary: '#2b5a44',
    'primary-contrast': '#ffffff',
    accent: '#a9d3cd',
    'accent-text': '#10302d',
    slate: '#3d5972',
    estimated: '#6c581c',
    badge: '#e2eaeb',
    'badge-text': '#3b4c54',
    danger: '#a23f2e',
    success: '#2e6a4b',
    warning: '#6c581c',
    error: '#a23f2e',
    focus: '#3f8a85',
    'nav-bg': 'rgb(251 252 251 / 94%)',
    'nav-active': '#2b5a44',
    'chart-1': '#2b5a44',
    'chart-2': '#4f8f8b',
    'chart-3': '#5b7c99',
    'decor-1': '#c8d6df',
    'decor-2': '#8ca3b5',
    'decor-3': '#2d5244',
    'decor-4': '#5c8878',
    'decor-5': '#ffffff',
  },
  // Blue hour: midnight slate, evergreen, cool ivory.
  dark: {
    bg: '#10191f',
    surface: '#1b2830',
    'surface-alt': '#24363b',
    'surface-info': '#1f2f3a',
    border: '#35464e',
    'input-bg': '#0c1418',
    text: '#e5ecec',
    'text-muted': '#a8bac1',
    'text-faint': '#7a8d94',
    primary: '#8bbca0',
    'primary-contrast': '#0e1c15',
    accent: '#78b9b5',
    'accent-text': '#0b1a19',
    slate: '#91afc7',
    estimated: '#d6c27e',
    badge: '#24363b',
    'badge-text': '#c3d1d6',
    danger: '#e58b77',
    success: '#93c9a8',
    warning: '#d6c27e',
    error: '#e58b77',
    focus: '#78b9b5',
    'nav-bg': 'rgb(27 40 48 / 94%)',
    'nav-active': '#8bbca0',
    'chart-1': '#8bbca0',
    'chart-2': '#78b9b5',
    'chart-3': '#91afc7',
    'decor-1': '#2a3a46',
    'decor-2': '#3b5266',
    'decor-3': '#0f1d18',
    'decor-4': '#1f3d34',
    'decor-5': '#7f93a1',
  },
  style: {
    headingFont: SANS,
    headingWeight: 700,
    headingTracking: '-0.01em',
    radius: { sm: '8px', md: '12px', lg: '18px' },
    shadow: { light: '0 1px 2px rgb(20 40 50 / 8%), 0 3px 10px rgb(20 40 50 / 6%)', dark: '0 1px 0 rgb(255 255 255 / 3%) inset, 0 4px 14px rgb(0 0 0 / 25%)' },
    art: 'alpine',
  },
}

export const THEMES: ThemeDefinition[] = [botanical, goldenHour, openAir, floral, alpine]
/** Default for new installations (overhaul 01). Existing explicit choices are kept. */
export const DEFAULT_THEME: ThemeId = 'floral'

/** Themes offered in the picker. Legacy themes are added only while they are the current choice. */
export const SELECTABLE_THEMES: ThemeDefinition[] = THEMES.filter((t) => !t.legacy)

/**
 * Closest current theme for each retired one. Documented for a future safe
 * migration; nothing is switched automatically (an explicit choice is kept).
 */
export const LEGACY_THEME_MAP: Record<'botanical' | 'golden-hour' | 'open-air', 'floral' | 'alpine'> = {
  botanical: 'floral',
  'golden-hour': 'floral',
  'open-air': 'alpine',
}

export function themeById(id: string | null | undefined): ThemeDefinition {
  return THEMES.find((t) => t.id === id) ?? floral
}

export const isThemeId = (v: unknown): v is ThemeId => THEMES.some((t) => t.id === v)

/** CSS custom properties for one theme and appearance. */
export function themeVariables(theme: ThemeDefinition, mode: 'light' | 'dark'): Record<string, string> {
  const p = theme[mode]
  return Object.fromEntries(TOKEN_NAMES.map((k) => [`--color-${k}`, p[k]]))
}

/** Typography, shape and elevation custom properties for one theme and appearance. */
export function styleVariables(theme: ThemeDefinition, mode: 'light' | 'dark'): Record<string, string> {
  const st = theme.style
  return {
    '--font-heading': st.headingFont,
    '--heading-weight': String(st.headingWeight),
    '--heading-tracking': st.headingTracking,
    '--radius-sm': st.radius.sm,
    '--radius-md': st.radius.md,
    '--radius-lg': st.radius.lg,
    '--shadow-card': st.shadow[mode],
  }
}

/** Every custom property a theme sets for one appearance (colours, then style). */
export function allThemeVariables(theme: ThemeDefinition, mode: 'light' | 'dark'): Record<string, string> {
  return { ...themeVariables(theme, mode), ...styleVariables(theme, mode) }
}
