import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { applyUpdate, subscribeUpdates, type UpdateState } from './appUpdate'
import { useLiveQuery } from 'dexie-react-hooks'
import { DEFAULT_SETTINGS, loadSettings } from '../data/settingsRepository'
import { useAppearance } from './useAppearance'
import { UndoBar } from '../ui/UndoBar'
import { ViewToggle } from '../ui/ViewToggle'
import { ArtFoot, ArtTop } from '../ui/art'
import { themeById, type ArtId } from '../styles/themes'
import { BookIcon, CameraIcon, GearIcon, LeafIcon, SunIcon } from '../ui/icons'

const NAV = [
  { to: '/today', label: 'Today', Icon: SunIcon },
  { to: '/scan', label: 'Scan', Icon: CameraIcon, scan: true },
  { to: '/journal', label: 'Journal', Icon: BookIcon },
  { to: '/nutrition', label: 'Nutrition', Icon: LeafIcon },
  { to: '/settings', label: 'Settings', Icon: GearIcon },
]

export function AppShell() {
  // undefined until IndexedDB answers: until then the pre-paint script's theme stands (no Botanical flash).
  const stored = useLiveQuery(loadSettings, [])
  const settings = stored ?? DEFAULT_SETTINGS
  useAppearance(settings.appearance, settings.theme, settings.view, stored !== undefined)
  const art: ArtId = stored ? themeById(settings.theme).style.art : ((document.documentElement.dataset.art as ArtId | undefined) ?? 'none')
  const [update, setUpdate] = useState<UpdateState>('idle')
  useEffect(() => subscribeUpdates(setUpdate), [])
  // Never offered over the camera: a scan in progress is left alone.
  const onScan = useLocation().pathname === '/scan'
  return (
    <div className="shell">
      <ArtTop art={art} />
      <main className="shell__main">
        <div className="topbar">
          <ViewToggle view={stored ? settings.view : document.documentElement.dataset.view === 'data' ? 'data' : 'visual'} />
        </div>
        {update === 'available' && !onScan && (
          <p className="update" role="status">
            <span>A new version of Prosper is ready.</span>
            <button type="button" className="btn btn--ghost" onClick={() => void applyUpdate()}>
              Update
            </button>
          </p>
        )}
        <Outlet />
        <ArtFoot art={art} />
      </main>
      <UndoBar />
      <nav className="nav" aria-label="Main">
        {NAV.map(({ to, label, Icon, scan }) => (
          <NavLink key={to} to={to} className={scan ? 'nav__link nav__link--scan' : 'nav__link'}>
            <Icon />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
