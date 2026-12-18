import { useLiveQuery } from '../../data/useLiveQuery'
import { useConfirm } from '../../ui/useConfirm'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { discardMealDraft, loadMealDraft, mealForEditing, saveMeal } from '../../data/mealRepository'
import type { MealDraft } from '../../domain/meal'
import { MealReview } from '../scan/MealBuilder'

/** Edit a saved meal in place: its own entries are replaced in one transaction; nothing else is touched. */
export function MealEditor({ mealId, onDone }: { mealId: string; onDone: () => void }) {
  const [meal, setMeal] = useState<MealDraft | null>(null)
  useEffect(() => {
    let live = true
    void mealForEditing(mealId).then((m) => live && (m ? setMeal(m) : onDone()))
    return () => {
      live = false
    }
  }, [mealId, onDone])
  if (!meal) return null
  return (
    <MealReview
      meal={meal}
      onChange={setMeal}
      onSave={async () => {
        await saveMeal(meal)
        onDone()
      }}
      onDiscard={onDone}
    />
  )
}

/** A meal started on Scan and not yet saved: resume or discard it. */
export function UnfinishedMeal() {
  const draft = useLiveQuery(() => loadMealDraft(), [])
  const [confirmUi, confirm] = useConfirm()
  if (!draft || !draft.items.length) return null
  const n = draft.items.length
  return (
    <div className="tray" role="status">
      <span>Unfinished meal · {n} {n === 1 ? 'item' : 'items'}</span>
      <span className="row" style={{ flexWrap: 'nowrap' }}>
        <Link className="btn btn--secondary" to="/scan/review">Resume</Link>
        <button type="button" className="btn btn--ghost" onClick={async () => {
          if (await confirm({ title: 'Discard this unfinished meal?', body: <p>The items collected so far are removed. Nothing in your journal changes.</p>, action: 'Discard meal', danger: true })) await discardMealDraft()
        }}>
          Discard
        </button>
      </span>
      {confirmUi}
    </div>
  )
}
