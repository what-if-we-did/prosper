import { useEffect, useState } from 'react'
import { useConfirm } from '../../ui/useConfirm'
import { SettingsSubpage } from './SettingsPage'
import { getServices, RECOGNITION_MODELS, type ModelInstallState, type ModelKey } from '../../services'

const mb = (bytes: number) => `${Math.round(bytes / 1e6)} MB`

/**
 * Settings → Recognition: which on-device models are stored, their size and
 * what they recognise; download, remove or re-download. Removing a model
 * frees storage only — journal entries are untouched.
 */
export function RecognitionPage() {
  return (
    <SettingsSubpage title="Recognition models" subtitle="Optional on-device models that suggest what the camera sees.">
      <RecognitionSettings />
      <section className="card">
        <h2 className="card__title">Without a model</h2>
        <p className="note">Barcode scanning, nutrition-label reading, food search and manual entry work without these models, and offline once Prosper has loaded.</p>
      </section>
    </SettingsSubpage>
  )
}

export function RecognitionSettings() {
  const rec = getServices().recognition
  const [states, setStates] = useState<Record<ModelKey, ModelInstallState> | null>(null)
  const [confirmUi, confirm] = useConfirm()
  useEffect(() => rec.subscribeModels?.(setStates), [rec])
  if (!rec.subscribeModels) return <p className="note">Food recognition models aren’t available in this browser.</p>
  if (!states) return <p className="note">Checking installed models…</p>

  return (
    <section className="card form" aria-labelledby="rec-title">
      <h2 className="card__title" id="rec-title">Models on this device</h2>
      <p className="note" style={{ marginTop: 0 }}>
        Optional models that suggest what food the camera sees. They run on this device; images are never uploaded. Suggestions only —
        nutrition always comes from the food you confirm.
      </p>
      <ul className="models">
        {RECOGNITION_MODELS.map((m) => {
          const s = states[m.key]
          return (
            <li key={m.key} className="models__item">
              <div className="models__head">
                <strong>{m.title}</strong>
                <span className="note">{status(s, m.approxBytes)}</span>
              </div>
              <p className="note">{m.capabilities}</p>
              <p className="note">{m.model}</p>
              {s.state === 'downloading' && <progress max={100} value={Math.round(s.fraction * 100)} aria-label={`${m.title} download`} />}
              {s.state === 'error' && <p className="note model__error" role="alert">{s.message}</p>}
              {s.state === 'installed' && s.loadError && (
                <p className="note model__error" role="alert">
                  {s.loadError}
                  {otherInstalled(states, m.key) ? ' The other model is used meanwhile.' : ''}
                </p>
              )}
              <div className="row">
                {(s.state === 'absent' || s.state === 'error') && (
                  <button type="button" className="btn btn--secondary" onClick={() => rec.installModel?.(m.key).catch(() => {})}>
                    {s.state === 'error' ? 'Try again' : `Download (${mb(m.approxBytes)})`}
                  </button>
                )}
                {s.state === 'installed' && (
                  <>
                    <button
                      type="button"
                      className="btn btn--ghost"
                      onClick={async () => {
                        if (await confirm({ title: `Remove ${m.title}?`, body: <p>The model is deleted from this device to free storage. You can download it again later. Your journal is not affected.</p>, action: 'Remove model' })) rec.removeModel?.(m.key).catch(() => {})
                      }}
                    >
                      Remove
                    </button>
                    {s.loadError && (
                      <button type="button" className="btn btn--secondary" onClick={() => rec.retryModel?.(m.key)}>
                        Retry
                      </button>
                    )}
                    <button type="button" className="btn btn--ghost" onClick={() => rec.repairModel?.(m.key).catch(() => {})}>
                      Repair
                    </button>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <p className="note">
        Wi-Fi recommended. With both installed, Prepared dishes is consulted when Everyday foods sees a dish. Repair downloads a
        model’s files again; your journal is not affected.
      </p>
      {confirmUi}
    </section>
  )
}

const otherInstalled = (states: Record<ModelKey, ModelInstallState>, key: ModelKey) =>
  Object.entries(states).some(([k, s]) => k !== key && s.state === 'installed' && !s.loadError)

function status(s: ModelInstallState, approx: number): string {
  switch (s.state) {
    case 'installed':
      return `${s.loadError ? 'Couldn’t load' : 'On this device'} · ${mb(s.bytes)}`
    case 'downloading':
      return `Downloading ${Math.round(s.fraction * 100)}% of ${mb(approx)}`
    case 'error':
      return 'Download failed'
    case 'absent':
      return `Not downloaded · ${mb(approx)}`
    default:
      return 'Checking…'
  }
}
