import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { StoredSupplementProduct } from '../../data/db'
import { saveSetting } from '../../data/settingsRepository'
import { getSupplementProduct } from '../../data/supplementRepository'
import { formatSupplementAmount } from '../../domain/supplement'
import { parseSupplementFacts } from '../../domain/supplementFactsParser'
import { safeReturn } from '../../lib/returnTo'
import { lookupSupplementBarcode, type SupplementLookup } from '../../services/nutrition/localNutritionDb'
import { GalleryIcon, PencilIcon } from '../../ui/icons-scan'
import { BarcodeEntry, Viewfinder } from '../scan/ScanPage'
import { useScanner } from '../scan/useScanner'
import { blankDraft, draftFromFacts, draftFromProduct, type SupplementDraft } from './draft'
import { SupplementForm } from './SupplementForm'
import { SupplementLog } from './SupplementLog'

const HINTS = { label: 'Point at the Supplement Facts', closer: 'Fill the frame with the Supplement Facts', aim: 'Point at the barcode' }
/** Auto-captured frames need a few readable rows; a tap on the shutter always shows what was read. */
const acceptLabel = (text: string) => (parseSupplementFacts(text)?.rowCount ?? 0) >= 2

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
  const scanner = useScanner(form === null, { acceptLabel, barcodeOnly: true })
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
    scanner.clearResults()
    if (entry) setSaved('Added to your journal.')
    if (productParam) navigate('/scan/supplement', { replace: true })
  }

  const parsed = useMemo(() => (scanner.label ? parseSupplementFacts(scanner.label.text) : null), [scanner.label])
  const fromLabel = () => {
    if (!parsed) return
    open(draftFromFacts(parsed.facts, { source: 'label-scan', ...(parsed.servingRead ? {} : { servingAmount: '', taken: '', servingUnread: true }), ...(gtin ? { barcode: gtin } : {}), ...(named ? { name: named.name, brand: named.brand ?? '' } : {}) }))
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
      {labelOn && scanner.ocrState === 'error' && <p className="note model__error" role="alert">The label reader couldn’t start or read that image. Try again, or enter it by hand.</p>}

      {scanner.label && labelOn && !typed ? (
        parsed && parsed.rowCount > 0 ? (
          <section className="card result" aria-label="Supplement Facts read">
            <p className="result__eyebrow">{parsed.titled ? 'Supplement Facts' : 'Label'} · {parsed.rowCount} {parsed.rowCount === 1 ? 'row' : 'rows'} read</p>
            <p className="note" style={{ marginTop: 0 }}>{parsed.servingRead ? `Serving ${formatSupplementAmount(parsed.facts.servingSize.amount, parsed.facts.servingSize.unit)}` : 'Serving size not read — you’ll enter it on the next screen'}{parsed.facts.servingsPerContainer ? ` · ${parsed.facts.servingsPerContainer} per container` : ''}</p>
            <ul className="note supp-read">
              {parsed.facts.ingredients.slice(0, 8).map((i, n) => (
                <li key={n}>{i.name}{i.amount !== undefined ? ` ${i.qualifier === 'less-than' ? '< ' : ''}${i.amount} ${i.unit}` : ''}{i.form ? ` (${i.form})` : ''}</li>
              ))}
              {parsed.facts.ingredients.length > 8 && <li>+ {parsed.facts.ingredients.length - 8} more</li>}
            </ul>
            {!parsed.titled && <p className="note model__error">This doesn’t look like a Supplement Facts panel. For food, use Scan → Label.</p>}
            <p className="note">Reading can miss or misread rows. Check each one against the label on the next screen.</p>
            <div className="row">
              <button type="button" className="btn" onClick={fromLabel}>Review</button>
              <button type="button" className="btn btn--ghost" onClick={scanner.clearResults}>Rescan</button>
            </div>
          </section>
        ) : (
          <section className="card result" aria-label="Label not read">
            <p className="result__title result__title--quiet">Couldn’t read Supplement Facts</p>
            <p className="note" style={{ marginTop: 0 }}>Hold the panel flat and well lit, filling the frame.</p>
            <div className="row">
              <button type="button" className="btn" onClick={scanner.clearResults}>Try again</button>
              <button type="button" className="btn btn--secondary" onClick={() => open(blankDraft())}>Enter by hand</button>
            </div>
          </section>
        )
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

function SupplementBarcode({ gtin, onProduct, onScanLabel, onDismiss }: { gtin: string; onProduct: (d: SupplementDraft) => void; onScanLabel: (code: string, name?: { name: string; brand?: string }) => void; onDismiss: () => void }) {
  const [consentOnce, setConsentOnce] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [lookup, setLookup] = useState<SupplementLookup | null>(null)
  const [product, setProduct] = useState<StoredSupplementProduct | undefined>()
  useEffect(() => {
    let live = true
    void lookupSupplementBarcode(gtin, { consentOnce })
      .catch((): SupplementLookup => ({ status: 'error', message: 'lookup failed' }))
      .then(async (r) => {
        const p = r.status === 'saved' ? await getSupplementProduct(r.key) : undefined
        if (!live) return
        setProduct(p)
        setLookup(r)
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
        <p className="result__title result__title--quiet">Look up the name online?</p>
        <p className="note" style={{ marginTop: 0 }}>Only the barcode number is sent to Open Food Facts, for the product name and brand. Amounts always come from your label.</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => { setLookup(null); setConsentOnce(true) }}>Look up</button>
          <button type="button" className="btn btn--secondary" onClick={async () => { await saveSetting('productLookup', 'allowed'); setLookup(null); setConsentOnce(true) }}>Always</button>
          <button type="button" className="btn btn--ghost" onClick={() => onScanLabel(gtin)}>Scan label</button>
        </div>
      </section>
    )
  }
  const found = lookup?.status === 'found' ? { name: lookup.name, brand: lookup.brand } : undefined
  const message: Record<string, string> = {
    found: '',
    'saved-as-food': 'This barcode is saved as a food on this device. You can still record it as a supplement.',
    'not-found': 'No product name found for this barcode.',
    offline: 'You’re offline. The name lookup needs a connection.',
    'rate-limited': 'Too many lookups just now. Try again in a minute.',
    error: 'Product lookup is unavailable right now.',
    saved: '',
  }
  return (
    <section className="card result" aria-label="Barcode found">
      <p className="result__eyebrow">Barcode <span className="mono">{gtin}</span></p>
      {lookup === null ? (
        <p className="result__title result__title--quiet">Looking up…</p>
      ) : found ? (
        <>
          <p className="result__eyebrow">{found.brand ?? 'Open Food Facts'}</p>
          <p className="result__title">{found.name}</p>
          <p className="note" style={{ marginTop: 0 }}>Name from Open Food Facts (crowd-sourced, not verified). Scan the Supplement Facts for the amounts.</p>
        </>
      ) : (
        <p className="result__title result__title--quiet">{message[lookup.status] || 'No product name found for this barcode.'}</p>
      )}
      <div className="row">
        <button type="button" className="btn" disabled={lookup === null} onClick={() => onScanLabel(gtin, found)}>Scan Supplement Facts</button>
        <button type="button" className="btn btn--secondary" onClick={() => onProduct({ ...blankDraft(), barcode: gtin, source: 'barcode', ...(found ? { name: found.name, brand: found.brand ?? '' } : {}) })}>Enter by hand</button>
        {(lookup?.status === 'offline' || lookup?.status === 'error' || lookup?.status === 'rate-limited') && <button type="button" className="btn btn--ghost" onClick={() => { setLookup(null); setAttempt((a) => a + 1) }}>Retry</button>}
        <button type="button" className="btn btn--ghost" onClick={onDismiss}>Dismiss</button>
      </div>
    </section>
  )
}
