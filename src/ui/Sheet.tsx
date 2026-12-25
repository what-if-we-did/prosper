import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'

/**
 * Phone keyboards cover the bottom of the page without resizing it, which would
 * hide a bottom sheet's submit button. Keep the sheet within what is visible.
 */
function aboveKeyboard(sheet: HTMLElement): (() => void) | undefined {
  const view = window.visualViewport
  if (!view) return
  const fit = () => {
    const covered = window.innerHeight - view.height - view.offsetTop
    // Small differences are browser toolbars; pinch zoom is not a keyboard.
    const keyboard = view.scale < 1.01 && covered > 80
    sheet.style.marginBottom = keyboard ? `${covered}px` : ''
    sheet.style.maxHeight = keyboard ? `${view.height - 8}px` : ''
    if (keyboard && sheet.contains(document.activeElement)) document.activeElement?.scrollIntoView({ block: 'nearest' })
  }
  fit()
  view.addEventListener('resize', fit)
  view.addEventListener('scroll', fit)
  return () => {
    view.removeEventListener('resize', fit)
    view.removeEventListener('scroll', fit)
    sheet.style.marginBottom = ''
    sheet.style.maxHeight = ''
  }
}

/**
 * While open, the sheet owns one history entry, so the back gesture closes it
 * (asking first if something was typed) and leaves the page where it was.
 */
function useBackCloses(open: boolean, dismiss: RefObject<() => void>) {
  const id = useId()
  const live = useRef(false)
  useEffect(() => {
    if (!open) return
    live.current = true
    const mark = () => window.history.pushState({ ...window.history.state, sheet: id }, '')
    if (window.history.state?.sheet !== id) mark()
    const onPop = (e: PopStateEvent) => {
      // Still on (or above) our entry, such as after a sheet opened from this one closes.
      if (e.state?.sheet === id) return
      mark()
      dismiss.current?.()
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      live.current = false
      // Closed some other way: drop our entry, unless the page has already moved on.
      setTimeout(() => {
        if (!live.current && window.history.state?.sheet === id) window.history.back()
      })
    }
  }, [open, id, dismiss])
}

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
  focusNow = false,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  /** Ask before Escape, the backdrop or ✕ throws away something typed. */
  confirmDiscard?: boolean
  /** The tap that opened it asked to type (a search box), so focus even on touch screens. */
  focusNow?: boolean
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
      // Only with a mouse or trackpad: on touch screens that would open the keyboard unasked.
      if (focusNow || window.matchMedia('(hover: hover) and (pointer: fine)').matches) d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    }
    if (!open && d.open) d.close()
  }, [open, focusNow])
  useEffect(() => (open && ref.current ? aboveKeyboard(ref.current) : undefined), [open])
  const dismiss = () => (confirmDiscard && typed.current ? setAsking(true) : onClose())
  const latest = useRef(dismiss)
  useEffect(() => void (latest.current = dismiss))
  useBackCloses(open, latest)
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
