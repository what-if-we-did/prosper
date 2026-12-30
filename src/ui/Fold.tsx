import { useState, type ReactNode } from 'react'

/** A list of logged foods, closed until asked for. Drawn on first opening, then kept (an edit survives closing). */
export function Fold({ label, children }: { label: string; children: ReactNode }) {
  const [opened, setOpened] = useState(false)
  return (
    <details className="disclose" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary>{label}</summary>
      {opened && children}
    </details>
  )
}
