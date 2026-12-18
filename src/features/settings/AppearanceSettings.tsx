import { useEffect, useState, type CSSProperties } from 'react'
import { saveSetting } from '../../data/settingsRepository'
import { useSettings } from '../../data/useSettings'
import { MAX_HYDRATION_SHORTCUTS, formatVolume, hydrationShortcuts, mlToFluidInput, parseShortcut, fluidUnitLabel } from '../../domain/measurement'
import { SELECTABLE_THEMES, themeById } from '../../styles/themes'
import { ArtThumb } from '../../ui/art'
import { ViewToggle } from '../../ui/ViewToggle'

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

function useDark(appearance: string): boolean {
  const [systemDark, setSystemDark] = useState(() => darkQuery().matches)
  useEffect(() => {
    const media = darkQuery()
    const on = () => setSystemDark(media.matches)
    media.addEventListener('change', on)
    return () => media.removeEventListener('change', on)
  }, [])
  return appearance === 'dark' || (appearance === 'system' && systemDark)
}

/** Settings → Appearance: theme, light / dark / system, and Visual / Data view (all independent of each other). */
export function AppearanceSettings() {
  const settings = useSettings()
  const mode = useDark(settings.appearance) ? 'dark' : 'light'
  // Retired themes (overhaul 01) stay listed only while chosen; picking another removes them from the list.
  const current = themeById(settings.theme)
  const themes = current.legacy ? [...SELECTABLE_THEMES, current] : SELECTABLE_THEMES
  return (
    <section className="card form" aria-labelledby="look-title">
      <h2 className="card__title" id="look-title">Appearance</h2>
      <div className="field">
        View
        <ViewToggle view={settings.view} label="View" />
        <span className="note" style={{ margin: 0, fontWeight: 400 }}>
          Visual is spacious and illustrated; Data is compact, with numbers first. Theme, light or dark, and view are independent. The view switch is also at the top of every screen.
        </span>
      </div>
      <div className="field">
        Light or dark
        <div className="segmented" role="radiogroup" aria-label="Light or dark">
          {(['system', 'light', 'dark'] as const).map((a) => (
            <button key={a} type="button" role="radio" aria-checked={settings.appearance === a} className="segmented__opt" onClick={() => saveSetting('appearance', a)}>
              {a === 'system' ? 'System' : a === 'light' ? 'Light' : 'Dark'}
            </button>
          ))}
        </div>
      </div>
      <span className="setchoice__label">Theme</span>
      <div className="themes" role="radiogroup" aria-label="Theme">
        {themes.map((t) => {
          const p = t[mode]
          const style = {
            '--swatch-bg': p.bg,
            '--swatch-border': p.border,
            '--swatch-text': p.text,
            '--swatch-muted': p['text-muted'],
            '--swatch-primary': p.primary,
          } as CSSProperties
          return (
            <button key={t.id} type="button" role="radio" aria-checked={settings.theme === t.id} className="theme" style={style} onClick={() => saveSetting('theme', t.id)}>
              <ArtThumb theme={t} mode={mode} />
              <span className="theme__swatches" aria-hidden="true">
                {[p.surface, p.primary, p.accent, p['surface-alt']].map((c, i) => (
                  <span key={i} style={{ background: c }} />
                ))}
              </span>
              <span className="theme__name">{t.name}{settings.theme === t.id ? ' ✓' : ''}</span>
              <span className="theme__desc">{t.legacy ? `Retired: ${t.description}. Choose Floral or Alpine for the new look.` : t.description}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

/** Water shortcuts shown on Today, typed in the user's units and stored in mL. */
export function HydrationSettings() {
  const settings = useSettings()
  const system = settings.measurement
  const current = hydrationShortcuts(settings)
  const [text, setText] = useState('')
  const [error, setError] = useState(false)
  const store = (list: number[]) => saveSetting('hydrationShortcuts', list)
  return (
    <div className="field">
      Water shortcuts on Today
      <div className="chips" role="group" aria-label="Water shortcuts">
        {current.map((ml, i) => (
          <span key={`${ml}-${i}`} className="chip">
            {formatVolume(ml, system).text}
            {current.length > 1 && (
              <button type="button" className="btn btn--ghost" style={{ minHeight: 32, padding: '0 4px' }} aria-label={`Remove ${formatVolume(ml, system).text}`} onClick={() => void store(current.filter((_, j) => j !== i))}>
                ✕
              </button>
            )}
          </span>
        ))}
      </div>
      {current.length < MAX_HYDRATION_SHORTCUTS && (
        <form
          className="row"
          style={{ flexWrap: 'nowrap' }}
          onSubmit={(e) => {
            e.preventDefault()
            const ml = parseShortcut(text, system)
            setError(ml === null)
            if (ml === null || current.includes(ml)) return
            void store([...current, ml].sort((a, b) => a - b))
            setText('')
          }}
        >
          <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder={system === 'us' ? 'e.g. 16.9' : 'e.g. 500'} aria-label={`New shortcut in ${fluidUnitLabel(system)}`} />
          <span className="note" style={{ margin: 0, alignSelf: 'center' }}>{fluidUnitLabel(system)}</span>
          <button type="submit" className="btn btn--secondary">Add</button>
        </form>
      )}
      {error && <p className="note model__error" role="alert">Enter an amount between {mlToFluidInput(10, system)} and {mlToFluidInput(3000, system)} {fluidUnitLabel(system)}.</p>}
    </div>
  )
}
