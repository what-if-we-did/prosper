/**
 * Theme definitions (1E). A theme is a set of semantic colour tokens for a
 * light and a dark appearance; components only use the `--color-*` custom
 * properties, so a new theme is one more entry here — no screen changes.
 * Spacing, radii, typography and layout live in tokens.css and are shared
 * by every theme. Theme and appearance (system / light / dark) are chosen
 * independently.
 *
 * tokens.css carries Botanical as the static fallback used before scripts
 * run; a test keeps the two in step.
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
] as const

export type TokenName = (typeof TOKEN_NAMES)[number]
export type Palette = Record<TokenName, string>
export type ThemeId = 'botanical' | 'golden-hour' | 'open-air'

export interface ThemeDefinition {
  id: ThemeId
  name: string
  description: string
  light: Palette
  dark: Palette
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
  },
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
  },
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
  },
}

export const THEMES: ThemeDefinition[] = [botanical, goldenHour, openAir]
export const DEFAULT_THEME: ThemeId = 'botanical'

export function themeById(id: string | null | undefined): ThemeDefinition {
  return THEMES.find((t) => t.id === id) ?? botanical
}

export const isThemeId = (v: unknown): v is ThemeId => THEMES.some((t) => t.id === v)

/** CSS custom properties for one theme and appearance. */
export function themeVariables(theme: ThemeDefinition, mode: 'light' | 'dark'): Record<string, string> {
  const p = theme[mode]
  return Object.fromEntries(TOKEN_NAMES.map((k) => [`--color-${k}`, p[k]]))
}
