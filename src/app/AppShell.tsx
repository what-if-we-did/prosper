import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { applyUpdate, subscribeUpdates, type UpdateState } from './appUpdate'
import { dbStatus, retryDatabase, subscribeDb } from '../data/dbRecovery'
import { useLiveQuery } from '../data/useLiveQuery'
import { DEFAULT_SETTINGS, loadSettings } from '../data/settingsRepository'
import { protectStorageOnce } from '../data/storageSafety'
import { getDatabase } from '../data/db'
import { useAppearance } from './useAppearance'
import { ErrorBoundary } from '../ui/ErrorBoundary'
import { UndoBar } from '../ui/UndoBar'
import { ViewToggle } from '../ui/ViewToggle'
import { ArtFoot, ArtTop } from '../ui/art'
import { themeById, type ArtId } from '../styles/themes'
import { ActivityIcon, AppleIcon, BookIcon, CameraIcon, HomeIcon, LeafIcon, ProfileIcon } from '../ui/icons'

/**
 * Overhaul 01 navigation: Today · Journal · Scan (prominent, centre) · Nutrition · Activity
 * (or Ideas, for those without exercise features).
 * Settings opens from the profile button in the header; Insights from Today and Nutrition.
 */
const NAV = [
  { to: '/today', label: 'Today', Icon: HomeIcon },
  { to: '/journal', label: 'Journal', Icon: BookIcon },
  { to: '/scan', label: 'Scan', Icon: CameraIcon, scan: true },
  { to: '/nutrition', label: 'Nutrition', Icon: AppleIcon },
]
const ACTIVITY = { to: '/activity', label: 'Activity', Icon: ActivityIcon }
/** Takes Activity's place while exercise features are off; Activity stays reachable from Settings. */
const IDEAS = { to: '/nutrition/insights', label: 'Ideas', Icon: LeafIcon }

/** Discreet retry message when the database couldn't be reached after automatic recovery. */
function StorageStatus() {
  const status = useSyncExternalStore(subscribeDb, dbStatus, dbStatus)
  const [busy, setBusy] = useState(false)
  if (status !== 'failed') return null
  return (
    <p className="update" role="alert">
      <span>Your records couldn’t be loaded just now. They’re still saved on this device.</span>
      <button type="button" className="btn btn--ghost" disabled={busy} onClick={async () => { setBusy(true); await retryDatabase(); setBusy(false) }}>
        {busy ? 'Retrying…' : 'Retry'}
      </button>
    </p>
  )
}

export function AppShell() {
  // undefined until IndexedDB answers: until then the pre-paint script's theme stands (no default-theme flash).
  const stored = useLiveQuery(loadSettings, [])
  const settings = stored ?? DEFAULT_SETTINGS
  useAppearance(settings.appearance, settings.theme, settings.view, stored !== undefined)
  const art: ArtId = stored ? themeById(settings.theme).style.art : ((document.documentElement.dataset.art as ArtId | undefined) ?? 'none')
  const [update, setUpdate] = useState<UpdateState>('idle')
  useEffect(() => subscribeUpdates(setUpdate), [])
  // Never offered over the camera: a scan in progress is left alone. The camera is
  // task-focused, so the header (view switch, profile) is not shown there either.
  const path = useLocation().pathname
  const hasRecords = useLiveQuery(async () => (await getDatabase().journalEntries.limit(1).count()) > 0, [])
  useEffect(() => {
    if (hasRecords) void protectStorageOnce()
  }, [hasRecords])
  const onScan = path === '/scan' || path === '/scan/supplement'
  const p = settings.profile
  const exercise = Boolean(p && (p.exerciseContext || p.athleteMode)) || path.startsWith('/activity')
  const items = [...NAV, exercise ? ACTIVITY : IDEAS]
  return (
    <div className="shell">
      <ArtTop art={art} />
      <main className="shell__main">
        {!onScan && (
          <div className="topbar">
            <ViewToggle view={stored ? settings.view : document.documentElement.dataset.view === 'data' ? 'data' : 'visual'} />
            <NavLink to="/settings" className="profile-btn" aria-label="Profile and settings">
              <ProfileIcon />
            </NavLink>
          </div>
        )}
        {update === 'available' && !onScan && (
          <p className="update" role="status">
            <span>A new version of Prosper is ready.</span>
            <button type="button" className="btn btn--ghost" onClick={() => void applyUpdate()}>
              Update
            </button>
          </p>
        )}
        <StorageStatus />
        <ErrorBoundary resetKey={path}>
          <Outlet />
        </ErrorBoundary>
        <ArtFoot art={art} />
      </main>
      <UndoBar />
      <nav className="nav" aria-label="Main">
        {items.map(({ to, label, Icon, ...item }) => {
          const cls = 'scan' in item && item.scan ? 'nav__link nav__link--scan' : 'nav__link'
          // Insights lives under Nutrition; only one of the two is current.
          const elsewhere = !exercise && to === '/nutrition' && path.startsWith(IDEAS.to)
          return elsewhere ? (
            <Link key={to} to={to} className={cls}>
              <Icon />
              <span>{label}</span>
            </Link>
          ) : (
            <NavLink key={to} to={to} className={cls}>
              <Icon />
              <span>{label}</span>
            </NavLink>
          )
        })}
      </nav>
    </div>
  )
}
