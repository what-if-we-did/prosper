import { useLiveQuery } from '../../data/useLiveQuery'
import { useEffect, useMemo, useRef, useState } from 'react'
import { correctionsFor, recordCorrection, weakenCorrection, withRememberedPortion } from '../../data/savedRepository'
import { applyCorrections } from '../../domain/saved'
import type { PlateResult } from '../../services/recognition/plate'
import { MealTray, PlateReview } from './MealBuilder'
import { keepMealPhoto } from './mealPhoto'
import { analysePlate, loadPhoto, releasePhoto, type PlatePhoto } from './plateAnalysis'
import { useMealDraft } from './useMealDraft'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { safeReturn, withReturn } from '../../lib/returnTo'
import { saveSetting } from '../../data/settingsRepository'
import { useSettings } from '../../data/useSettings'
import { draftFromReference, type EntryDraft } from '../../domain/entryDraft'
import { scaleReference, type FoodReference } from '../../domain/foodReference'
import type { NewJournalEntry } from '../../domain/journal'
import { labelToReference, labelValueCount } from '../../domain/labelParser'
import type { ConfirmedIdentity } from '../../domain/manualEntry'
import { NUTRIENTS, type NutrientKey } from '../../domain/nutrients'
import { roundAmount } from '../../domain/units'
import { confidenceBand, getServices, type BarcodeLookup, type RecognitionCandidate } from '../../services'
import { normalizeGtin } from '../../services/barcode/ean'
import { GalleryIcon, PencilIcon, TorchIcon } from '../../ui/icons-scan'
import { ValueText } from '../../ui/ValueText'
import { EntryForm } from '../journal/EntryForm'
import { useScanner, type Hint } from './useScanner'

type Scanner = ReturnType<typeof useScanner>

const HINT_TEXT: Record<Hint, string> = {
  aim: 'Point at food or a barcode',
  steady: 'Hold steady',
  analysing: 'Looking…',
  dark: 'More light, please',
  label: 'Point at the Nutrition Facts',
  reading: 'Reading label…',
  closer: 'Fill the frame with the label',
  nobarcode: 'No barcode yet — move closer and hold it flat',
}

/**
 * Unified camera scanner: barcodes are read continuously; food is recognised
 * automatically once the view is still. Results are suggestions the user
 * confirms or corrects; nothing is logged without an explicit tap.
 */
export function ScanPage() {
  const settings = useSettings()
  const navigate = useNavigate()
  const from = safeReturn(useSearchParams()[0].get('from'))
  const [draft, setDraft] = useState<{ key: number; initial: EntryDraft } | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  /** Barcode with no product data: a label scan creates the product on this device. */
  const [pendingGtin, setPendingGtin] = useState<string | null>(null)
  /** Barcode typed by hand (worn label, no camera). */
  const [typedGtin, setTypedGtin] = useState<string | null>(null)
  const [typing, setTyping] = useState(false)
  // Multiple items: confirmed items collect in a meal draft (kept on the device until saved or discarded).
  const mealMode = settings.loggingMode === 'multiple'
  const meal = useMealDraft()
  /** An item that looks like an accidental repeat of the last capture. */
  const [duplicate, setDuplicate] = useState<EntryDraft | null>(null)
  const [plate, setPlate] = useState<{ photo: PlatePhoto; result: PlateResult | null; progress: { done: number; total: number } | null; error: string | null } | null>(null)
  const plateAbort = useRef<AbortController | null>(null)
  const platePhoto = useRef<PlatePhoto | null>(null)
  // The camera is released while a task that doesn't need it is open (plate
  // analysis, a confirmation or manual-entry form) and restarts when it closes.
  const cameraOn = !plate && !draft
  const scanner = useScanner(cameraOn)
  // The plate photo lives in memory only: released when closed or when leaving Scan.
  useEffect(() => () => {
    plateAbort.current?.abort()
    releasePhoto(platePhoto.current)
  }, [])

  const openDraft = (initial: EntryDraft) => {
    scanner.setPaused(true)
    setSaved(null)
    setDuplicate(null)
    setDraft({ key: Date.now(), initial })
  }
  const closeDraft = () => {
    setDraft(null)
    setTypedGtin(null)
    scanner.clearResults()
  }
  const rememberLabelProduct = (entry: { reference?: FoodReference; name: string; brand?: string }) => {
    if (pendingGtin && entry.reference && entry.name) {
      getServices()
        .nutritionDb.saveProduct?.(
          { source: 'nutrition-label', id: pendingGtin, gtin: pendingGtin, name: entry.name, brand: entry.brand, reference: entry.reference },
          'label-scan',
        )
        .catch(() => {})
    }
    setPendingGtin(null)
    if (scanner.labelMode) scanner.setLabelMode(false)
  }
  const onSaved = (entry?: NewJournalEntry) => {
    if (entry) rememberLabelProduct({ reference: entry.reference, name: entry.food.name, brand: entry.food.brand })
    else rememberLabelProduct({ name: '' })
    closeDraft()
    setSaved('Added to your journal.')
  }
  /** Meal mode: the confirmed item joins the meal and scanning resumes. */
  const addToMeal = (d: EntryDraft, intentional = false) => {
    const res = meal.add(d, { intentional })
    rememberLabelProduct({ reference: d.reference, name: d.name, brand: d.brand })
    closeDraft()
    if (res.added) {
      setDuplicate(null)
      setSaved(`${d.name} added to the meal.`)
    } else {
      setDuplicate(d)
      setSaved(null)
    }
  }
  const scanLabel = (gtin: string | null) => {
    setPendingGtin(gtin)
    setTypedGtin(null)
    scanner.clearResults()
    scanner.setLabelMode(true)
  }
  const manual = () => openDraft(draftFromReference('', undefined, { system: settings.measurement }))
  const enterBarcode = (gtin: string) => {
    scanner.setPaused(true)
    setTyping(false)
    setSaved(null)
    setTypedGtin(gtin)
  }

  const closePlate = () => {
    plateAbort.current?.abort()
    releasePhoto(platePhoto.current)
    platePhoto.current = null
    setPlate(null)
    scanner.clearResults()
  }
  /** Complete Plate: one still, analysed region by region with the loaded models. */
  const startPlate = async (fromGallery: boolean) => {
    scanner.setPaused(true)
    const still = fromGallery ? await scanner.pickStill() : await scanner.captureStill()
    if (!still) {
      scanner.setPaused(false)
      return
    }
    closePlate()
    scanner.setPaused(true)
    const photo = await loadPhoto(still.blob)
    platePhoto.current = photo
    const abort = new AbortController()
    plateAbort.current = abort
    setSaved(null)
    setPlate({ photo, result: null, progress: { done: 0, total: 1 }, error: null })
    const rec = getServices().recognition
    try {
      if (scanner.recognition.state !== 'ready') await rec.prepare?.()
      const result = await analysePlate(photo, (done, total) => !abort.signal.aborted && setPlate((p) => p && { ...p, progress: { done, total } }), abort.signal)
      if (!abort.signal.aborted) setPlate((p) => p && { ...p, result, progress: null })
    } catch {
      if (!abort.signal.aborted)
        setPlate((p) => p && { ...p, result: { items: [], mixed: false }, progress: null, error: 'Food recognition isn’t available, so foods can’t be found automatically. Add them by name, by barcode or from a label.' })
    }
  }
  const addFromPlate = async (drafts: EntryDraft[]) => {
    let mealId: string | undefined
    for (const d of drafts) mealId = meal.add(d, { intentional: true, suggestedPortion: true }).meal.id
    // The photo stays in memory for the review only (never stored).
    if (mealId && platePhoto.current) await keepMealPhoto(mealId, platePhoto.current).catch(() => {})
    closePlate()
    setSaved(`${drafts.length} ${drafts.length === 1 ? 'item' : 'items'} added to the meal. Check the portions when you review.`)
  }

  return (
    <div className="page scan">
      <h1 className="page__title">Scan</h1>

      {cameraOn && (<>
      <Viewfinder scanner={scanner} />

      <div className="chips scan__modes" role="radiogroup" aria-label="Scan mode">
        {([false, true] as const).map((on) => (
          <button
            key={String(on)}
            type="button"
            role="radio"
            aria-checked={scanner.labelMode === on}
            className={scanner.labelMode === on ? 'chip chip--on' : 'chip'}
            onClick={() => {
              if (!on) setPendingGtin(null)
              scanner.setLabelMode(on)
            }}
          >
            {on ? 'Label' : 'Food & barcode'}
          </button>
        ))}
        <Link className="chip" to={withReturn('/scan/supplement', from)}>Supplement</Link>
      </div>

      <div className="chips scan__modes" role="radiogroup" aria-label="Logging">
        {(['single', 'multiple'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={settings.loggingMode === m}
            className={settings.loggingMode === m ? 'chip chip--on' : 'chip'}
            onClick={() => saveSetting('loggingMode', m)}
          >
            {m === 'single' ? 'One item' : 'Meal'}
          </button>
        ))}
      </div>

      <div className="scan__controls">
        <button type="button" className="icon-btn" onClick={() => (mealMode && !scanner.labelMode ? void startPlate(true) : scanner.pickPhoto())} aria-label={mealMode ? 'Choose a plate photo' : 'Choose a photo'}>
          <GalleryIcon />
        </button>
        <button
          type="button"
          className="shutter"
          onClick={scanner.captureNow}
          disabled={scanner.cameraState !== 'live'}
          aria-label={scanner.labelMode ? 'Read this label now' : 'Analyse this view now'}
        />
        <button type="button" className="icon-btn" onClick={manual} aria-label="Log without scanning">
          <PencilIcon />
        </button>
      </div>
      </>)}

      {mealMode && !scanner.labelMode && cameraOn && (
        <button type="button" className="btn btn--secondary scan__type" onClick={() => void startPlate(false)} disabled={scanner.cameraState !== 'live'}>
          Find foods on the plate
        </button>
      )}

      {meal.problem && (
        <p className="note model__error" role="alert">
          {meal.problem === 'load' ? 'Your unfinished meal couldn’t be loaded just now (it hasn’t been removed).' : 'This meal isn’t saved on the device yet.'}{' '}
          <button type="button" className="btn btn--ghost" onClick={meal.retry}>Try again</button>
        </p>
      )}
      {meal.meal && meal.meal.items.length > 0 && !plate && (
        <MealTray meal={meal.meal} onReview={() => navigate(withReturn('/scan/review', from))} />
      )}

      {duplicate && !draft && (
        <section className="card result" aria-label="Already in the meal">
          <p className="result__title result__title--quiet">{duplicate.name} is already in this meal</p>
          <p className="note" style={{ marginTop: 0 }}>It was just added. Add it again only if you had another one.</p>
          <div className="row">
            <button type="button" className="btn btn--secondary" onClick={() => addToMeal(duplicate, true)}>Add another</button>
            <button type="button" className="btn btn--ghost" onClick={() => setDuplicate(null)}>Skip</button>
          </div>
        </section>
      )}

      {!draft && !typedGtin && !scanner.labelMode && !plate && (
        typing ? (
          <BarcodeEntry onSubmit={enterBarcode} onCancel={() => setTyping(false)} />
        ) : (
          <button type="button" className="btn btn--ghost scan__type" onClick={() => setTyping(true)}>
            Type a barcode
          </button>
        )
      )}

      {saved && !draft && (
        <p className="note scan__saved" role="status">
          {saved}
          {from && (
            <>
              {' '}
              <Link to={from}>Back</Link>
            </>
          )}
        </p>
      )}

      {plate ? (
        <PlateReview
          photo={plate.photo}
          result={plate.result}
          progress={plate.progress}
          error={plate.error}
          onResult={(result) => setPlate((p) => p && { ...p, result })}
          onAdd={(d) => void addFromPlate(d)}
          onClose={closePlate}
        />
      ) : draft ? (
        <section className="card" aria-label="Confirm entry">
          <EntryForm
            key={draft.key}
            initial={draft.initial}
            showActivity={settings.showActivityContext && !mealMode}
            onSaved={onSaved}
            onCancel={closeDraft}
            {...(mealMode ? { onSubmitDraft: (d: EntryDraft) => addToMeal(d), submitLabel: 'Add to meal', inMeal: true } : {})}
          />
        </section>
      ) : scanner.label ? (
        <LabelResult scanner={scanner} gtin={pendingGtin} onLog={openDraft} />
      ) : scanner.labelMode ? (
        <LabelStatus scanner={scanner} gtin={pendingGtin} />
      ) : typedGtin ? (
        <BarcodeResult
          key={typedGtin}
          gtin={typedGtin}
          format="manual"
          onLog={openDraft}
          onScanLabel={scanLabel}
          onDismiss={() => {
            setTypedGtin(null)
            scanner.clearResults()
          }}
        />
      ) : scanner.barcode ? (
        <BarcodeResult
          key={scanner.barcode.gtin}
          gtin={scanner.barcode.gtin!}
          format={scanner.barcode.format}
          onLog={openDraft}
          onScanLabel={scanLabel}
          onDismiss={scanner.clearResults}
        />
      ) : scanner.food ? (
        <FoodResult key={`${scanner.food.modelId}-${scanner.food.elapsedMs}-${scanner.food.items[0]?.candidates[0]?.labelId}`} scanner={scanner} onLog={openDraft} />
      ) : null}

      {!scanner.labelMode && <ModelPanel scanner={scanner} />}
    </div>
  )
}

/** Manual barcode entry: digits only, check digit validated before any lookup. */
export function BarcodeEntry({ onSubmit, onCancel }: { onSubmit: (gtin: string) => void; onCancel: () => void }) {
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(false)
  return (
    <form
      className="card form"
      aria-label="Enter barcode"
      onSubmit={(e) => {
        e.preventDefault()
        const digits = text.replace(/\D/g, '')
        const gtin = normalizeGtin(digits)
        if (gtin) onSubmit(gtin)
        else setInvalid(true)
      }}
    >
      <label className="field">
        Barcode number
        <input
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setInvalid(false)
          }}
          placeholder="8, 12 or 13 digits"
        />
      </label>
      {invalid && <p className="note model__error" role="alert">That isn’t a valid barcode. Check the digits under the bars.</p>}
      <div className="row">
        <button type="submit" className="btn">Look up</button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

export function Viewfinder({ scanner, hints }: { scanner: Scanner; hints?: Partial<Record<Hint, string>> }) {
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
        <p className="viewfinder__hint" role="status">{hints?.[scanner.hint] ?? HINT_TEXT[scanner.hint]}</p>
      )}
      {(scanner.torch || scanner.zoom) && (
        <div className="viewfinder__tools">
          {scanner.zoom && (
            <button type="button" className="viewfinder__tool" onClick={scanner.zoom.cycle} aria-label={`Zoom ${scanner.zoom.level}×, change`}>
              {scanner.zoom.level}×
            </button>
          )}
          {scanner.torch && (
            <button type="button" className="viewfinder__tool" onClick={scanner.torch.toggle} aria-pressed={scanner.torch.on} aria-label="Torch">
              <TorchIcon />
            </button>
          )}
        </div>
      )}
      {scanner.cameraState !== 'live' && <CameraMessage scanner={scanner} />}
    </div>
  )
}

function CameraMessage({ scanner }: { scanner: Scanner }) {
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

const KEY_NUTRIENTS: NutrientKey[] = ['energy', 'protein', 'carbohydrate', 'fat', 'sugars', 'sodium']

/** Key nutrients for one label serving when stated, else per 100 g/ml. */
function NutrientSummary({ reference }: { reference: FoodReference }) {
  const serving = reference.servings.find((s) => s.kind === 'label')
  const unit = reference.basis === 'per-100ml' ? 'ml' : 'g'
  const values = serving ? scaleReference(reference, serving.grams, 'verified') : reference.nutrients
  const basis = serving
    ? reference.basis === 'per-serving' || /\d\s*(g|ml)\b/i.test(serving.label)
      ? `Per ${serving.label}`
      : `Per ${serving.label} (${roundAmount(serving.grams)} ${unit})`
    : `Per 100 ${unit}`
  return (
    <>
      <p className="note" style={{ margin: '4px 0' }}>{basis}</p>
      <dl className="nutrients">
        {KEY_NUTRIENTS.map((k) => (
          <div key={k}>
            <dt>{NUTRIENTS[k].label}</dt>
            <dd><ValueText value={values[k]} unit={NUTRIENTS[k].unit} /></dd>
          </div>
        ))}
      </dl>
    </>
  )
}

function BarcodeResult({
  gtin,
  format,
  onLog,
  onScanLabel,
  onDismiss,
}: {
  gtin: string
  format: string
  onLog: (d: EntryDraft) => void
  onScanLabel: (gtin: string) => void
  onDismiss: () => void
}) {
  const settings = useSettings()
  const [lookup, setLookup] = useState<BarcodeLookup | null>(null)
  const [consentOnce, setConsentOnce] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    getServices()
      .nutritionDb.lookupBarcode(gtin, { allowNetwork: true, consentOnce })
      .then((r) => live && setLookup(r))
      .catch((e: unknown) => live && setLookup({ status: 'error', message: String(e) }))
    return () => {
      live = false
    }
  }, [gtin, consentOnce, attempt])

  const identity: ConfirmedIdentity = { method: 'barcode', gtin, format }
  const retry = () => {
    setLookup(null)
    setAttempt((a) => a + 1)
  }

  if (lookup?.status === 'found') {
    const r = lookup.record
    return (
      <section className="card result" aria-label="Product found">
        <p className="result__eyebrow">{r.brand ?? 'Product'}</p>
        <p className="result__title">{r.name}</p>
        {r.packageQuantity && <p className="note" style={{ marginTop: 0 }}>{r.packageQuantity}</p>}
        <NutrientSummary reference={r.reference} />
        {r.ingredients && (
          <details className="note">
            <summary>Ingredients</summary>
            {r.ingredients}
          </details>
        )}
        <p className="note attribution">
          {r.reference.provenance.attribution ?? (r.reference.provenance.method === 'label-ocr' ? 'From a label you scanned' : 'Saved on this device')}
          {r.reference.provenance.method === 'barcode' && r.reference.provenance.note ? ` · ${r.reference.provenance.note}` : ''}
        </p>
        <div className="row">
          <button type="button" className="btn" onClick={() => onLog(draftFromReference(r.name, r.reference, { brand: r.brand, identity, system: settings.measurement }))}>
            Log
          </button>
          <button type="button" className="btn btn--ghost" onClick={onDismiss}>
            Scan again
          </button>
        </div>
      </section>
    )
  }

  if (lookup?.status === 'needs-consent') {
    return (
      <section className="card result" aria-label="Look up product">
        <p className="result__eyebrow">Barcode <span className="mono">{gtin}</span></p>
        <p className="result__title result__title--quiet">Look up online?</p>
        <p className="note" style={{ marginTop: 0 }}>Only the barcode number is sent to Open Food Facts. Never images.</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => setConsentOnce(true)}>Look up</button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={async () => {
              await saveSetting('productLookup', 'allowed')
              setLookup(null)
              setConsentOnce(true)
            }}
          >
            Always
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => onScanLabel(gtin)}>Scan label</button>
        </div>
      </section>
    )
  }

  if (lookup?.status === 'supplement') {
    return (
      <section className="card result" aria-label="Saved supplement">
        <p className="result__eyebrow">Barcode <span className="mono">{gtin}</span></p>
        <p className="result__title">{lookup.name}</p>
        <p className="note" style={{ marginTop: 0 }}>Saved on this device as a supplement, so it isn’t logged as food.</p>
        <div className="row">
          <Link className="btn" to={`/scan/supplement?product=${encodeURIComponent(lookup.key)}`}>Log supplement</Link>
          <button type="button" className="btn btn--ghost" onClick={onDismiss}>Scan again</button>
        </div>
      </section>
    )
  }

  const message: Record<string, string> = {
    'not-found': 'No product data for this barcode.',
    offline: 'You’re offline. Product lookup needs a connection.',
    'rate-limited': 'Too many lookups just now. Try again in a minute.',
    error: 'Product lookup is unavailable right now.',
  }
  return (
    <section className="card result" aria-label="Barcode found">
      <p className="result__eyebrow">Barcode <span className="mono">{gtin}</span></p>
      {lookup === null ? (
        <p className="result__title result__title--quiet">Looking up…</p>
      ) : (
        <>
          <p className="result__title result__title--quiet">{message[lookup.status]}</p>
          <p className="note" style={{ marginTop: 0 }}>Scan the nutrition label to save it on this device.</p>
        </>
      )}
      <div className="row">
        <button type="button" className="btn" onClick={() => onScanLabel(gtin)} disabled={lookup === null}>Scan label</button>
        <button type="button" className="btn btn--secondary" onClick={() => onLog({ ...draftFromReference('', undefined), identity })}>
          Log manually
        </button>
        {(lookup?.status === 'offline' || lookup?.status === 'error' || lookup?.status === 'rate-limited') && (
          <button type="button" className="btn btn--ghost" onClick={retry}>Retry</button>
        )}
        <button type="button" className="btn btn--ghost" onClick={onDismiss}>Scan again</button>
      </div>
    </section>
  )
}

/** Label mode before a label has been read: engine download, errors, context. */
function LabelStatus({ scanner, gtin }: { scanner: Scanner; gtin: string | null }) {
  if (scanner.ocrState === 'loading')
    return <p className="note scan__saved" role="status">Preparing label reader (about 7 MB, first time only)…</p>
  if (scanner.ocrState === 'error')
    return (
      <p className="note model__error" role="alert">
        {navigator.onLine ? 'The label reader couldn’t start or read that image. Try again, or log manually.' : 'You’re offline, and the label reader needs a connection the first time it’s used. Connect and try again, or log manually.'}
      </p>
    )
  return gtin ? <p className="note scan__saved">For barcode <span className="mono">{gtin}</span></p> : null
}

function LabelResult({ scanner, gtin, onLog }: { scanner: Scanner; gtin: string | null; onLog: (d: EntryDraft) => void }) {
  const { parsed } = scanner.label!
  // Computed once per reading (the component remounts for each new label).
  const [ref] = useState(() => labelToReference(parsed, gtin ?? `label-${Date.now()}`))
  const identity: ConfirmedIdentity | undefined = gtin ? { method: 'barcode', gtin } : undefined
  if (!ref) {
    return (
      <section className="card result" aria-label="Label not read">
        <p className="result__title result__title--quiet">Couldn’t read nutrition values</p>
        <p className="note" style={{ marginTop: 0 }}>Hold the Nutrition Facts flat and well lit, filling the frame.</p>
        <div className="row">
          <button type="button" className="btn" onClick={scanner.clearResults}>Try again</button>
          <button type="button" className="btn btn--secondary" onClick={() => onLog({ ...draftFromReference('', undefined), identity })}>
            Log manually
          </button>
        </div>
      </section>
    )
  }
  return (
    <section className="card result" aria-label="Label read">
      <p className="result__eyebrow">Nutrition label · {labelValueCount(parsed)} values</p>
      {parsed.servingsPerContainer !== undefined && (
        <p className="note" style={{ margin: 0 }}>{parsed.servingsPerContainer} servings per container</p>
      )}
      <NutrientSummary reference={ref.reference} />
      {ref.warning && <p className="note model__error">Some values look inconsistent — please check them.</p>}
      <div className="row">
        <button type="button" className="btn" onClick={() => onLog(draftFromReference('', ref.reference, { identity }))}>
          Review &amp; log
        </button>
        <button type="button" className="btn btn--ghost" onClick={scanner.clearResults}>Rescan</button>
      </div>
    </section>
  )
}

function FoodResult({ scanner, onLog }: { scanner: Scanner; onLog: (d: EntryDraft) => void }) {
  const settings = useSettings()
  const result = scanner.food!
  const raw = useMemo(() => result.items[0]?.candidates ?? [], [result])
  const modelTop = raw[0]?.labelId ?? ''
  // Earlier explicit corrections may move one of the model's own other answers first (never a new one).
  const corrections = useLiveQuery(() => correctionsFor(modelTop), [modelTop])
  const { candidates, corrected } = useMemo(() => applyCorrections(raw, corrections ?? []), [raw, corrections])
  const [chosen, setChosen] = useState(0)
  const [busy, setBusy] = useState(false)
  const pick = candidates[chosen]

  if (!result.isFood || !pick) {
    return (
      <section className="card result" aria-label="No food recognised">
        <p className="result__title result__title--quiet">No food recognised</p>
        <p className="note" style={{ marginTop: 0 }}>Try closer, with the food centred — or log it yourself.</p>
        <div className="row">
          <button type="button" className="btn btn--secondary" onClick={() => onLog(draftFromReference('', undefined))}>
            Log manually
          </button>
        </div>
      </section>
    )
  }

  const band = confidenceBand(pick.confidence)
  const lead = chosen > 0 ? 'Your choice' : corrected ? 'You chose this before' : band === 'likely' ? 'Looks like' : band === 'possible' ? 'Might be' : 'Not sure — maybe'
  const identity = (c: RecognitionCandidate): ConfirmedIdentity => ({
    method: 'recognition',
    labelId: c.labelId,
    confidence: c.confidence,
    modelId: result.modelId,
    ...(c.f101 ? { f101: c.f101 } : {}),
  })
  // Generic USDA values only where the dish maps reliably; otherwise nutrients stay unknown.
  const use = async (c: RecognitionCandidate) => {
    setBusy(true)
    // Remember explicit corrections (the user chose another of the model's answers) for next time.
    if (c.labelId !== modelTop) await recordCorrection(modelTop, c.labelId)
    else if (corrected) await weakenCorrection(modelTop, candidates[0].labelId)
    const generic = await getServices().nutritionDb.genericForLabel?.(c.foodRef?.id ?? c.labelId).catch(() => null)
    onLog(await withRememberedPortion(draftFromReference(generic?.name ?? c.displayName, generic?.reference, { identity: identity(c), system: settings.measurement })))
  }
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
        <button type="button" className="btn" disabled={busy} onClick={() => use(pick)}>
          Use this
        </button>
        <button type="button" className="btn btn--secondary" onClick={() => onLog(draftFromReference('', undefined))}>
          Something else
        </button>
        <button type="button" className="btn btn--ghost" onClick={scanner.clearResults}>
          Rescan
        </button>
      </div>
    </section>
  )
}

function ModelPanel({ scanner }: { scanner: Scanner }) {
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
  if (scanner.modelCached && rec.state === 'error') {
    // Installed but unable to start: everything else on this page keeps working.
    return (
      <section className="card model" aria-label="Food recognition unavailable">
        <p className="model__title">Food recognition is unavailable</p>
        <p className="note model__error" role="alert">{rec.message}</p>
        <p className="note">Barcodes, nutrition labels and typing a food still work.</p>
        <div className="row">
          <button type="button" className="btn btn--secondary" onClick={scanner.retryRecognition}>
            Retry
          </button>
          <Link className="btn btn--ghost" to="/settings">
            Settings
          </Link>
        </div>
      </section>
    )
  }
  return (
    <section className="card model" aria-label="Food recognition">
      <p className="model__title">Recognize food on this device</p>
      <p className="note" style={{ marginTop: 0 }}>
        Everyday foods — fruit, vegetables, staples, drinks, snacks and common dishes. A one-time download of about {mb} MB,
        stored on this device. Wi-Fi recommended. Camera images are analyzed on your device and never uploaded or saved. More
        options in Settings → Recognition.
      </p>
      {rec.state === 'error' && <p className="note model__error">{rec.message}</p>}
      <button type="button" className="btn btn--secondary" onClick={scanner.downloadModel}>
        {rec.state === 'error' ? 'Try again' : `Download (${mb} MB)`}
      </button>
    </section>
  )
}
