import { useEffect } from 'react'
import type { Appearance, ViewMode } from '../data/settingsRepository'
import { allThemeVariables, themeById, type ThemeId } from '../styles/themes'

/** localStorage keys read by the pre-paint script in index.html. */
export const APPEARANCE_KEY = 'prosper.appearance'
export const THEME_VARS_KEY = 'prosper.themeVars'
/** `{ palette, art }` of the chosen theme (1I-A), so decorative art and theme selectors paint first time. */
export const THEME_META_KEY = 'prosper.themeMeta'
export const VIEW_KEY = 'prosper.view'

/**
 * Apply the appearance (system / light / dark), the theme and the view (visual /
 * data): `data-theme` selects light or dark (colour-scheme, CSS fallbacks), the
 * theme's colour and style tokens for the resolved mode are set on <html>, and
 * `data-palette`, `data-art` and `data-view` select theme-, art- and view-specific
 * CSS. Everything is mirrored to localStorage so the next start paints correctly
 * before the database is read.
 *
 * `ready` is false until the stored settings have loaded: applying the defaults
 * first would flash the default theme over the one the pre-paint script already set.
 */
export function useAppearance(appearance: Appearance, themeId: ThemeId, view: ViewMode, ready = true): void {
  useEffect(() => {
    if (!ready) return
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const theme = themeById(themeId)
    const apply = () => {
      if (appearance === 'system') delete root.dataset.theme
      else root.dataset.theme = appearance
      const mode = appearance === 'dark' || (appearance === 'system' && media.matches) ? 'dark' : 'light'
      for (const [k, v] of Object.entries(allThemeVariables(theme, mode))) root.style.setProperty(k, v)
      root.dataset.mode = mode // resolved light/dark, for mode-specific artwork
      root.dataset.palette = theme.id
      root.dataset.art = theme.style.art
      root.dataset.view = view
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme[mode].bg)
    }
    apply()
    try {
      localStorage.setItem(APPEARANCE_KEY, appearance)
      localStorage.setItem(THEME_VARS_KEY, JSON.stringify({ light: allThemeVariables(theme, 'light'), dark: allThemeVariables(theme, 'dark') }))
      localStorage.setItem(THEME_META_KEY, JSON.stringify({ palette: theme.id, art: theme.style.art }))
      localStorage.setItem(VIEW_KEY, view)
    } catch {
      // Storage unavailable (private mode): the IndexedDB setting still applies after load.
    }
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [appearance, themeId, view, ready])
}
