import { useEffect } from 'react'
import type { Appearance } from '../data/settingsRepository'
import { themeById, themeVariables, type ThemeId } from '../styles/themes'

/** localStorage keys read by the pre-paint script in index.html. */
export const APPEARANCE_KEY = 'prosper.appearance'
export const THEME_VARS_KEY = 'prosper.themeVars'

/**
 * Apply the appearance (system / light / dark) and the colour theme: `data-theme`
 * selects light or dark (colour-scheme, CSS fallbacks), and the theme's tokens
 * for the resolved mode are set on <html>. Both are mirrored to localStorage so
 * the next start paints in the right colours before the database is read.
 */
export function useAppearance(appearance: Appearance, themeId: ThemeId): void {
  useEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const theme = themeById(themeId)
    const apply = () => {
      if (appearance === 'system') delete root.dataset.theme
      else root.dataset.theme = appearance
      const mode = appearance === 'dark' || (appearance === 'system' && media.matches) ? 'dark' : 'light'
      for (const [k, v] of Object.entries(themeVariables(theme, mode))) root.style.setProperty(k, v)
      root.dataset.palette = theme.id
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme[mode].bg)
    }
    apply()
    try {
      localStorage.setItem(APPEARANCE_KEY, appearance)
      localStorage.setItem(THEME_VARS_KEY, JSON.stringify({ light: themeVariables(theme, 'light'), dark: themeVariables(theme, 'dark') }))
    } catch {
      // Storage unavailable (private mode): the IndexedDB setting still applies after load.
    }
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [appearance, themeId])
}
