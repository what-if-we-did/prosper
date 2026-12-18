import { describe, expect, it } from 'vitest'
import css from './tokens.css?raw'
import { DEFAULT_THEME, LEGACY_THEME_MAP, SELECTABLE_THEMES, THEMES, TOKEN_NAMES, allThemeVariables, styleVariables, themeById, themeVariables } from './themes'

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

describe('themes', () => {
  it('define every semantic token for light and dark', () => {
    expect(THEMES.map((t) => t.id)).toEqual(['botanical', 'golden-hour', 'open-air', 'floral', 'alpine'])
    for (const t of THEMES)
      for (const mode of ['light', 'dark'] as const) {
        expect(Object.keys(t[mode]).sort(), `${t.id} ${mode}`).toEqual([...TOKEN_NAMES].sort())
        expect(Object.keys(themeVariables(t, mode))).toHaveLength(TOKEN_NAMES.length)
      }
    expect(themeById('nope').id).toBe('floral')
  })

  it('give every theme a complete style and keep the three 1E themes unchanged in shape', () => {
    for (const t of THEMES)
      for (const mode of ['light', 'dark'] as const) {
        const v = styleVariables(t, mode)
        for (const k of ['--font-heading', '--heading-weight', '--radius-sm', '--radius-md', '--radius-lg', '--shadow-card']) expect(v[k], `${t.id} ${k}`).toBeTruthy()
        expect(Object.keys(allThemeVariables(t, mode))).toHaveLength(TOKEN_NAMES.length + Object.keys(v).length)
      }
    for (const id of ['botanical', 'golden-hour', 'open-air']) expect(themeById(id).style.art).toBe('none')
    expect(themeById('floral').style.art).toBe('floral')
    expect(themeById('alpine').style.art).toBe('alpine')
  })

  it('keep readable text contrast (WCAG AA) in every theme and appearance', () => {
    const pairs: Array<[string, string, number]> = [
      ['text', 'bg', 4.5],
      ['text', 'surface', 4.5],
      ['text-muted', 'surface', 4.5],
      ['text-muted', 'bg', 4.5],
      ['primary-contrast', 'primary', 4.5],
      ['accent-text', 'accent', 4.5],
      ['primary', 'surface', 3], // links, selected controls, outlines
      ['danger', 'surface', 3],
      ['estimated', 'surface', 3],
      ['badge-text', 'badge', 4.5],
      ['text', 'surface-alt', 4.5],
      ['text-muted', 'surface-alt', 4.5], // notes inside tinted panels
      ['text', 'surface-info', 4.5],
      ['nav-active', 'surface', 3],
    ]
    for (const t of THEMES)
      for (const mode of ['light', 'dark'] as const)
        for (const [fg, bg, min] of pairs) {
          const p = t[mode] as Record<string, string>
          expect(contrast(p[fg], p[bg]), `${t.id} ${mode}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(min)
        }
  })

  it('keep the default theme (Floral) identical to the static fallback in tokens.css', () => {
    const block = (sel: string) => css.slice(css.indexOf(sel), css.indexOf('}', css.indexOf(sel)))
    const def = themeById(DEFAULT_THEME)
    expect(def.id).toBe('floral')
    for (const [mode, sel] of [['light', ':root {'], ['dark', ":root[data-theme='dark'] {"], ['dark', ":root:not([data-theme='light']) {"]] as const) {
      const b = block(sel)
      for (const k of TOKEN_NAMES) expect(b, `${mode} --color-${k}`).toContain(`--color-${k}: ${def[mode][k]};`)
    }
  })

  it('offer only Floral and Alpine in the picker and map retired themes safely (01)', () => {
    expect(SELECTABLE_THEMES.map((t) => t.id)).toEqual(['floral', 'alpine'])
    for (const [legacy, current] of Object.entries(LEGACY_THEME_MAP)) {
      expect(themeById(legacy).legacy, legacy).toBe(true)
      expect(themeById(legacy).id, 'legacy theme still applies').toBe(legacy)
      expect(SELECTABLE_THEMES.some((t) => t.id === current)).toBe(true)
    }
  })
})
