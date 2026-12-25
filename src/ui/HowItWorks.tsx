import type { ReactNode } from 'react'

/** The small print, one tap away instead of under every card. */
export function HowItWorks({ children }: { children: ReactNode }) {
  return (
    <details className="note how">
      <summary>How this is worked out</summary>
      {children}
    </details>
  )
}
