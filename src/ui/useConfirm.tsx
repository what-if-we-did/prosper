import { useRef, useState, type ReactNode } from 'react'
import { Sheet } from './Sheet'

export interface ConfirmOptions {
  title: string
  body: ReactNode
  /** Label of the confirming button, e.g. "Delete all data". */
  action: string
  /** Destructive actions use the danger style. */
  danger?: boolean
  /** Label of the safe choice (default "Cancel"). */
  cancel?: string
}

/**
 * Themed replacement for window.confirm (overhaul 09): render `ui` once and
 * `await confirm({...})` resolves true only when the user picks the action.
 * Closing the sheet (Escape, backdrop, ✕, Cancel) resolves false.
 */
export function useConfirm(): [ReactNode, (o: ConfirmOptions) => Promise<boolean>] {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((v: boolean) => void) | null>(null)
  const settle = (v: boolean) => {
    resolver.current?.(v)
    resolver.current = null
    setOpts(null)
  }
  const confirm = (o: ConfirmOptions) =>
    new Promise<boolean>((resolve) => {
      resolver.current?.(false)
      resolver.current = resolve
      setOpts(o)
    })
  const ui = (
    <Sheet open={Boolean(opts)} title={opts?.title ?? ''} onClose={() => settle(false)}>
      {opts && (
        <div className="form confirm">
          <div className="confirm__body">{opts.body}</div>
          <div className="row">
            <button type="button" className={opts.danger ? 'btn btn--danger' : 'btn'} onClick={() => settle(true)}>
              {opts.action}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => settle(false)} autoFocus>
              {opts.cancel ?? 'Cancel'}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
  return [ui, confirm]
}
