import { useCallback, useEffect, useRef, useState } from 'react'
import { discardMealDraft, loadMealDraft, saveMeal, saveMealDraft } from '../../data/mealRepository'
import { occasionFor, type EntryDraft } from '../../domain/entryDraft'
import { addItem, newMeal, type AddResult, type MealDraft } from '../../domain/meal'
import { newId } from '../../lib/id'
import { clearMealPhoto } from './mealPhoto'

/** Key identifying what was captured, so the same capture twice in a row is caught. */
export function captureKeyOf(d: EntryDraft): string | undefined {
  const id = d.identity
  if (!id) return undefined
  if (id.method === 'barcode') return `barcode:${id.gtin}`
  if (id.method === 'recognition') return `recognition:${id.labelId}`
  return `search:${id.source}:${id.id}`
}

/**
 * The unfinished meal, persisted on every change (IndexedDB) so it survives
 * navigation, restarts and app updates. `meal` is undefined while loading,
 * null when there is none.
 */
export function useMealDraft() {
  const [meal, setMealState] = useState<MealDraft | null | undefined>(undefined)
  const current = useRef<MealDraft | null>(null)
  const saving = useRef(false)

  useEffect(() => {
    let live = true
    loadMealDraft()
      .then((m) => {
        if (!live) return
        current.current = m
        setMealState(m)
      })
      .catch(() => live && setMealState(null))
    return () => {
      live = false
    }
  }, [])

  const set = useCallback((m: MealDraft | null) => {
    current.current = m
    setMealState(m)
    if (m) void saveMealDraft(m)
  }, [])

  const update = useCallback((fn: (m: MealDraft) => MealDraft) => {
    const now = new Date().toISOString()
    set(fn(current.current ?? newMeal(newId(), now, occasionFor(now))))
  }, [set])

  const add = useCallback(
    (draft: EntryDraft, opts: { intentional?: boolean; suggestedPortion?: boolean } = {}): AddResult => {
      const now = new Date().toISOString()
      const base = current.current ?? newMeal(newId(), now, occasionFor(now))
      const res = addItem(
        base,
        { key: newId(), draft, captureKey: captureKeyOf(draft), addedAt: now, ...(opts.suggestedPortion ? { suggestedPortion: true } : {}) },
        { intentional: opts.intentional },
      )
      if (res.added) set(res.meal)
      return res
    },
    [set],
  )

  const save = useCallback(async () => {
    const m = current.current
    if (!m || !m.items.length || saving.current) return false
    saving.current = true
    try {
      await saveMeal(m)
      clearMealPhoto()
      current.current = null
      setMealState(null)
      return true
    } finally {
      saving.current = false
    }
  }, [])

  const discard = useCallback(async () => {
    clearMealPhoto()
    current.current = null
    setMealState(null)
    await discardMealDraft()
  }, [])

  return { meal, set, update, add, save, discard }
}
