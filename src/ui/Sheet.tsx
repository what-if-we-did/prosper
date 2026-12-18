import { useEffect, useRef, type ReactNode } from 'react'

/**
 * Bottom sheet (overhaul 02 primitive): a modal <dialog>, so focus is trapped,
 * Escape and the backdrop close it, and the page behind is inert. Rises from
 * the bottom on phones; centred on wide screens. Content is rendered only
 * while open, so forms inside start fresh each time.
 */
export function Sheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      {open && (
        <div className="sheet__body">
          <header className="sheet__head">
            <h2 className="card__title">{title}</h2>
            <button type="button" className="btn btn--ghost" onClick={onClose} aria-label={`Close ${title}`}>
              ✕
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  )
}
