import { useLiveQuery } from '../../data/useLiveQuery'
import { useEffect, useState } from 'react'
import { listEntriesBetween } from '../../data/journalRepository'
import { listLinks, listOverrides, listPlanned, listPlans } from '../../data/athleticRepository'
import { addDays, expandOccurrences, localTime, type Occurrence } from '../../domain/athletic/schedule'
import { associationMap, type Association, type EntryLink, type PlannedItem } from '../../domain/athletic/timeline'
import type { JournalEntry } from '../../domain/journal'

export interface FuelingData {
  occurrences: Occurrence[]
  entries: JournalEntry[]
  links: EntryLink[]
  planned: PlannedItem[]
  associations: Map<string, Association[]>
  /** Range shown (epoch ms), [from, to). */
  range: { from: number; to: number }
}

/**
 * Sessions, journal entries, links and planned items for local days
 * [from, to]. Occurrences and entries are loaded one day either side so
 * windows that cross midnight (late practice, early recovery) are complete.
 */
export function useFueling(from: string, to: string): FuelingData | undefined {
  return useLiveQuery(async () => {
    const [plans, overrides, links, planned, entries] = await Promise.all([listPlans(), listOverrides(), listLinks(), listPlanned(), listEntriesBetween(addDays(from, -1), addDays(to, 1))])
    const occurrences = expandOccurrences(plans, overrides, addDays(from, -1), addDays(to, 1))
    return {
      occurrences,
      entries,
      links,
      planned: planned.filter((p) => p.date >= addDays(from, -1) && p.date <= addDays(to, 1)),
      associations: associationMap(entries, occurrences, links),
      range: { from: localTime(from, '00:00'), to: localTime(addDays(to, 1), '00:00') },
    }
  }, [from, to])
}

/** The current time, refreshed every minute (for "up next"). */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])
  return now
}

export function timeText(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

export function relativeText(ms: number, now: number): string {
  const min = Math.round((ms - now) / 60_000)
  if (min <= 0) return 'now'
  if (min < 60) return `in ${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return `in ${h} h${m ? ` ${m} min` : ''}`
}

export function sessionTitle(o: Pick<Occurrence, 'sport' | 'type'>): string {
  const t = { practice: 'practice', conditioning: 'conditioning', strength: 'strength training', competition: 'competition', tournament: 'event', recovery: 'recovery', rest: 'rest day' }[o.type]
  return `${o.sport} ${t}`
}
