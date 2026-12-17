import { NavLink, Outlet } from 'react-router'
import { BookIcon, CameraIcon, GearIcon, SunIcon } from '../ui/icons'

const NAV = [
  { to: '/today', label: 'Today', Icon: SunIcon },
  { to: '/scan', label: 'Scan', Icon: CameraIcon, scan: true },
  { to: '/journal', label: 'Journal', Icon: BookIcon },
  { to: '/settings', label: 'Settings', Icon: GearIcon },
]

export function AppShell() {
  return (
    <div className="shell">
      <header className="shell__header">
        <span className="shell__brand">Prosper</span>
      </header>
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
