import { useState } from 'react'
import { addEntries, listEntriesBetween } from '../../data/journalRepository'
import { listFavorites, listTemplates, rememberPortions, removeHabit } from '../../data/savedRepository'
import { offerUndoLog } from '../../data/undo'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useSettings } from '../../data/useSettings'
import { occasionFor } from '../../domain/entryDraft'
import type { JournalEntry } from '../../domain/journal'
import { formatServing } from '../../domain/measurement'
import { entryFromItem } from '../../domain/saved'
import { logAgain, sameAsYesterday, usuals, withFavorites } from '../../domain/usuals'
import { shiftLocalDate, toLocalDate } from '../../lib/dates'
import { newId } from '../../lib/id'
import { Sheet } from '../../ui/Sheet'
import { useSaveError } from '../../ui/useSaveError'
import { LogSheet } from './TodayParts'

const NAME = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack: 'snack', other: 'snack' } as const
const currentOccasion = () => occasionFor(new Date().toISOString())

/**
 * Logging first: a box to type in, and the foods usually had at this time of
 * day, logged with one tap and undoable.
 */
export function OneTap() {
  const { measurement, habits } = useSettings()
  const templates = useLiveQuery(listTemplates, [])
  const today = toLocalDate()
  const occasion = currentOccasion()
  const entries = useLiveQuery(() => listEntriesBetween(shiftLocalDate(today, -30), today), [today])
  const favorites = useLiveQuery(listFavorites, [])
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState(false)
  const { error, attempt } = useSaveError()

  async function log(from: JournalEntry[], label: string) {
    if (busy) return
    setBusy(true)
    await attempt('That couldn’t be saved. Nothing was logged; try again.', async () => {
      const now = new Date().toISOString()
      const meal = from.length > 1 ? { id: newId() } : undefined
      const rows = await addEntries(from.map((e) => logAgain(e, now, meal)))
      offerUndoLog(rows, label)
      await rememberPortions(rows).catch(() => {})
    })
    setBusy(false)
  }

  // Favorites have no id of their own as entries: their row's id keys the list.
  const list = entries && favorites ? withFavorites(usuals(entries, occasion), favorites.map((f) => ({ ...entryFromItem(f.item), id: f.id }))) : []
  const yesterday = entries ? sameAsYesterday(entries, today, occasion) : []
  const mine = (templates ?? []).filter((t) => habits.includes(t.id))
  return (
    <section className="card onetap" aria-label="Log food">
      <button type="button" className="onetap__search" onClick={() => setSearching(true)} aria-haspopup="dialog">
        What did you have?
      </button>
      {list.length > 0 && (
        <>
          <h2 className="onetap__title" id="onetap-usuals">
            Tap to log {NAME[occasion]}
          </h2>
          <ul className="onetap__list" aria-labelledby="onetap-usuals">
            {list.map((e) => (
              <li key={e.id}>
                <button type="button" className="onetap__item" disabled={busy} onClick={() => void log([e], `Logged ${e.food.name}`)}>
                  <span>{e.food.name}</span>
                  <span className="muted">{e.serving.quantity === 1 && e.serving.description ? e.serving.description : formatServing(e.serving, measurement)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {mine.length > 0 && (
        <>
          <h2 className="onetap__title" id="onetap-habits">
            Your habits
          </h2>
          <ul className="onetap__habits" aria-labelledby="onetap-habits">
            {mine.map((t) => (
              <li key={t.id}>
                <button type="button" className="onetap__item" disabled={busy} onClick={() => void log(t.items.map((i) => entryFromItem(i)), `Logged ${t.name}`)}>
                  {t.name}
                </button>
                <button type="button" className="btn btn--ghost" aria-label={`Remove habit ${t.name}`} onClick={() => void attempt('That couldn’t be removed. Try again.', () => removeHabit(t.id))}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {yesterday.length > 0 && (
        <button type="button" className="btn btn--secondary onetap__again" disabled={busy} onClick={() => void log(yesterday, `Logged yesterday’s ${NAME[occasion]}`)}>
          Same {NAME[occasion]} as yesterday
          <span className="onetap__what">{yesterday.map((e) => e.food.name).join(', ')}</span>
        </button>
      )}
      {error && (
        <p className="note model__error" role="alert">
          {error}
        </p>
      )}
      <Sheet open={searching} title="Log food or drink" onClose={() => setSearching(false)} confirmDiscard focusNow>
        <LogSheet onDone={() => setSearching(false)} />
      </Sheet>
    </section>
  )
}
