import { describe, expect, it } from 'vitest'
import { shiftLocalDate, toLocalDate } from '../lib/dates'
import type { JournalEntry } from './journal'
import { buildManualEntry } from './manualEntry'
import type { Profile } from './profile'
import { shortfalls } from './shortfalls'

const today = toLocalDate()
const days = [1, 2, 3, 4, 5, 6].map((ago): JournalEntry => {
  const at = new Date(`${shiftLocalDate(today, -ago)}T12:00:00`).toISOString()
  const e = buildManualEntry({ name: 'Bagel', kind: 'food', quantity: 1, unit: 'serving', consumedAt: at, nutrients: { fiber: '3' }, fromLabel: false })
  return { ...e, id: String(ago), schemaVersion: 4, localDate: shiftLocalDate(today, -ago), createdAt: at, updatedAt: at } as JournalEntry
})
const adult = { ageYears: 35, sex: 'female', restrictions: [], dietaryPreferences: [] } as unknown as Profile

describe('what you are short on', () => {
  it('names what is often low and what cannot be judged', () => {
    const r = shortfalls(days, today, adult)
    expect(r.low.map((p) => p.key)).toEqual(['fiber'])
    expect(r.unjudged).toContain('vitaminA')
  })

  it('compares nothing for a minor or without an age', () => {
    for (const ageYears of [15, undefined]) expect(shortfalls(days, today, { ...adult, ageYears })).toEqual({ low: [], unjudged: [] })
  })
})
