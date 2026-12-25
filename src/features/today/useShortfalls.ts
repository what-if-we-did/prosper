import { listEntriesBetween } from '../../data/journalRepository'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useSettings } from '../../data/useSettings'
import { shortfalls } from '../../domain/shortfalls'
import { shiftLocalDate } from '../../lib/dates'

export const useRecent = (today: string) => useLiveQuery(() => listEntriesBetween(shiftLocalDate(today, -30), today), [today])

/** True when ShortOn lists something, so nothing beside it should say there is no focus. */
export function useHasShortfalls(today: string): boolean {
  const { profile } = useSettings()
  const entries = useRecent(today)
  return Boolean(entries && shortfalls(entries, today, profile).low.length)
}
