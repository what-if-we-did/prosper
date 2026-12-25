import { useEffect, useState } from 'react'
import { countEntries } from '../../data/journalRepository'
import { addFavoriteFromDraft, listFavorites, removeFavorite } from '../../data/savedRepository'
import { saveSetting } from '../../data/settingsRepository'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useSettings } from '../../data/useSettings'
import { getServices, RECOGNITION_MODELS, type ModelInstallState, type ModelKey } from '../../services'
import { useSaveError } from '../../ui/useSaveError'
import { FoodSearch } from '../journal/FoodSearch'

const EXAMPLES = ['coffee', 'banana', 'eggs', 'yogurt', 'bread', 'rice']
const model = RECOGNITION_MODELS[0]

/** First run, once: a few usual foods, then the optional recognition download. Skippable. */
export function Welcome() {
  const { welcomeDone, measurement } = useSettings()
  const entries = useLiveQuery(countEntries, [])
  const favorites = useLiveQuery(listFavorites, [])
  const [query, setQuery] = useState('')
  const [step, setStep] = useState<'foods' | 'camera'>('foods')
  const [started, setStarted] = useState(false)
  const { error, attempt } = useSaveError()

  // Only for a journal that is new when first seen; it stays up while foods are picked.
  if (!started && entries === 0 && !welcomeDone) setStarted(true)
  if (!started || welcomeDone) return null

  const finish = () => void attempt('That couldn’t be saved. Try again.', () => saveSetting('welcomeDone', true))
  return (
    <section className="card form welcome" aria-labelledby="welcome-title">
      {step === 'foods' ? (
        <>
          <h2 className="card__title" id="welcome-title">
            What do you eat often?
          </h2>
          <p className="note">Pick a few, and they’ll be one tap to log. Everything stays on this device.</p>
          <label className="field">
            Search foods
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. oatmeal" />
          </label>
          <div className="chips" role="group" aria-label="Examples">
            {EXAMPLES.map((x) => (
              <button key={x} type="button" className="chip" onClick={() => setQuery(x)}>
                {x}
              </button>
            ))}
          </div>
          {query.trim() && (
            <FoodSearch
              query={query}
              system={measurement}
              onPick={(d) => {
                setQuery('')
                void attempt('That food couldn’t be saved. Try again.', () => addFavoriteFromDraft(d))
              }}
            />
          )}
          {!!favorites?.length && (
            <ul className="chips welcome__picked" aria-label="Picked">
              {favorites.map((f) => (
                <li key={f.id}>
                  <button type="button" className="chip chip--on" aria-label={`Remove ${f.item.food.name}`} onClick={() => void removeFavorite(f.id)}>
                    {f.item.food.name}
                    {f.item.serving.description && ` · ${f.item.serving.description}`} ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={() => setStep('camera')}>
              {favorites?.length ? 'Next' : 'Skip this'}
            </button>
          </div>
        </>
      ) : (
        <CameraStep onDone={finish} />
      )}
      {error && (
        <p className="note model__error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

function CameraStep({ onDone }: { onDone: () => void }) {
  const rec = getServices().recognition
  const [states, setStates] = useState<Record<ModelKey, ModelInstallState> | null>(null)
  useEffect(() => rec.subscribeModels?.(setStates), [rec])
  const s = states?.[model.key]
  const size = Math.round(model.approxBytes / 1e6)
  return (
    <>
      <h2 className="card__title" id="welcome-title">
        Recognize food with the camera?
      </h2>
      <p className="note">A one-time download of about {size} MB. Wi-Fi recommended. Pictures are analyzed on this device and never uploaded. Barcodes and typing work without it.</p>
      {s?.state === 'downloading' && <progress max={100} value={Math.round(s.fraction * 100)} aria-label="Download" />}
      {s?.state === 'installed' && <p className="note" role="status">Ready to use.</p>}
      {s?.state === 'error' && (
        <p className="note model__error" role="alert">
          {s.message}
        </p>
      )}
      <div className="row">
        {(s?.state === 'absent' || s?.state === 'error') && rec.installModel && (
          <button type="button" className="btn" onClick={() => rec.installModel!(model.key).catch(() => {})}>
            Download ({size} MB)
          </button>
        )}
        <button type="button" className="btn btn--secondary" onClick={onDone}>
          {s?.state === 'installed' || s?.state === 'downloading' ? 'Done' : 'Not now'}
        </button>
      </div>
    </>
  )
}
