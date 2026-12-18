import { NavLink } from 'react-router'

export interface SubTab {
  to: string
  label: string
  /** Match only this exact path (use for the section's index tab). */
  end?: boolean
}

/**
 * Section sub-navigation (overhaul 01 primitive): a row of pill tabs that are
 * links, so each tab has its own address, history entry and back behaviour.
 * Used by Activity (Fueling / Schedule / Competition); later phases reuse it
 * for Journal, Nutrition and Insights. Scrolls sideways when tabs don't fit.
 */
export function SubTabs({ label, tabs }: { label: string; tabs: SubTab[] }) {
  return (
    <nav className="subtabs" aria-label={label}>
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className="subtabs__tab">
          {t.label}
        </NavLink>
      ))}
    </nav>
  )
}
