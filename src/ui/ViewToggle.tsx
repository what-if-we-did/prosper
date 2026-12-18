import { saveSetting, type ViewMode } from '../data/settingsRepository'

const VIEWS: Array<[ViewMode, string]> = [
  ['visual', 'Visual'],
  ['data', 'Data'],
]

/**
 * Visual / Data presentation switch (1I-A). The same control appears at the top
 * of every screen and in Settings → Appearance; both write the one `view`
 * setting. It changes presentation only: the same data and controls are shown.
 */
export function ViewToggle({ view, label = 'View' }: { view: ViewMode; label?: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {VIEWS.map(([id, name]) => (
        <button key={id} type="button" role="radio" aria-checked={view === id} className="segmented__opt" onClick={() => void saveSetting('view', id)}>
          {name}
        </button>
      ))}
    </div>
  )
}
