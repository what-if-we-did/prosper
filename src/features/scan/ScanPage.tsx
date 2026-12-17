import { useEffect, useRef, useState } from 'react'
import { useSettings } from '../../data/useSettings'
import type { ConfirmedIdentity } from '../../domain/manualEntry'
import { confidenceBand, getServices, type FoodRecord, type RecognitionCandidate } from '../../services'
import { GalleryIcon, PencilIcon } from '../../ui/icons-scan'
import { QuickAddForm, type QuickAddInitial } from '../journal/QuickAddForm'
import { useScanner, type Hint } from './useScanner'

const HINT_TEXT: Record<Hint, string> = {
  aim: 'Point at food or a barcode',
  steady: 'Hold steady',
  analysing: 'Looking…',
  dark: 'More light, please',
}

/**
 * Unified camera scanner: barcodes are read continuously; food is recognised
 * automatically once the view is still. Results are suggestions the user
 * confirms or corrects; nothing is logged without an explicit tap.
 */
export function ScanPage() {
  const settings = useSettings()
  const scanner = useScanner()
  const [draft, setDraft] = useState<{ key: number; initial: QuickAddInitial } | null>(null)
  const [saved, setSaved] = useState(false)

  const openDraft = (initial: QuickAddInitial) => {
    scanner.setPaused(true)
    setSaved(false)
    setDraft({ key: Date.now(), initial })
  }
  const closeDraft = () => {
    setDraft(null)
    scanner.clearResults()
  }

  return (
    <div className="page scan">
      <h1 className="page__title">Scan</h1>

      <Viewfinder scanner={scanner} />

      <div className="scan__controls">
        <button type="button" className="icon-btn" onClick={scanner.pickPhoto} aria-label="Choose a photo">
          <GalleryIcon />
        </button>
        <button
          type="button"
          className="shutter"
          onClick={scanner.captureNow}
          disabled={scanner.cameraState !== 'live'}
          aria-label="Analyse this view now"
        />
        <button type="button" className="icon-btn" onClick={() => openDraft({})} aria-label="Log without scanning">
          <PencilIcon />
        </button>
      </div>

      {saved && !draft && <p className="note scan__saved" role="status">Added to your journal.</p>}

      {draft ? (
        <section className="card" aria-label="Confirm entry">
          <QuickAddForm
            key={draft.key}
            initial={draft.initial}
            showActivity={settings.showActivityContext}
            onSaved={() => {
              closeDraft()
              setSaved(true)
            }}
            onCancel={closeDraft}
          />
        </section>
      ) : scanner.barcode ? (
        <BarcodeResult gtin={scanner.barcode.gtin!} format={scanner.barcode.format} onLog={openDraft} onDismiss={scanner.clearResults} />
      ) : scanner.food ? (
        <FoodResult key={`${scanner.food.modelId}-${scanner.food.elapsedMs}-${scanner.food.items[0]?.candidates[0]?.labelId}`} scanner={scanner} onLog={openDraft} />
      ) : null}

      <ModelPanel scanner={scanner} />
    </div>
  )
}

function Viewfinder({ scanner }: { scanner: ReturnType<typeof useScanner> }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = video.current
    if (!v) return
    v.srcObject = scanner.stream
    if (scanner.stream) v.play().catch(() => {})
  }, [scanner.stream])

  const found = Boolean(scanner.barcode || scanner.food?.isFood)
  return (
    <div className={`viewfinder${found ? ' viewfinder--found' : ''}`}>
      <video ref={video} muted playsInline autoPlay aria-label="Camera preview" />
      {scanner.cameraState === 'live' && <div className={`reticle${scanner.analysing ? ' reticle--busy' : ''}`} aria-hidden />}
      {scanner.cameraState === 'live' && !scanner.paused && (
        <p className="viewfinder__hint" role="status">{HINT_TEXT[scanner.hint]}</p>
      )}
      {scanner.cameraState !== 'live' && <CameraMessage scanner={scanner} />}
    </div>
  )
}

function CameraMessage({ scanner }: { scanner: ReturnType<typeof useScanner> }) {
  const text: Record<string, string> = {
    starting: 'Starting camera…',
    stopped: 'Camera paused',
    denied: 'Camera access is off. Allow it in your browser or phone settings, then try again.',
    unavailable: 'No camera is available. You can choose a photo or log manually.',
    'in-use': 'The camera is being used by another app.',
    error: 'The camera could not start.',
  }
  const canRetry = ['denied', 'in-use', 'error', 'stopped'].includes(scanner.cameraState)
  return (
    <div className="viewfinder__message">
      <p>{text[scanner.cameraState]}</p>
      {canRetry && (
        <button type="button" className="btn btn--secondary" onClick={scanner.retryCamera}>
          Try again
        </button>
      )}
    </div>
  )
}

function BarcodeResult({
  gtin,
  format,
  onLog,
  onDismiss,
}: {
  gtin: string
  format: string
  onLog: (i: QuickAddInitial) => void
  onDismiss: () => void
}) {
  // Product lookup integration point (Assignment 1C): resolves to null until a product source exists.
  const [product, setProduct] = useState<FoodRecord | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    getServices()
      .nutritionDb.lookupBarcode(gtin)
      .then((p) => live && setProduct(p))
      .catch(() => live && setProduct(null))
    return () => {
      live = false
    }
  }, [gtin])

  const identity: ConfirmedIdentity = { method: 'barcode', gtin, format }
  return (
    <section className="card result" aria-label="Barcode found">
      <p className="result__eyebrow">Barcode</p>
      <p className="result__title">{product?.name ?? <span className="mono">{gtin}</span>}</p>
      <p className="note" style={{ marginTop: 0 }}>
        {format.replace('_', '-').toUpperCase()}
        {product === null && ' · Product details aren’t available yet'}
      </p>
      <div className="row">
        <button type="button" className="btn" onClick={() => onLog({ name: product?.name ?? '', identity })}>
          Log this product
        </button>
        <button type="button" className="btn btn--ghost" onClick={onDismiss}>
          Scan again
        </button>
      </div>
    </section>
  )
}

function FoodResult({ scanner, onLog }: { scanner: ReturnType<typeof useScanner>; onLog: (i: QuickAddInitial) => void }) {
  const result = scanner.food!
  const candidates = result.items[0]?.candidates ?? []
  const [chosen, setChosen] = useState(0)
  const pick = candidates[chosen]

  if (!result.isFood || !pick) {
    return (
      <section className="card result" aria-label="No food recognised">
        <p className="result__title result__title--quiet">No food recognised</p>
        <p className="note" style={{ marginTop: 0 }}>Try closer, with the food centred — or log it yourself.</p>
        <div className="row">
          <button type="button" className="btn btn--secondary" onClick={() => onLog({})}>Log manually</button>
        </div>
      </section>
    )
  }

  const band = confidenceBand(pick.confidence)
  const lead = chosen > 0 ? 'Your choice' : band === 'likely' ? 'Looks like' : band === 'possible' ? 'Might be' : 'Not sure — maybe'
  const identity = (c: RecognitionCandidate): ConfirmedIdentity => ({
    method: 'recognition',
    labelId: c.labelId,
    confidence: c.confidence,
    modelId: result.modelId,
  })
  return (
    <section className="card result" aria-label="Food suggestion">
      <p className="result__eyebrow">{lead}</p>
      <p className="result__title">{pick.displayName}</p>
      <p className="note" style={{ marginTop: 0 }}>
        Suggestion · {Math.round(pick.confidence * 100)}% match
      </p>
      {candidates.length > 1 && (
        <div className="chips" role="radiogroup" aria-label="Other suggestions">
          {candidates.slice(0, 5).map((c, i) =>
            i === chosen ? null : (
              <button key={c.labelId} type="button" role="radio" aria-checked={false} className="chip" onClick={() => setChosen(i)}>
                {c.displayName}
              </button>
            ),
          )}
        </div>
      )}
      <div className="row">
        <button type="button" className="btn" onClick={() => onLog({ name: pick.displayName, identity: identity(pick) })}>
          Use this
        </button>
        <button type="button" className="btn btn--secondary" onClick={() => onLog({})}>
          Something else
        </button>
        <button type="button" className="btn btn--ghost" onClick={scanner.clearResults}>
          Rescan
        </button>
      </div>
    </section>
  )
}

function ModelPanel({ scanner }: { scanner: ReturnType<typeof useScanner> }) {
  const rec = scanner.recognition
  const mb = Math.round((getServices().recognition.downloadBytes ?? 0) / 1e6)
  if (rec.state === 'ready' || scanner.modelCached === null) return null
  if (rec.state === 'downloading' || rec.state === 'preparing') {
    const pct = rec.state === 'downloading' ? Math.round(rec.fraction * 100) : 100
    return (
      <section className="card model" aria-label="Food recognition download">
        <p className="model__title">{rec.state === 'downloading' ? 'Downloading food recognition' : 'Preparing food recognition'}</p>
        <progress max={100} value={pct} aria-label="Download progress" />
        <p className="note">{rec.state === 'downloading' ? `${pct}% of about ${mb} MB` : 'Almost ready…'} · barcodes work meanwhile</p>
      </section>
    )
  }
  if (scanner.modelCached && rec.state === 'idle') return null
  return (
    <section className="card model" aria-label="Food recognition">
      <p className="model__title">Recognise food on this device</p>
      <p className="note" style={{ marginTop: 0 }}>
        A one-time download of about {mb} MB, stored on this device. Wi-Fi recommended. Camera images are analysed on your
        device and never uploaded or saved.
      </p>
      {rec.state === 'error' && <p className="note model__error">{rec.message}</p>}
      <button type="button" className="btn btn--secondary" onClick={scanner.downloadModel}>
        {rec.state === 'error' ? 'Try again' : `Download (${mb} MB)`}
      </button>
    </section>
  )
}
