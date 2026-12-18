import type { JournalEntry } from './journal'

/** Distinct foods logged recently, most recent first (by barcode, else name). */
export function recentDistinct(entries: JournalEntry[], limit = 8): JournalEntry[] {
  const seen = new Set<string>()
  const out: JournalEntry[] = []
  for (const e of entries) {
    if (e.kind === 'supplement') continue // food shortcuts never offer supplements
    if (e.food.name === 'Water' && e.food.identification.method === 'manual') continue
    const key = e.food.gtin ?? e.food.name.trim().toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(e)
    if (out.length >= limit) break
  }
  return out
}
