import { useLiveQuery } from '../../data/useLiveQuery'
import { useState } from 'react'
import { listFavorites, listTemplates } from '../../data/savedRepository'
import { useSettings } from '../../data/useSettings'
import type { JournalEntry } from '../../domain/journal'
import { relogDraft } from '../../domain/saved'
import { Sheet } from '../../ui/Sheet'
import { EntryForm } from './EntryForm'
import { JournalHeader } from './JournalParts'
import { RecipeForm } from './RecipeForm'
import { QuickLog } from '../today/QuickLog'

/**
 * Journal → Saved: favorites, saved meals and recent foods. Picking a food
 * opens the entry form, a saved meal opens a meal review: nothing is logged
 * until it is confirmed there.
 */
export function JournalSaved() {
  const settings = useSettings()
  const data = settings.view === 'data'
  const [pick, setPick] = useState<{ key: number; entry: JournalEntry } | null>(null)
  const [recipe, setRecipe] = useState(false)
  const any = useLiveQuery(async () => (await listFavorites()).length + (await listTemplates()).length, [])

  return (
    <div className={data ? 'page journal journal--data saved' : 'page journal saved'}>
      <JournalHeader />
      <p className="note" style={{ margin: 0 }}>Tap a food or meal to review it before it’s logged. Favorites and saved meals are kept on this device.</p>
      <button type="button" className="btn btn--secondary" onClick={() => setRecipe(true)}>
        New recipe
      </button>
      <div className="saved__grid">
        <QuickLog sections onPick={(entry) => setPick({ key: Date.now(), entry })} />
      </div>
      {any === 0 && (
        <section className="card">
          <h2 className="card__title">Nothing saved yet</h2>
          <p className="note">Favorite a food from an entry, or save a meal from Meal review or a logged meal’s “Save as meal”.</p>
        </section>
      )}
      <Sheet open={recipe} title="New recipe" onClose={() => setRecipe(false)} confirmDiscard>
        {recipe && <RecipeForm onDone={() => setRecipe(false)} />}
      </Sheet>
      <Sheet open={!!pick} title="Log again" onClose={() => setPick(null)}>
        {pick && (
          <EntryForm
            key={pick.key}
            mode="new"
            prior={pick.entry}
            initial={relogDraft(pick.entry)}
            showActivity={settings.showActivityContext}
            onSaved={() => setPick(null)}
            onCancel={() => setPick(null)}
          />
        )}
      </Sheet>
    </div>
  )
}
