/**
 * "Your week": what was logged most and what changed against the week before.
 * Counts only; no scores, streaks or judgements. A missing day means nothing
 * was recorded, not that nothing was eaten.
 */
import { shiftLocalDate } from '../lib/dates'
import type { JournalEntry } from './journal'
import { offerable } from './usuals'

export interface Recap {
  /** Days in the last seven with at least one food entry. */
  days: number
  top: { name: string; times: number }[]
  /** Foods this week that weren't logged the week before. */
  added: string[]
  /** Foods logged at least twice the week before and not this week. */
  dropped: string[]
}

export function weekRecap(entries: JournalEntry[], today: string): Recap {
  const from = shiftLocalDate(today, -6)
  const before = shiftLocalDate(today, -13)
  // By name, so the same food logged by barcode and by typing reads as one line.
  const key = (e: JournalEntry) => e.food.name.trim().toLowerCase()
  const count = (rows: JournalEntry[]) => {
    const out = new Map<string, { name: string; times: number }>()
    for (const e of rows) {
      const row = out.get(key(e)) ?? { name: e.food.name, times: 0 }
      row.times++
      out.set(key(e), row)
    }
    return out
  }
  const food = entries.filter(offerable)
  const thisWeek = food.filter((e) => e.localDate >= from && e.localDate <= today)
  const lastWeek = food.filter((e) => e.localDate >= before && e.localDate < from)
  const now = count(thisWeek)
  const prev = count(lastWeek)
  return {
    days: new Set(thisWeek.map((e) => e.localDate)).size,
    top: [...now.values()].sort((a, b) => b.times - a.times || a.name.localeCompare(b.name)).slice(0, 3),
    // With no earlier week to compare with, nothing is "new".
    added: lastWeek.length ? [...now].filter(([k]) => !prev.has(k)).map(([, v]) => v.name).slice(0, 3) : [],
    dropped: [...prev].filter(([k, v]) => v.times >= 2 && !now.has(k)).map(([, v]) => v.name).slice(0, 3),
  }
}
