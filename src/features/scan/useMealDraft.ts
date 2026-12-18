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

export type DraftProblem = 'load' | 'persist' | null

/**
 * The unfinished meal, persisted on every change (IndexedDB) so it survives
 * navigation, restarts and app updates. `meal` is undefined while loading
 * (or while a failed load is retried), null when there is none.
 *
 * Writes are queued in order and awaited before a save; a failed write is
 * reported (`problem: 'persist'`) and retried, never ignored. A failed load
 * is reported (`problem: 'load'`), never shown as "no meal". The meal stays
 * in memory until its save has committed.
 */
export function useMealDraft() {
  const [meal, setMealState] = useState<MealDraft | null | undefined>(undefined)
  const [problem, setProblem] = useState<DraftProblem>(null)
  const [attempt, setAttempt] = useState(0)
  const current = useRef<MealDraft | null>(null)
  const saving = useRef(false)
  const writes = useRef<Promise<void>>(Promise.resolve())
  const dirty = useRef(false)


  /** Queue a draft write; the stored result (possibly merged with another unfinished meal) wins. */
  const persist = useCallback((m: MealDraft) => {
    dirty.current = true
    writes.current = writes.current
      .then(() => saveMealDraft(m))
      .then((stored) => {
        dirty.current = false
        setProblem((p) => (p === 'persist' ? null : p))
        if (stored.id !== m.id && current.current?.id === m.id) {
          current.current = stored
          setMealState(stored)
        }
      })
      .catch(() => setProblem('persist'))
  }, [])

  useEffect(() => {
    let live = true
    loadMealDraft()
      .then((m) => {
        if (!live) return
        // Items added before the load finished are merged into the stored meal, not lost.
        const pending = current.current
        if (pending && m && pending.id !== m.id) {
          const known = new Set(m.items.map((i) => i.key))
          const merged = { ...m, items: [...m.items, ...pending.items.filter((i) => !known.has(i.key))] }
          current.current = merged
          setMealState(merged)
          persist(merged)
        } else if (!pending) {
          current.current = m
          setMealState(m)
        }
        setProblem((p) => (p === 'load' ? null : p))
      })
      .catch(() => live && setProblem('load'))
    return () => {
      live = false
    }
  }, [attempt, persist])

  const set = useCallback((m: MealDraft | null) => {
    current.current = m
    setMealState(m)
    if (m) persist(m)
  }, [persist])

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

  /**
   * Log the meal. Resolves true only after its transaction has committed;
   * throws on failure with the meal kept (in memory and, where storage
   * allows, as the stored draft) for a retry.
   */
  const save = useCallback(async () => {
    const m = current.current
    if (!m || !m.items.length || saving.current) return false
    saving.current = true
    try {
      await writes.current
      // Make sure the draft is stored before logging, so a failure leaves it for a retry after reopening.
      if (dirty.current || problem === 'persist') {
        await saveMealDraft(m)
        dirty.current = false
        setProblem(null)
      }
      await saveMeal(m)
      clearMealPhoto()
      if (current.current?.id === m.id) {
        current.current = null
        setMealState(null)
      }
      return true
    } finally {
      saving.current = false
    }
  }, [problem])

  const discard = useCallback(async () => {
    clearMealPhoto()
    current.current = null
    setMealState(null)
    await writes.current
    await discardMealDraft()
  }, [])

  const retry = useCallback(() => {
    if (problem === 'load') setAttempt((a) => a + 1)
    else if (current.current) persist(current.current)
  }, [problem, persist])

  return { meal, set, update, add, save, discard, problem, retry }
}
