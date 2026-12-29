import { useMemo } from 'react'
import { useSettings } from '../../data/useSettings'
import { shortfalls } from '../../domain/shortfalls'
import { useRecent } from './recentEntries'

/** True when ShortOn lists something, so nothing beside it should say there is no focus. */
export function useHasShortfalls(today: string): boolean {
  const { profile } = useSettings()
  const entries = useRecent(today)
  return useMemo(() => Boolean(entries && shortfalls(entries, today, profile).low.length), [entries, today, profile])
}
