/**
 * Meal building (multiple-item logging): a draft of confirmed items that is
 * saved as individual journal entries sharing one `meal.id`.
 *
 * Pure functions only; persistence is in data/mealRepository.ts.
 */
import { draftToEntry, type EntryDraft } from './entryDraft'
import type { JournalEntry, MealOccasion, NewJournalEntry } from './journal'
import { summarize, type DaySummary } from './summary'

export interface MealItem {
  /** Stable id; becomes the journal entry id, so saving twice never duplicates. */
  key: string
  draft: EntryDraft
  /** What the capture was (barcode, recognition label…), for accidental-duplicate checks. */
  captureKey?: string
  addedAt: string
  /** Portion proposed by Prosper and not changed by the user. */
  suggestedPortion?: boolean
  /** The saved entry, when editing an existing meal. */
  prior?: JournalEntry
}

export interface MealDraft {
  /** Becomes `meal.id` on every entry. */
  id: string
  consumedAt: string
  occasion?: MealOccasion
  items: MealItem[]
  /** Editing a saved meal (its entries are replaced on save). */
  editing?: boolean
  updatedAt: string
}

/** The same capture again within this window is treated as accidental. */
export const DUPLICATE_WINDOW_MS = 10_000

export function newMeal(id: string, consumedAt: string, occasion?: MealOccasion): MealDraft {
  return { id, consumedAt, occasion, items: [], updatedAt: consumedAt }
}

export type AddResult = { meal: MealDraft; added: true } | { meal: MealDraft; added: false; duplicateOf: MealItem }

/**
 * Add a confirmed item. A capture with the same key as an item added in the
 * last few seconds is refused as an accidental duplicate (e.g. the scanner
 * reading the same barcode again) unless `intentional` (the user chose "Add
 * another").
 */
export function addItem(meal: MealDraft, item: MealItem, opts: { intentional?: boolean; now?: number } = {}): AddResult {
  if (item.captureKey && !opts.intentional) {
    const now = opts.now ?? Date.parse(item.addedAt)
    const dup = meal.items.find((i) => i.captureKey === item.captureKey && now - Date.parse(i.addedAt) < DUPLICATE_WINDOW_MS)
    if (dup) return { meal, added: false, duplicateOf: dup }
  }
  return { meal: touch({ ...meal, items: [...meal.items, item] }), added: true }
}

export function removeItem(meal: MealDraft, key: string): MealDraft {
  return touch({ ...meal, items: meal.items.filter((i) => i.key !== key) })
}

/** Replace an item's draft (edited or swapped for another food). */
export function replaceItem(meal: MealDraft, key: string, draft: EntryDraft, opts: { userPortion?: boolean } = {}): MealDraft {
  return touch({
    ...meal,
    items: meal.items.map((i) => (i.key === key ? { ...i, draft, suggestedPortion: opts.userPortion ? false : i.suggestedPortion } : i)),
  })
}

/** Quick portion change from the review list; the amount becomes the user's. */
export function setItemQuantity(meal: MealDraft, key: string, quantity: number): MealDraft {
  if (!(quantity > 0)) return meal
  return touch({
    ...meal,
    items: meal.items.map((i) => (i.key === key ? { ...i, draft: { ...i.draft, quantity }, suggestedPortion: false } : i)),
  })
}

/**
 * Whole-meal portion change: every item's own quantity is multiplied by
 * `factor`, so nutrients rescale through each item's existing portion logic and
 * individual edits keep their proportions. A portion Prosper suggested stays
 * marked as suggested (scaling a guess does not make it measured).
 */
export function scaleMeal(meal: MealDraft, factor: number): MealDraft {
  if (!(factor > 0) || factor === 1 || !Number.isFinite(factor)) return meal
  return touch({
    ...meal,
    items: meal.items.map((i) => ({ ...i, draft: { ...i.draft, quantity: Math.round(i.draft.quantity * factor * 10000) / 10000 } })),
  })
}

/** One step up or down an item's own amount (grams in tens, servings in halves or quarters). */
export function stepQuantity(d: EntryDraft, dir: 1 | -1): number {
  const q = d.quantity
  const metric = d.portion.type === 'g' || (d.portion.type === 'unit' && (d.portion.unit === 'g' || d.portion.unit === 'ml'))
  const small = !metric && (dir > 0 ? q < 1 : q <= 1)
  const next = Math.round((q + dir * (metric ? 10 : small ? 0.25 : 0.5)) * 100) / 100
  return next > 0 ? next : q
}

function touch(meal: MealDraft): MealDraft {
  return { ...meal, updatedAt: new Date().toISOString() }
}

/** Journal entries for the meal: each item keeps its own values; time and occasion are the meal's. */
export function mealEntries(meal: MealDraft): Array<NewJournalEntry & { id: string }> {
  return meal.items.map((item) => {
    const draft = { ...item.draft, consumedAt: meal.consumedAt, occasion: meal.occasion }
    const entry = draftToEntry(draft, item.prior)
    return {
      ...entry,
      id: item.key,
      serving: { ...entry.serving, amountSource: item.suggestedPortion ? 'suggested' : 'user' },
      meal: { id: meal.id },
    }
  })
}

/** Combined totals, computed from the individual entries (the only place values live). */
export function mealSummary(meal: MealDraft): DaySummary {
  return summarize(mealEntries(meal) as unknown as JournalEntry[])
}

/** Group a day's entries for display: meals become one group, others stay single. Order is kept. */
export type EntryGroup = { type: 'entry'; entry: JournalEntry } | { type: 'meal'; id: string; entries: JournalEntry[] }

export function groupEntries(entries: readonly JournalEntry[]): EntryGroup[] {
  const out: EntryGroup[] = []
  const meals = new Map<string, Extract<EntryGroup, { type: 'meal' }>>()
  for (const e of entries) {
    const id = e.meal?.id
    if (!id) {
      out.push({ type: 'entry', entry: e })
      continue
    }
    const g = meals.get(id)
    if (g) g.entries.push(e)
    else {
      const ng = { type: 'meal' as const, id, entries: [e] }
      meals.set(id, ng)
      out.push(ng)
    }
  }
  // A "meal" of one entry (others deleted) reads as a plain entry.
  return out.map((g) => (g.type === 'meal' && g.entries.length === 1 ? { type: 'entry', entry: g.entries[0] } : g))
}
