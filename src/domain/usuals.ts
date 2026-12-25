/**
 * One-tap logging: what this person usually has at a time of day, taken only
 * from their own journal. Nothing here is inferred or recommended.
 */
import { shiftLocalDate } from '../lib/dates'
import { draftToEntry, occasionFor } from './entryDraft'
import type { JournalEntry, MealOccasion, NewJournalEntry } from './journal'
import { relogDraft } from './saved'

const isWater = (e: JournalEntry) => e.food.name === 'Water' && e.food.identification.method === 'manual'
/** Food and drink worth offering again (water has its own button; supplements have routines). */
const offerable = (e: JournalEntry) => e.kind !== 'supplement' && !isWater(e)
const keyOf = (e: JournalEntry) => e.food.gtin ?? e.food.name.trim().toLowerCase()
export const occasionOf = (e: JournalEntry): MealOccasion => e.occasion ?? occasionFor(e.consumedAt)

/**
 * Distinct foods, most often logged at this time of day first, then most
 * recent. Each is the latest entry at this time of day (so its portion is the
 * usual one here), else the latest overall.
 */
export function usuals(entries: JournalEntry[], occasion: MealOccasion, limit = 4): JournalEntry[] {
  const found = new Map<string, { entry: JournalEntry; here: number }>()
  for (const e of [...entries].filter(offerable).sort((a, b) => b.consumedAt.localeCompare(a.consumedAt))) {
    const here = occasionOf(e) === occasion ? 1 : 0
    const have = found.get(keyOf(e))
    if (!have) found.set(keyOf(e), { entry: e, here })
    else {
      if (here && !have.here) have.entry = e
      have.here += here
    }
  }
  return [...found.values()]
    .sort((a, b) => b.here - a.here || b.entry.consumedAt.localeCompare(a.entry.consumedAt))
    .slice(0, limit)
    .map((f) => f.entry)
}

/** Yesterday's food for this time of day, unless something is already logged for it today. */
export function sameAsYesterday(entries: JournalEntry[], today: string, occasion: MealOccasion): JournalEntry[] {
  const at = (date: string) => entries.filter((e) => e.localDate === date && offerable(e) && occasionOf(e) === occasion)
  return at(today).length ? [] : at(shiftLocalDate(today, -1)).sort((a, b) => a.consumedAt.localeCompare(b.consumedAt))
}

/** A new entry for now: same food and portion. Notes, photos and training context belong to the old one. */
export function logAgain(e: JournalEntry, now = new Date().toISOString(), meal?: { id: string }): NewJournalEntry {
  const draft = { ...relogDraft(e), consumedAt: now, occasion: occasionFor(now), activityTiming: undefined }
  const { notes: _notes, photoId: _photo, activity: _activity, ...entry } = draftToEntry(draft, e)
  return meal ? { ...entry, meal } : entry
}
