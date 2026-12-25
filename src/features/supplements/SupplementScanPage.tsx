import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { StoredSupplementProduct } from '../../data/db'
import { saveSetting } from '../../data/settingsRepository'
import { getSupplementProduct } from '../../data/supplementRepository'
import { formatSupplementAmount } from '../../domain/supplement'
import { labelRead, mergeReads, type LabelRead } from '../../domain/supplementCapture'
import { parseSupplementFacts } from '../../domain/supplementFactsParser'
import { safeReturn } from '../../lib/returnTo'
import { DSLD_NAME, dsldLabel, type DsldCandidate, type DsldResult, type DsldSummary } from '../../services/nutrition/dsld'
import { lookupSupplementBarcode, lookupSupplementLabels, searchSupplementLabels, type SupplementLookup } from '../../services/nutrition/localNutritionDb'
import { GalleryIcon, PencilIcon } from '../../ui/icons-scan'
import { BarcodeEntry, Viewfinder } from '../scan/ScanPage'
import { useScanner } from '../scan/useScanner'
import { blankDraft, draftFromDsld, draftFromProduct, draftFromRead, type SupplementDraft } from './draft'
import { SupplementForm } from './SupplementForm'
import { SupplementLog } from './SupplementLog'

const HINTS = { label: 'Point at the Supplement Facts', closer: 'Fill the frame with the Supplement Facts', aim: 'Point at the barcode', nobarcode: 'No barcode yet — move closer, or try the torch' }
/** Auto-captured frames need a few readable rows; a tap on the shutter always shows what was read. */
const acceptLabel = (text: string) => (parseSupplementFacts(text)?.rowCount ?? 0) >= 2
/** OCR label profile: rows read plus the serving size; a capture reading this much needs no extra pass. */
const labelProfile = {
  score: (text: string) => {
    const p = parseSupplementFacts(text)
    return p ? p.rowCount + (p.servingRead ? 1 : 0) : 0
  },
  enough: 4,
}

/**
 * Scan → Supplement (capture task: no view toggle). Read the Supplement Facts
 * with on-device OCR, or a barcode (saved supplement, or name and brand from
 * Open Food Facts with consent), then confirm every row before anything is
 * saved. Saved supplements log in one tap below the camera.
 */
export function SupplementScanPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const from = safeReturn(params.get('from'))
  const productParam = params.get('product')
  const [form, setForm] = useState<{ key: number; draft: SupplementDraft } | null>(null)
  const [mode, setMode] = useState<'label' | 'barcode'>('label')
  const [gtin, setGtin] = useState<string | null>(null)
  const [named, setNamed] = useState<{ name: string; brand?: string } | null>(null)
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  /** Earlier photos of this panel (a label that wraps around the bottle), merged with the current one. */
  const [reads, setReads] = useState<LabelRead[]>([])
  const scanner = useScanner(form === null, { acceptLabel, labelProfile, barcodeOnly: true })
  const { setLabelMode } = scanner
  const labelOn = scanner.labelMode

  // Label mode is the default here; barcode mode turns it off.
  useEffect(() => {
    if (form === null) setLabelMode(mode === 'label')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, form === null])

  // ?product=KEY (from a food barcode scan of a saved supplement): open it ready to log.
  useEffect(() => {
    if (!productParam) return
    void getSupplementProduct(productParam).then((p) => p && setForm({ key: Date.now(), draft: draftFromProduct(p) }))
  }, [productParam])

  const open = useCallback((draft: SupplementDraft) => setForm({ key: Date.now(), draft }), [])
  const done = (entry?: unknown) => {
    setForm(null)
    setGtin(null)
    setTyped(null)
    setNamed(null)
    setReads([])
    scanner.clearResults()
    if (entry) setSaved('Added to your journal.')
    if (productParam) navigate('/scan/supplement', { replace: true })
  }

  const parsed = useMemo(() => (scanner.label ? parseSupplementFacts(scanner.label.text) : null), [scanner.label])
  const current = useMemo(() => (parsed && parsed.rowCount > 0 ? labelRead(parsed, scanner.label?.lines) : null), [parsed, scanner.label])
  const merged = useMemo(() => {
    const all = current ? [...reads, current] : reads
    return all.length ? all.reduce(mergeReads) : null
  }, [reads, current])
  const fromLabel = () => {
    if (!merged) return
    open(draftFromRead(merged, { ...(gtin ? { barcode: gtin } : {}), ...(named ? { name: named.name, brand: named.brand ?? '' } : {}) }))
  }
  const addPhoto = () => {
    if (current) setReads((r) => [...r, current])
    scanner.clearResults()
  }
  const rescan = () => {
    setReads([])
    scanner.clearResults()
  }
  const scanLabelFor = (code: string, name?: { name: string; brand?: string }) => {
    setGtin(code)
    setTyped(null)
    setNamed(name ?? null)
    scanner.clearResults()
    setMode('label')
  }

  if (form) {
    return (
      <div className="page scan">
        <h1 className="page__title">Supplement</h1>
        <section className="card" aria-label="Confirm supplement">
          <SupplementForm key={form.key} initial={form.draft} onSaved={done} onCancel={() => done()} />
        </section>
      </div>
    )
  }

  const code = typed ?? (mode === 'barcode' ? (scanner.barcode?.gtin ?? null) : null)
  return (
    <div className="page scan">
      <p className="note" style={{ margin: 0 }}>
        <Link to={from ?? '/scan'}>‹ {from ? 'Back' : 'Scan'}</Link>
      </p>
      <h1 className="page__title">Scan a supplement</h1>
      <Viewfinder scanner={scanner} hints={HINTS} />
      <div className="chips scan__modes" role="radiogroup" aria-label="Scan mode">
        {(['label', 'barcode'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'chip chip--on' : 'chip'} onClick={() => { setMode(m); scanner.clearResults() }}>
            {m === 'label' ? 'Supplement Facts' : 'Barcode'}
          </button>
        ))}
      </div>
      <div className="scan__controls">
        <button type="button" className="icon-btn" onClick={scanner.pickPhoto} aria-label="Choose a photo">
          <GalleryIcon />
        </button>
        <button type="button" className="shutter" onClick={scanner.captureNow} disabled={scanner.cameraState !== 'live'} aria-label={labelOn ? 'Read this label now' : 'Look for a barcode now'} />
        <button type="button" className="icon-btn" onClick={() => open(blankDraft())} aria-label="Enter by hand">
          <PencilIcon />
        </button>
      </div>

      {saved && <p className="note scan__saved" role="status">{saved}{from && <> <Link to={from}>Back</Link></>}</p>}
      {gtin && labelOn && !scanner.label && <p className="note scan__saved">For barcode <span className="mono">{gtin}</span>{named ? ` · ${named.name}` : ''}</p>}
      {labelOn && scanner.ocrState === 'loading' && <p className="note scan__saved" role="status">Preparing label reader (about 7 MB, first time only)…</p>}
      {labelOn && scanner.ocrState === 'error' && <p className="note model__error" role="alert">
        {navigator.onLine ? 'The label reader couldn’t start or read that image. Try again, or enter it by hand.' : 'You’re offline, and the label reader needs a connection the first time it’s used. Connect and try again, or enter it by hand.'}
      </p>}

      {scanner.label && labelOn && !typed ? (
        current && merged ? (
          <LabelResult read={merged} glare={Boolean(scanner.label.glare)} onReview={fromLabel} onAddPhoto={addPhoto} onRescan={rescan} />
        ) : (
          <section className="card result" aria-label="Label not read">
            <p className="result__title result__title--quiet">Couldn’t read Supplement Facts</p>
            <p className="note" style={{ marginTop: 0 }}>
              {scanner.label.glare ? 'Glare is hiding part of the label. Tilt it slightly away from the light (or turn the torch off) and try again.' : 'Hold the panel flat and well lit, filling the frame.'}
            </p>
            <div className="row">
              <button type="button" className="btn" onClick={scanner.clearResults}>Try again</button>
              {merged ? (
                <button type="button" className="btn btn--secondary" onClick={fromLabel}>Review what’s read</button>
              ) : (
                <button type="button" className="btn btn--secondary" onClick={() => open(blankDraft())}>Enter by hand</button>
              )}
            </div>
          </section>
        )
      ) : labelOn && merged && !typed ? (
        <section className="card result" aria-label="Label so far">
          <p className="result__eyebrow">{merged.captures} {merged.captures === 1 ? 'photo' : 'photos'} · {merged.facts.ingredients.length} rows so far</p>
          <p className="note" style={{ marginTop: 0 }}>Point at the rest of the panel. Rows read again aren’t added twice.</p>
          <div className="row">
            <button type="button" className="btn" onClick={fromLabel}>Review</button>
            <button type="button" className="btn btn--ghost" onClick={rescan}>Start over</button>
          </div>
        </section>
      ) : !labelOn && scanner.barcodeMiss && !typed ? (
        <section className="card result" aria-label="No barcode found">
          <p className="result__title result__title--quiet">No barcode found in that photo</p>
          <p className="note" style={{ marginTop: 0 }}>Fill the frame with the barcode, keep it flat and avoid glare. Small bottles may need the zoom.</p>
          <div className="row">
            <button type="button" className="btn" onClick={scanner.clearResults}>Try again</button>
            <button type="button" className="btn btn--secondary" onClick={() => { scanner.clearResults(); setTyping(true) }}>Type the number</button>
          </div>
        </section>
      ) : code ? (
        <SupplementBarcode key={code} gtin={code} onProduct={open} onScanLabel={scanLabelFor} onDismiss={() => { setTyped(null); scanner.clearResults() }} />
      ) : typing ? (
        <BarcodeEntry onSubmit={(g) => { setTyping(false); setGtin(null); setTyped(g) }} onCancel={() => setTyping(false)} />
      ) : (
        <button type="button" className="btn btn--ghost scan__type" onClick={() => setTyping(true)}>Type a barcode</button>
      )}

      <section className="card" aria-label="My supplements">
        <SupplementLog scanLink={false} onDone={() => setSaved('Added to your journal.')} />
      </section>
    </div>
  )
}

function LabelResult({ read, glare, onReview, onAddPhoto, onRescan }: { read: LabelRead; glare: boolean; onReview: () => void; onAddPhoto: () => void; onRescan: () => void }) {
  const { facts } = read
  const toCheck = read.checks.filter(Boolean).length
  return (
    <section className="card result" aria-label="Supplement Facts read">
      <p className="result__eyebrow">
        {read.titled ? 'Supplement Facts' : 'Label'} · {facts.ingredients.length} {facts.ingredients.length === 1 ? 'row' : 'rows'} read{read.captures > 1 ? ` from ${read.captures} photos` : ''}
      </p>
      <p className="note" style={{ marginTop: 0 }}>
        {read.servingRead ? `Serving ${formatSupplementAmount(facts.servingSize.amount, facts.servingSize.unit)}` : read.servingConflict ? 'Photos read different serving sizes — you’ll enter it on the next screen' : 'Serving size not read — you’ll enter it on the next screen'}
        {facts.servingsPerContainer ? ` · ${facts.servingsPerContainer} per container` : ''}
      </p>
      <ul className="note supp-read">
        {facts.ingredients.slice(0, 8).map((i, n) => (
          <li key={n}>
            {i.name}{i.amount !== undefined ? ` ${i.qualifier === 'less-than' ? '< ' : ''}${i.amount} ${i.unit}` : ''}{i.form ? ` (${i.form})` : ''}{read.checks[n] ? ' · check' : ''}
          </li>
        ))}
        {facts.ingredients.length > 8 && <li>+ {facts.ingredients.length - 8} more</li>}
      </ul>
      {!read.titled && <p className="note model__error">This doesn’t look like a Supplement Facts panel. For food, use Scan → Label.</p>}
      {toCheck > 0 && <p className="note">{toCheck} {toCheck === 1 ? 'row was' : 'rows were'} hard to read — you’ll confirm {toCheck === 1 ? 'it' : 'them'} on the next screen.</p>}
      {glare && <p className="note">Some glare was seen. If rows are missing, tilt the label slightly and add another photo.</p>}
      <p className="note">Reading can miss or misread rows. Check each one against the label on the next screen.</p>
      <div className="row">
        <button type="button" className="btn" onClick={onReview}>Review</button>
        <button type="button" className="btn btn--secondary" onClick={onAddPhoto}>Add another photo</button>
        <button type="button" className="btn btn--ghost" onClick={onRescan}>Rescan</button>
      </div>
    </section>
  )
}

type LabelsState = DsldResult<DsldCandidate> | { status: 'needs-consent' } | { status: 'skipped' }

function SupplementBarcode({ gtin, onProduct, onScanLabel, onDismiss }: { gtin: string; onProduct: (d: SupplementDraft) => void; onScanLabel: (code: string, name?: { name: string; brand?: string }) => void; onDismiss: () => void }) {
  const [consentOnce, setConsentOnce] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [lookup, setLookup] = useState<SupplementLookup | null>(null)
  const [labels, setLabels] = useState<LabelsState | null>(null)
  const [product, setProduct] = useState<StoredSupplementProduct | undefined>()
  const [searching, setSearching] = useState(false)
  useEffect(() => {
    let live = true
    void lookupSupplementBarcode(gtin, { consentOnce })
      .catch((): SupplementLookup => ({ status: 'error', message: 'lookup failed' }))
      .then(async (r) => {
        const p = r.status === 'saved' ? await getSupplementProduct(r.key) : undefined
        if (!live) return
        setProduct(p)
        setLookup(r)
        // Label amounts from DSLD only when a lookup was allowed and nothing is saved for this barcode.
        // An Open Food Facts failure doesn't stop it: DSLD reports its own (e.g. offline) status.
        if (r.status === 'saved' || r.status === 'saved-as-food' || r.status === 'needs-consent') {
          setLabels({ status: 'skipped' })
          return
        }
        const l = await lookupSupplementLabels(gtin, { consentOnce }).catch((): LabelsState => ({ status: 'error', message: 'lookup failed' }))
        if (live) setLabels(l)
      })
    return () => {
      live = false
    }
  }, [gtin, consentOnce, attempt])

  if (lookup?.status === 'saved' && product) {
    return (
      <section className="card result" aria-label="Saved supplement">
        <p className="result__eyebrow">{product.brand ?? 'My supplement'}</p>
        <p className="result__title">{product.name}</p>
        <p className="note" style={{ marginTop: 0 }}>Usually {formatSupplementAmount(product.usualAmount ?? product.facts.servingSize.amount, product.facts.servingSize.unit)} · saved on this device</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => onProduct(draftFromProduct(product))}>Log</button>
          <button type="button" className="btn btn--ghost" onClick={onDismiss}>Scan again</button>
        </div>
      </section>
    )
  }
  if (lookup?.status === 'needs-consent') {
    return (
      <section className="card result" aria-label="Look up product">
        <p className="result__eyebrow">Barcode <span className="mono">{gtin}</span></p>
        <p className="result__title result__title--quiet">Look it up online?</p>
        <p className="note" style={{ marginTop: 0 }}>Only the barcode number is sent: to Open Food Facts for the name, and to the {DSLD_NAME} for label amounts you’ll check against your bottle.</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => { setLookup(null); setLabels(null); setConsentOnce(true) }}>Look up</button>
          <button type="button" className="btn btn--secondary" onClick={async () => { await saveSetting('productLookup', 'allowed'); setLookup(null); setLabels(null); setConsentOnce(true) }}>Always</button>
          <button type="button" className="btn btn--ghost" onClick={() => onScanLabel(gtin)}>Scan label</button>
        </div>
      </section>
    )
  }
  const found = lookup?.status === 'found' ? { name: lookup.name, brand: lookup.brand } : undefined
  const candidates = labels?.status === 'found' ? labels.items : []
  const message: Record<string, string> = {
    'saved-as-food': 'This barcode is saved as a food on this device. You can still record it as a supplement.',
    'not-found': 'Barcode read, but no product was found for it online.',
    offline: 'Barcode read. You’re offline, so it can’t be looked up.',
    'rate-limited': 'Barcode read. Too many lookups just now — try again in a minute.',
    error: 'Barcode read, but product lookup is unavailable right now.',
  }
  const labelsNote =
    labels === null && lookup !== null ? `Checking the ${DSLD_NAME}…`
      : labels?.status === 'error' ? `The ${DSLD_NAME} couldn’t be reached.`
        : labels?.status === 'rate-limited' ? `The ${DSLD_NAME} is busy; try again in a minute.`
          : labels?.status === 'not-found' && found ? `No label for this barcode in the ${DSLD_NAME}.`
            : null
  const retryable = lookup?.status === 'offline' || lookup?.status === 'error' || lookup?.status === 'rate-limited' || labels?.status === 'error' || labels?.status === 'rate-limited'
  return (
    <section className="card result" aria-label="Barcode found">
      <p className="result__eyebrow">Barcode <span className="mono">{gtin}</span></p>
      {lookup === null ? (
        <p className="result__title result__title--quiet">Looking up…</p>
      ) : candidates.length ? (
        <>
          <p className="result__title">{candidates.length === 1 ? 'Label found' : `${candidates.length} label versions found`}</p>
          <p className="note" style={{ marginTop: 0 }}>From the {DSLD_NAME}. Choose the one that matches your bottle — you’ll check every amount before saving.</p>
          <DsldChoices items={candidates} onChoose={(c) => onProduct(draftFromDsld(c, { barcode: gtin }))} />
        </>
      ) : found ? (
        <>
          <p className="result__eyebrow">{found.brand ?? 'Open Food Facts'}</p>
          <p className="result__title">{found.name}</p>
          <p className="note" style={{ marginTop: 0 }}>Name from Open Food Facts (crowd-sourced, not verified). Scan the Supplement Facts for the amounts.</p>
        </>
      ) : (
        <p className="result__title result__title--quiet">
          {labels === null
            ? 'Looking up…'
            : lookup.status === 'offline' && labels.status === 'not-found'
              ? `Barcode read. No label for it in the ${DSLD_NAME}, and Open Food Facts couldn’t be reached.`
              : message[lookup.status] ?? message['not-found']}
        </p>
      )}
      {labelsNote && !candidates.length && <p className="note">{labelsNote}</p>}
      {searching ? (
        <NameSearch initial={found ? [found.brand, found.name].filter(Boolean).join(' ') : ''} onChoose={(c) => onProduct(draftFromDsld(c, { barcode: gtin, source: 'manual' }))} onCancel={() => setSearching(false)} />
      ) : (
        <div className="row">
          <button type="button" className="btn" disabled={lookup === null} onClick={() => onScanLabel(gtin, found)}>Scan Supplement Facts</button>
          {labels !== null && !candidates.length && lookup?.status !== 'saved-as-food' && <button type="button" className="btn btn--secondary" onClick={() => setSearching(true)}>Search by name</button>}
          <button type="button" className="btn btn--secondary" onClick={() => onProduct({ ...blankDraft(), barcode: gtin, source: 'barcode', ...(found ? { name: found.name, brand: found.brand ?? '' } : {}) })}>Enter by hand</button>
          {retryable && <button type="button" className="btn btn--ghost" onClick={() => { setLookup(null); setLabels(null); setAttempt((a) => a + 1) }}>Retry</button>}
          <button type="button" className="btn btn--ghost" onClick={onDismiss}>Dismiss</button>
        </div>
      )}
    </section>
  )
}

const when = (c: { offMarket: boolean; entryDate?: string }) => [c.entryDate ? `entered ${c.entryDate.slice(0, 4)}` : '', c.offMarket ? 'off the market' : ''].filter(Boolean).join(' · ')

function DsldChoices({ items, onChoose }: { items: DsldCandidate[]; onChoose: (c: DsldCandidate) => void }) {
  return (
    <ul className="supp-choices">
      {items.map((c) => (
        <li key={c.id}>
          <button type="button" className="btn btn--secondary supp-choice" onClick={() => onChoose(c)}>
            <span>{c.brand ? `${c.brand} · ` : ''}{c.name}</span>
            <span className="note">
              {c.servingRead ? formatSupplementAmount(c.facts.servingSize.amount, c.facts.servingSize.unit) : 'serving not given'} · {c.facts.ingredients.length} rows{when(c) ? ` · ${when(c)}` : ''}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Brand or product name search in DSLD when the barcode isn't found. Nothing is chosen automatically. */
function NameSearch({ initial, onChoose, onCancel }: { initial: string; onChoose: (c: DsldCandidate) => void; onCancel: () => void }) {
  const [q, setQ] = useState(initial)
  const [state, setState] = useState<{ status: 'idle' | 'busy' } | DsldResult<DsldSummary> | { status: 'needs-consent' }>({ status: 'idle' })
  const [opening, setOpening] = useState<number | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)
  const search = async (ev: FormEvent) => {
    ev.preventDefault()
    setState({ status: 'busy' })
    setState(await searchSupplementLabels(q).catch((): DsldResult<DsldSummary> => ({ status: 'error', message: 'search failed' })))
  }
  const choose = async (id: number) => {
    setOpening(id)
    setOpenError(null)
    const r = await dsldLabel(id).catch((): DsldResult<DsldCandidate> => ({ status: 'error', message: 'failed' }))
    setOpening(null)
    if (r.status === 'found') onChoose(r.items[0])
    else setOpenError('That label couldn’t be opened. Try again, or scan the Supplement Facts.')
  }
  const text: Record<string, string> = {
    'not-found': 'No labels matched. Try the brand and product name as printed.',
    offline: 'You’re offline. Searching needs a connection.',
    'rate-limited': 'Too many searches just now. Try again in a minute.',
    error: `The ${DSLD_NAME} couldn’t be reached.`,
    'needs-consent': 'Online lookups are off (Settings → Data & privacy).',
  }
  return (
    <div className="supp-search">
      <form className="row" onSubmit={search} role="search">
        <label className="field" style={{ flex: 1 }}>
          <span className="visually-hidden">Brand and product name</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Brand and product name" autoComplete="off" />
        </label>
        <button type="submit" className="btn" disabled={q.trim().length < 3 || state.status === 'busy'}>Search</button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancel</button>
      </form>
      <p className="note" style={{ margin: 0 }}>Sends only what you type to the {DSLD_NAME}.</p>
      {state.status === 'busy' && <p className="note" role="status">Searching…</p>}
      {state.status === 'found' && (
        <ul className="supp-choices">
          {state.items.map((c) => (
            <li key={c.id}>
              <button type="button" className="btn btn--secondary supp-choice" disabled={opening !== null} onClick={() => choose(c.id)}>
                <span>{c.brand ? `${c.brand} · ` : ''}{c.name}</span>
                <span className="note">{opening === c.id ? 'Opening…' : when(c) || 'DSLD label'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {text[state.status] && <p className="note">{text[state.status]}</p>}
      {openError && <p className="note model__error" role="alert">{openError}</p>}
    </div>
  )
}
