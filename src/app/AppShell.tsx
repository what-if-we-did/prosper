import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { applyUpdate, subscribeUpdates, type UpdateState } from './appUpdate'
import { useSettings } from '../data/useSettings'
import { useAppearance } from './useAppearance'
import { UndoBar } from '../ui/UndoBar'
import { BookIcon, CameraIcon, GearIcon, LeafIcon, SunIcon } from '../ui/icons'

const NAV = [
  { to: '/today', label: 'Today', Icon: SunIcon },
  { to: '/scan', label: 'Scan', Icon: CameraIcon, scan: true },
  { to: '/journal', label: 'Journal', Icon: BookIcon },
  { to: '/nutrition', label: 'Nutrition', Icon: LeafIcon },
  { to: '/settings', label: 'Settings', Icon: GearIcon },
]

export function AppShell() {
  const settings = useSettings()
  useAppearance(settings.appearance, settings.theme)
  const [update, setUpdate] = useState<UpdateState>('idle')
  useEffect(() => subscribeUpdates(setUpdate), [])
  // Never offered over the camera: a scan in progress is left alone.
  const onScan = useLocation().pathname === '/scan'
  return (
    <div className="shell">
      <main className="shell__main">
        {update === 'available' && !onScan && (
          <p className="update" role="status">
            <span>A new version of Prosper is ready.</span>
            <button type="button" className="btn btn--ghost" onClick={() => void applyUpdate()}>
              Update
            </button>
          </p>
        )}
        <Outlet />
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
