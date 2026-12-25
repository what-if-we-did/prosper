import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * Bottom sheet (overhaul 02 primitive): a modal <dialog>, so focus is trapped,
 * Escape and the backdrop close it, and the page behind is inert. Rises from
 * the bottom on phones; centred on wide screens. Content is rendered only
 * while open, so forms inside start fresh each time.
 */
export function Sheet({
  open,
  title,
  onClose,
  confirmDiscard = false,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  /** Ask before Escape, the backdrop or ✕ throws away something typed. */
  confirmDiscard?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const typed = useRef(false)
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      // showModal focuses the first control (✕); a form can name a better one.
      d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && d.open) d.close()
  }, [open])
  const dismiss = () => (confirmDiscard && typed.current ? setAsking(true) : onClose())
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      // A sheet opened from inside this one reports here too: only answer for ourselves.
      onClose={(e) => {
        if (e.target !== ref.current) return
        typed.current = false
        setAsking(false)
        onClose()
      }}
      onCancel={(e) => {
        if (e.target !== ref.current) return
        e.preventDefault()
        dismiss()
      }}
      onKeyDown={(e) => {
        // Handled here too: browsers let a second Escape close past a prevented cancel.
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          dismiss()
        }
      }}
      onInput={() => (typed.current = true)}
      onClick={(e) => e.target === ref.current && dismiss()}
    >
      {open && (
        <div className="sheet__body">
          <header className="sheet__head">
            <h2 className="card__title">{title}</h2>
            <button type="button" className="btn btn--ghost" onClick={dismiss} aria-label={`Close ${title}`}>
              ✕
            </button>
          </header>
          {asking && (
            <div className="sheet__discard" role="alert">
              <span>Discard what you entered?</span>
              <button type="button" className="btn btn--secondary" onClick={() => setAsking(false)} autoFocus>
                Keep editing
              </button>
              <button type="button" className="btn btn--ghost" onClick={onClose}>
                Discard
              </button>
            </div>
          )}
          {children}
        </div>
      )}
    </dialog>
  )
}
