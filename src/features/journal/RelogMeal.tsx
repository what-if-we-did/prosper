import { useState } from 'react'
import { saveMeal } from '../../data/mealRepository'
import { saveTemplate } from '../../data/savedRepository'
import type { JournalEntry } from '../../domain/journal'
import { mealEntries, type MealDraft } from '../../domain/meal'
import { itemFromEntry, mealFromItems, type MealTemplate } from '../../domain/saved'
import { newId } from '../../lib/id'
import { MealReview } from '../scan/MealBuilder'

/**
 * Log a saved meal or a past meal again: a review of copies of its items at
 * the current time. Nothing is written until Save meal; item ids are fixed
 * when the review opens, so a double tap or retry never duplicates entries.
 */
export function RelogMeal({ initial, onDone }: { initial: MealDraft; onDone: () => void }) {
  const [meal, setMeal] = useState(initial)
  return (
    <MealReview
      meal={meal}
      onChange={setMeal}
      title="Log meal"
      onSave={async () => {
        await saveMeal(meal)
        onDone()
      }}
      onDiscard={onDone}
    />
  )
}

/** Edit a saved meal. Only the template changes; meals already logged from it stay as they were. */
export function TemplateEditor({ template, onDone }: { template: MealTemplate; onDone: () => void }) {
  const [name, setName] = useState(template.name)
  const [meal, setMeal] = useState<MealDraft>(() => ({
    ...mealFromItems(template.items, { meal: template.id, item: newId }, { occasion: template.occasion }),
    editing: true,
  }))
  return (
    <MealReview
      meal={meal}
      onChange={setMeal}
      title="Edit saved meal"
      saveLabel="Save changes"
      showTime={false}
      header={
        <label className="field">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </label>
      }
      onSave={async () => {
        const items = mealEntries(meal).map((e) => itemFromEntry(e as unknown as JournalEntry))
        await saveTemplate({ id: template.id, name, occasion: meal.occasion, items })
        onDone()
      }}
      onDiscard={onDone}
    />
  )
}
