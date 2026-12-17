import { describe, expect, it } from 'vitest'
import css from './tokens.css?raw'
import { THEMES, TOKEN_NAMES, themeById, themeVariables } from './themes'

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
    expect(THEMES.map((t) => t.id)).toEqual(['botanical', 'golden-hour', 'open-air'])
    for (const t of THEMES)
      for (const mode of ['light', 'dark'] as const) {
        expect(Object.keys(t[mode]).sort(), `${t.id} ${mode}`).toEqual([...TOKEN_NAMES].sort())
        expect(Object.keys(themeVariables(t, mode))).toHaveLength(TOKEN_NAMES.length)
      }
    expect(themeById('nope').id).toBe('botanical')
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
    ]
    for (const t of THEMES)
      for (const mode of ['light', 'dark'] as const)
        for (const [fg, bg, min] of pairs) {
          const p = t[mode] as Record<string, string>
          expect(contrast(p[fg], p[bg]), `${t.id} ${mode}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(min)
        }
  })

  it('keep Botanical identical to the static fallback in tokens.css (the approved look)', () => {
    const block = (sel: string) => css.slice(css.indexOf(sel), css.indexOf('}', css.indexOf(sel)))
    const botanical = themeById('botanical')
    for (const [mode, sel] of [['light', ':root {'], ['dark', ":root[data-theme='dark'] {"]] as const) {
      const b = block(sel)
      for (const k of TOKEN_NAMES) expect(b, `${mode} --color-${k}`).toContain(`--color-${k}: ${botanical[mode][k]};`)
    }
  })
})
