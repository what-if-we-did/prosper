import { useEffect } from 'react'
import type { Appearance } from '../data/settingsRepository'

const BAR = { light: '#f6f3e9', dark: '#151b17' }

/** Apply the appearance preference to <html data-theme> and the browser chrome colour. */
export function useAppearance(appearance: Appearance): void {
  useEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      if (appearance === 'system') delete root.dataset.theme
      else root.dataset.theme = appearance
      const dark = appearance === 'dark' || (appearance === 'system' && media.matches)
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? BAR.dark : BAR.light)
    }
    apply()
    try {
      localStorage.setItem('prosper.appearance', appearance)
    } catch {
      // Storage unavailable (private mode): the IndexedDB setting still applies after load.
    }
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [appearance])
}
