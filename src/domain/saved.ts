/**
 * Everyday shortcuts (1E): favorites, saved meal templates, remembered
 * portions and recognition corrections. Saved items are copies, so editing a
 * favorite or template never touches the journal, and editing the journal
 * never changes a template. Nothing here logs anything by itself: every
 * shortcut opens a form or review that the user confirms.
 */
import { draftFromEntry, occasionFor, type EntryDraft, type PortionChoice } from './entryDraft'
import type { JournalEntry, MealOccasion } from './journal'
import { newMeal, type MealDraft } from './meal'

/** A food or drink as logged, without its time or meal: what a shortcut re-logs. */
export type SavedItem = Pick<JournalEntry, 'kind' | 'food' | 'serving' | 'nutrients' | 'hydration' | 'reference' | 'provenance'>

export interface Favorite {
  id: string
  /** Same food, same key (see `foodKey`): one favorite per food. */
  key: string
  item: SavedItem
  createdAt: string
  updatedAt: string
}

export interface MealTemplate {
  id: string
  name: string
  occasion?: MealOccasion
  items: SavedItem[]
  createdAt: string
  updatedAt: string
}

export interface PortionMemory {
  key: string
  quantity: number
  portion: PortionChoice
  /** Label of the chosen household portion, matched again by label. */
  label?: string
  updatedAt: string
}

/** The user chose `to` when recognition's first answer was `from`. */
export interface Correction {
  key: string
  from: string
  to: string
  count: number
  updatedAt: string
}

/** Identity of a food across entries: reference record, else barcode, else name. */
export function foodKey(x: { reference?: { source: string; id: string }; food?: { gtin?: string; name: string }; name?: string }): string {
  if (x.reference) return `ref:${x.reference.source}:${x.reference.id}`
  if (x.food?.gtin) return `gtin:${x.food.gtin}`
  return `name:${(x.food?.name ?? x.name ?? '').trim().toLowerCase()}`
}

export function itemFromEntry(e: JournalEntry): SavedItem {
  const { kind, food, serving, nutrients, hydration, reference, provenance } = e
  // amountSource describes one logging occasion, not the food.
  const { amountSource: _a, ...rest } = serving
  return structuredClone({ kind, food: { ...food, identification: { ...food.identification, status: 'confirmed' as const } }, serving: rest, nutrients, hydration, reference, provenance })
}

/** A saved item as a (never stored) entry, so the existing form and draft code can re-log it. */
export function entryFromItem(item: SavedItem, consumedAt = new Date().toISOString()): JournalEntry {
  return { ...structuredClone(item), id: '', schemaVersion: 0, consumedAt, localDate: '', createdAt: consumedAt, updatedAt: consumedAt }
}

/** A new log of an old entry: a drink that had no fluid may now take it from its portion. */
function newLogDraft(e: JournalEntry): EntryDraft {
  const { fluidMl, ...d } = draftFromEntry(e)
  return fluidMl ? { ...d, fluidMl } : d
}

/** Draft for logging a saved item now (the form still asks for confirmation). */
export function draftFromItem(item: SavedItem, consumedAt = new Date().toISOString()): EntryDraft {
  return { ...newLogDraft(entryFromItem(item, consumedAt)), consumedAt, occasion: occasionFor(consumedAt) }
}

/** Re-log a previous entry now, with the same food, portion and reference (the form confirms). */
export function relogDraft(e: JournalEntry): EntryDraft {
  const now = new Date().toISOString()
  return { ...newLogDraft(e), consumedAt: now, occasion: occasionFor(now) }
}

/**
 * A new meal draft from saved items or past entries: fresh ids, the current
 * time. Saving it twice rewrites the same entries (item keys are fixed here).
 */
export function mealFromItems(items: SavedItem[], ids: { meal: string; item: () => string }, opts: { consumedAt?: string; occasion?: MealOccasion } = {}): MealDraft {
  const consumedAt = opts.consumedAt ?? new Date().toISOString()
  const meal = newMeal(ids.meal, consumedAt, opts.occasion ?? occasionFor(consumedAt))
  meal.items = items.map((item) => ({ key: ids.item(), draft: draftFromItem(item, consumedAt), addedAt: consumedAt, prior: entryFromItem(item, consumedAt) }))
  return meal
}


export function defaultTemplateName(entries: Pick<JournalEntry, 'food' | 'occasion'>[]): string {
  const names = entries.map((e) => e.food.name).slice(0, 2).join(' & ')
  return (entries.length > 2 ? `${names} +${entries.length - 2}` : names).slice(0, 60) || 'My meal'
}

// ---------- remembered portions ----------

/** What to remember from an entry the user saved; suggested (untouched) portions are not remembered. */
export function portionFromEntry(e: JournalEntry, now = new Date().toISOString()): PortionMemory | null {
  if (e.serving.amountSource === 'suggested' || !(e.serving.quantity > 0)) return null
  const d = draftFromEntry(e)
  const label = d.portion.type === 'option' ? d.reference?.servings[d.portion.index]?.label : undefined
  return { key: foodKey(e), quantity: d.quantity, portion: d.portion, ...(label ? { label } : {}), updatedAt: now }
}

/** Apply a remembered portion to a fresh draft of the same food, when it still fits the food's portions. */
export function applyPortion(d: EntryDraft, m: PortionMemory | undefined | null): EntryDraft {
  if (!m || !(m.quantity > 0)) return d
  if (m.portion.type === 'option') {
    const index = d.reference?.servings.findIndex((s) => s.label === m.label) ?? -1
    return index >= 0 ? { ...d, quantity: m.quantity, portion: { type: 'option', index } } : d
  }
  if (m.portion.type === 'g' && !d.reference) return d
  return { ...d, quantity: m.quantity, portion: m.portion }
}

// ---------- recognition corrections ----------

/**
 * Reorder recognition candidates using the user's earlier explicit
 * corrections: if the model's first answer was corrected to another label
 * before, and that label is among the model's own candidates now, it moves
 * first. Labels the model does not propose are never added, and other first
 * answers are left alone.
 */
export function applyCorrections<C extends { labelId: string }>(candidates: C[], corrections: Correction[]): { candidates: C[]; corrected: boolean } {
  const top = candidates[0]
  if (!top) return { candidates, corrected: false }
  const best = corrections
    .filter((c) => c.from === top.labelId && c.to !== top.labelId)
    .sort((a, b) => b.count - a.count || b.updatedAt.localeCompare(a.updatedAt))
    .find((c) => candidates.some((x) => x.labelId === c.to))
  if (!best) return { candidates, corrected: false }
  const i = candidates.findIndex((x) => x.labelId === best.to)
  return { candidates: [candidates[i], ...candidates.slice(0, i), ...candidates.slice(i + 1)], corrected: true }
}

export const correctionKey = (from: string, to: string) => `${from}>${to}`
