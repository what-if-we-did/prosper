/**
 * IndexedDB connection recovery and local diagnostics.
 *
 * Mobile browsers can drop or wedge an IndexedDB connection (memory pressure
 * while the camera and recognition models run, backgrounding, WebKit's
 * "Connection to Indexed Database server lost"). Dexie reopens only when a
 * transaction can't even be created; a connection whose transactions fail
 * afterwards stays broken until the page reloads. Here a failed operation is
 * retried once after closing and reopening the same database — never
 * deleting, clearing or recreating it — and live queries resubscribe.
 *
 * Diagnostics are event names, error names and timings only (no records,
 * food names or amounts), kept in localStorage on this device.
 */
import { getDatabase } from './db'

export type DbStatus = 'ok' | 'recovering' | 'failed'

const DIAG_KEY = 'prosper.storage-diagnostics'
const DIAG_MAX = 40

export interface DiagEvent {
  at: string
  event: string
  error?: string
  ms?: number
  hidden?: boolean
}

export function logDiag(event: string, extra: Omit<DiagEvent, 'at' | 'event'> = {}): void {
  try {
    const list = readDiagnostics()
    list.push({ at: new Date().toISOString(), event, ...extra, ...(typeof document !== 'undefined' && document.visibilityState === 'hidden' ? { hidden: true } : {}) })
    localStorage.setItem(DIAG_KEY, JSON.stringify(list.slice(-DIAG_MAX)))
  } catch {
    // Diagnostics are best effort.
  }
}

export function readDiagnostics(): DiagEvent[] {
  try {
    const v = JSON.parse(localStorage.getItem(DIAG_KEY) ?? '[]') as unknown
    return Array.isArray(v) ? (v as DiagEvent[]) : []
  } catch {
    return []
  }
}

export function clearDiagnostics(): void {
  try {
    localStorage.removeItem(DIAG_KEY)
  } catch {
    // ignore
  }
}

const errorName = (e: unknown) => {
  const err = e as { name?: string; inner?: { name?: string } } | null
  return [err?.name, err?.inner?.name].filter(Boolean).join('/') || 'Error'
}

/** Connection-level failures worth a reconnect (not constraint or data errors). */
export function isConnectionError(e: unknown): boolean {
  const err = e as { name?: string; message?: string; inner?: { name?: string; message?: string } } | null
  const names = [err?.name, err?.inner?.name]
  if (names.some((n) => n && ['UnknownError', 'InvalidStateError', 'DatabaseClosedError', 'TransactionInactiveError', 'AbortError', 'TimeoutError', 'OpenFailedError'].includes(n))) return true
  return /connection|database server|closed/i.test(`${err?.message ?? ''} ${err?.inner?.message ?? ''}`)
}

// ---------- status and live-query generation ----------

let status: DbStatus = 'ok'
let generation = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const subscribeDb = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const dbStatus = () => status
export const dbGeneration = () => generation

function setStatus(s: DbStatus) {
  if (s === status) return
  status = s
  emit()
}
/** Make every live query resubscribe (after a reconnect, or when the local date changed on resume). */
export function refreshQueries(reason: string): void {
  generation++
  logDiag('refresh', { error: reason })
  emit()
}

// ---------- reconnect ----------

let reconnecting: Promise<boolean> | null = null

/** Close and reopen the same database (single flight). Never deletes or clears anything. */
export function reconnect(reason: string): Promise<boolean> {
  reconnecting ??= (async () => {
    const t0 = Date.now()
    setStatus('recovering')
    try {
      const db = getDatabase()
      db.close({ disableAutoOpen: false })
      await db.open()
      logDiag('reconnected', { error: reason, ms: Date.now() - t0 })
      setStatus('ok')
      refreshQueries('reconnected')
      return true
    } catch (e) {
      logDiag('reconnect-failed', { error: `${reason}: ${errorName(e)}`, ms: Date.now() - t0 })
      setStatus('failed')
      return false
    } finally {
      reconnecting = null
    }
  })()
  return reconnecting
}

/**
 * Run a database operation; on a connection-level failure reconnect once and
 * retry. Only for operations that are safe to repeat (reads, and writes keyed
 * by stable ids such as a meal save).
 */
export async function withRecovery<T>(label: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (!isConnectionError(e)) throw e
    logDiag('op-failed', { error: `${label}: ${errorName(e)}` })
    if (!(await reconnect(label))) throw e
    try {
      return await fn()
    } catch (e2) {
      logDiag('retry-failed', { error: `${label}: ${errorName(e2)}` })
      if (isConnectionError(e2)) setStatus('failed')
      throw e2
    }
  }
}

/** A query failed for good (after the retry): show the retry message. */
export function reportQueryFailure(label: string, e: unknown): void {
  logDiag('query-failed', { error: `${label}: ${errorName(e)}` })
  setStatus('failed')
}

/** The retry button: reconnect, then resubscribe. */
export async function retryDatabase(): Promise<boolean> {
  return reconnect('user retry')
}

// ---------- health check on resume ----------

const PROBE_TIMEOUT_MS = 4000
/** A busy phone can take far longer than a healthy check: wait this much before calling it stuck. */
const SLOW_PROBE_TIMEOUT_MS = 20_000

/** A tiny read straight from IndexedDB (outside live-query caches), with a timeout for a wedged connection. */
export async function probe(timeoutMs = PROBE_TIMEOUT_MS): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      getDatabase().settings.get('__probe__'),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('probe timed out'), { name: 'TimeoutError' })), timeoutMs)
      }),
    ])
    return true
  } catch (e) {
    logDiag('probe-failed', { error: errorName(e) })
    return false
  } finally {
    clearTimeout(timer)
  }
}

let checking: Promise<void> | null = null
/** Probe; reconnect if the connection is broken or stuck. Slow alone is not broken. */
export function checkHealth(reason: string, slowMs = SLOW_PROBE_TIMEOUT_MS): Promise<void> {
  checking ??= (async () => {
    const t0 = Date.now()
    let answered = await probe()
    if (!answered) {
      answered = await probe(slowMs)
      if (answered) logDiag('database-slow', { error: reason, ms: Date.now() - t0 })
    }
    if (!answered) {
      if (await reconnect(reason)) {
        if (!(await probe(slowMs))) setStatus('failed')
      }
    } else if (status === 'failed') {
      setStatus('ok')
      refreshQueries('healthy again')
    }
  })().finally(() => {
    checking = null
  })
  return checking
}

/** Waits longer than this are recorded, to tell a slow database from a busy screen. */
export const SLOW_MS = 1000

/** Record when the page itself was too busy to respond (where the browser reports it). */
function watchBusyScreen(): void {
  try {
    new PerformanceObserver((list) => {
      for (const t of list.getEntries()) if (t.duration >= SLOW_MS) logDiag('screen-busy', { ms: Math.round(t.duration) })
    }).observe({ type: 'longtask' })
  } catch {
    // Not supported: database timings are still recorded.
  }
}

let installed = false
/**
 * Watch app resume and unhandled database errors. On return to the
 * foreground: check the connection, and resubscribe if the local date has
 * changed since the app was last visible (a stale "today").
 */
export function installDbRecovery(today: () => string): void {
  if (installed || typeof document === 'undefined') return
  installed = true
  watchBusyScreen()
  let lastDate = today()
  let hiddenAt = 0
  const resume = (why: string) => {
    const away = hiddenAt ? Date.now() - hiddenAt : 0
    logDiag('resume', { error: why, ms: away })
    const d = today()
    if (d !== lastDate) {
      lastDate = d
      refreshQueries('date changed')
    }
    void checkHealth(why)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now()
    else resume('visible')
  })
  window.addEventListener('pageshow', (e) => {
    if ((e as PageTransitionEvent).persisted) resume('pageshow')
  })
  window.addEventListener('unhandledrejection', (e) => {
    if (isConnectionError(e.reason)) {
      logDiag('unhandled', { error: errorName(e.reason) })
      void checkHealth('unhandled')
    }
  })
  const db = getDatabase()
  db.on('close', () => logDiag('db-closed'))
  db.on('versionchange', () => logDiag('versionchange'))
  db.on('blocked', () => logDiag('blocked'))
}

/** Test hook. */
export function resetDbRecovery(): void {
  lastAuto = 0
  status = 'ok'
  generation = 0
  reconnecting = null
  checking = null
}

// ---------- live queries ----------

const AUTO_RECONNECT_GAP_MS = 10_000
let lastAuto = 0
/**
 * A live query failed. Reconnect automatically (at most every 10 s, so a
 * persistent failure can't loop); otherwise show the retry message.
 */
export function recoverQuery(label: string, e: unknown): void {
  logDiag('query-failed', { error: `${label}: ${errorName(e)}` })
  const now = Date.now()
  if (status === 'failed' || reconnecting) return
  if (now - lastAuto < AUTO_RECONNECT_GAP_MS) {
    setStatus('failed')
    return
  }
  lastAuto = now
  void reconnect(label)
}

/** A live query has not answered for a while: check the connection (a cheap probe; reconnects only if stuck). */
export function reportStall(label: string): void {
  logDiag('query-stalled', { error: label })
  void checkHealth('stalled query')
}
