import { useState, type FormEvent } from 'react'
import { saveRecipe } from '../../data/savedRepository'
import { useSettings } from '../../data/useSettings'
import type { EntryDraft, PortionChoice } from '../../domain/entryDraft'
import { recipeItem } from '../../domain/recipe'
import { parseQuantity } from '../../domain/units'
import { useSaveError } from '../../ui/useSaveError'
import { FoodSearch } from './FoodSearch'

/** Ingredients and how many servings they make; saved as one food to log by the serving. */
export function RecipeForm({ onDone }: { onDone: () => void }) {
  const { measurement } = useSettings()
  const [name, setName] = useState('')
  const [servings, setServings] = useState('4')
  const [query, setQuery] = useState('')
  const [parts, setParts] = useState<{ id: number; amount: string; draft: EntryDraft }[]>([])
  const [taken, setTaken] = useState(false)
  const { error, attempt } = useSaveError()
  const ready = name.trim() && parts.length > 0 && parseQuantity(servings) > 0 && parts.every((p) => parseQuantity(p.amount) > 0)

  const change = (id: number, patch: (p: (typeof parts)[number]) => (typeof parts)[number]) => setParts((all) => all.map((p) => (p.id === id ? patch(p) : p)))

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!ready) return
    await attempt('That couldn’t be saved. What you entered is still here; try again.', async () => {
      const saved = await saveRecipe(recipeItem(name, parts.map((p) => ({ ...p.draft, quantity: parseQuantity(p.amount) })), parseQuantity(servings)))
      if (saved) onDone()
      else setTaken(true)
    })
  }

  return (
    <form className="form" onSubmit={save}>
      <label className="field">
        Recipe name
        <input value={name} onChange={(e) => (setName(e.target.value), setTaken(false))} placeholder="e.g. Turkey chili" autoComplete="off" />
      </label>
      {parts.length > 0 && (
        <ul className="recipe" aria-label="Ingredients">
          {parts.map((p) => (
            <li key={p.id}>
              <strong>{p.draft.name}</strong>
              <div className="recipe__row">
                <input inputMode="decimal" aria-label={`Amount of ${p.draft.name}`} value={p.amount} onChange={(e) => change(p.id, (x) => ({ ...x, amount: e.target.value }))} />
                {p.draft.reference ? (
                  <select
                    aria-label={`Unit for ${p.draft.name}`}
                    value={p.draft.portion.type === 'option' ? String(p.draft.portion.index) : 'g'}
                    onChange={(e) => {
                      const portion: PortionChoice = e.target.value === 'g' ? { type: 'g' } : { type: 'option', index: Number(e.target.value) }
                      change(p.id, (x) => ({ ...x, amount: portion.type === 'g' ? '100' : '1', draft: { ...x.draft, portion } }))
                    }}
                  >
                    {p.draft.reference.servings.map((s, i) => (
                      <option key={s.label} value={i}>
                        {s.label}
                      </option>
                    ))}
                    <option value="g">{p.draft.reference.basis === 'per-100ml' ? 'mL' : 'grams'}</option>
                  </select>
                ) : (
                  <span className="muted">servings</span>
                )}
                <button type="button" className="btn btn--ghost" aria-label={`Remove ${p.draft.name}`} onClick={() => setParts((all) => all.filter((x) => x.id !== p.id))}>
                  ✕
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <label className="field">
        Add an ingredient
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search, e.g. black beans" autoComplete="off" />
      </label>
      <FoodSearch
        query={query}
        system={measurement}
        onPick={(draft) => {
          setParts((all) => [...all, { id: Date.now(), amount: String(draft.quantity), draft }])
          setQuery('')
        }}
      />
      <label className="field">
        Makes how many servings?
        <input inputMode="decimal" value={servings} onChange={(e) => setServings(e.target.value)} />
      </label>
      <p className="note" style={{ margin: 0 }}>A nutrient is shown only when every ingredient lists it.</p>
      {taken && <p className="note" role="alert">You already have a saved food with that name.</p>}
      {error && <p className="note model__error" role="alert">{error}</p>}
      <div className="form__actions row">
        <button type="submit" className="btn" disabled={!ready}>
          Save recipe
        </button>
      </div>
    </form>
  )
}
