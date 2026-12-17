/**
 * Application updates (service worker lifecycle).
 *
 * A new deployment installs in the background and then *waits*: it never
 * takes over a page that is still running the previous version (which would
 * delete that version's cached scripts and break its recognition worker — the
 * 1D-A failure). It is applied:
 *  - straight away when the app has only just opened and nothing has been
 *    touched yet (nothing can be interrupted), or
 *  - when the user taps Update (banner, or Settings → About).
 * Updates are checked at start, when the app returns to the foreground and
 * hourly. Applying an update reloads the page only: the journal (IndexedDB),
 * settings, backups and downloaded models (Cache Storage) are never touched.
 */
import { registerSW } from 'virtual:pwa-register'

export type UpdateState = 'unsupported' | 'idle' | 'checking' | 'current' | 'available' | 'error'

type Listener = (s: UpdateState) => void
const listeners = new Set<Listener>()
let state: UpdateState = 'idle'
let registration: ServiceWorkerRegistration | undefined
let touched = false

const HOUR = 60 * 60 * 1000

function set(s: UpdateState) {
  state = s
  for (const fn of listeners) fn(s)
}

export function subscribeUpdates(fn: Listener): () => void {
  listeners.add(fn)
  fn(state)
  return () => listeners.delete(fn)
}

export function startUpdates(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) {
    set('unsupported')
    return
  }
  const markTouched = () => {
    touched = true
  }
  window.addEventListener('pointerdown', markTouched, { once: true, capture: true })
  window.addEventListener('keydown', markTouched, { once: true, capture: true })

  registerSW({
    immediate: true,
    onNeedRefresh: offer,
    onRegisteredSW(_url, reg) {
      registration = reg
      if (!reg) return
      offer()
      window.setInterval(() => void checkForUpdate(true), HOUR)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void checkForUpdate(true)
      })
    },
    onRegisterError() {
      set('error')
    },
  })

  // A script of the running version is gone from the server: a newer version is deployed.
  const stale = () => void checkForUpdate(true)
  window.addEventListener('vite:preloadError', stale)
  window.addEventListener('prosper:stale-assets', stale)
}

/** A newer version is waiting: apply it if nothing has been used yet, otherwise offer it. */
function offer() {
  if (!registration?.waiting) return
  if (!touched) void applyUpdate()
  else set('available')
}

/** Ask the server for a newer version. `quiet` keeps the visible state unless an update is found. */
export async function checkForUpdate(quiet = false): Promise<UpdateState> {
  if (!registration) return state
  if (registration.waiting) {
    set('available')
    return state
  }
  if (!quiet) set('checking')
  try {
    await registration.update()
    const installing = registration.installing
    if (installing) {
      await new Promise<void>((resolve) => {
        const done = () => installing.state !== 'installing' && resolve()
        installing.addEventListener('statechange', done)
        window.setTimeout(resolve, 30_000)
      })
    }
    if (registration.waiting) offer()
    else if (!quiet) set('current')
  } catch {
    if (!quiet) set(navigator.onLine === false ? 'idle' : 'error')
  }
  return state
}

let applying = false

/** Switch to the waiting version and reload. Stored data is untouched. */
export async function applyUpdate(): Promise<void> {
  const waiting = registration?.waiting
  if (!waiting || applying) return
  applying = true
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true })
  waiting.postMessage({ type: 'SKIP_WAITING' })
}
