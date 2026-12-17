import { NavLink, Outlet } from 'react-router'
import { useSettings } from '../data/useSettings'
import { useAppearance } from './useAppearance'
import { BookIcon, CameraIcon, GearIcon, SunIcon } from '../ui/icons'

const NAV = [
  { to: '/today', label: 'Today', Icon: SunIcon },
  { to: '/scan', label: 'Scan', Icon: CameraIcon, scan: true },
  { to: '/journal', label: 'Journal', Icon: BookIcon },
  { to: '/settings', label: 'Settings', Icon: GearIcon },
]

export function AppShell() {
  useAppearance(useSettings().appearance)
  return (
    <div className="shell">
      <main className="shell__main">
        <Outlet />
      </main>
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
