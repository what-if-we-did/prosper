import { createContext, useContext } from 'react'
import { listEntriesBetween } from '../../data/journalRepository'
import { useLiveQuery } from '../../data/useLiveQuery'
import type { JournalEntry } from '../../domain/journal'
import { shiftLocalDate } from '../../lib/dates'

/**
 * The last 30 days of entries, newest first, read once for a whole screen.
 * Dexie copies a live query's results for every reader, so several cards each
 * reading the same month froze the screen after every one-tap log.
 */
export const Shared = createContext<{ today: string; entries: JournalEntry[] | undefined } | null>(null)

export const read = (today: string) => listEntriesBetween(shiftLocalDate(today, -30), today)

/** The screen's shared list, or its own read outside a provider. Never change the array in place. */
export function useRecent(today: string): JournalEntry[] | undefined {
  const shared = useContext(Shared)
  const provided = shared?.today === today
  // null, not undefined: nothing to load here, so it is never reported as stalled.
  const own = useLiveQuery(() => (provided ? Promise.resolve(null) : read(today)), [today, provided])
  return provided ? shared.entries : (own ?? undefined)
}
