import { useLiveQuery as useDexieLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { dbGeneration, recoverQuery, reportStall, subscribeDb } from './dbRecovery'

const FAILED = Symbol('query failed')
const STALL_MS = 6000

/**
 * Drop-in for dexie-react-hooks' `useLiveQuery` with data-reliability rules:
 * - a failed query never throws into rendering (which unmounted the app) and
 *   is never turned into an empty result: it stays "not loaded" (undefined,
 *   or the caller's default) or keeps the last result for the same inputs;
 * - a failure triggers a reconnect and the query resubscribes; a query that
 *   doesn't answer for 6 s while visible triggers a connection check;
 * - every live query resubscribes after a reconnect or a date change on
 *   resume (`dbGeneration`).
 * Callers must keep treating undefined as "loading", never as "nothing".
 */
export function useLiveQuery<T>(querier: () => Promise<T> | T, deps?: unknown[]): T | undefined
export function useLiveQuery<T, D>(querier: () => Promise<T> | T, deps: unknown[], defaultResult: D): T | D
export function useLiveQuery<T, D>(querier: () => Promise<T> | T, deps: unknown[] = [], defaultResult?: D): T | D | undefined {
  const gen = useSyncExternalStore(subscribeDb, dbGeneration, dbGeneration)
  const value = useDexieLiveQuery(async () => {
    try {
      return await querier()
    } catch (e) {
      recoverQuery('live query', e)
      return FAILED
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, gen])
  const key = JSON.stringify(deps.map((d) => (typeof d === 'object' && d !== null ? (d as { id?: unknown }).id ?? '' : d)))
  const last = useRef<{ key: string; value: T } | null>(null)
  const loaded = value !== undefined && value !== FAILED
  useEffect(() => {
    if (loaded) last.current = { key, value: value as T }
  })
  useEffect(() => {
    if (loaded || document.visibilityState !== 'visible') return
    const t = setTimeout(() => reportStall('live query'), STALL_MS)
    return () => clearTimeout(t)
  }, [loaded, key, gen])
  if (loaded) return value as T
  // eslint-disable-next-line react-hooks/refs
  if (value === FAILED && last.current?.key === key) return last.current.value
  return defaultResult
}
