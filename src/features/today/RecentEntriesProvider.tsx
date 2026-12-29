import type { ReactNode } from 'react'
import { useLiveQuery } from '../../data/useLiveQuery'
import { toLocalDate } from '../../lib/dates'
import { read, Shared } from './recentEntries'

export function RecentEntriesProvider({ children }: { children: ReactNode }) {
  const today = toLocalDate()
  const entries = useLiveQuery(() => read(today), [today])
  return <Shared.Provider value={{ today, entries }}>{children}</Shared.Provider>
}
