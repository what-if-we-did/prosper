import { useLiveQuery } from '../../data/useLiveQuery'
import { useEffect, useState } from 'react'
import { getEntry, listEntriesBetween } from '../../data/journalRepository'
import { logPlannedEntry, logPlannedMeal, plannedEntryId, savePlanned } from '../../data/athleticRepository'
import { listFavorites, listTemplates } from '../../data/savedRepository'
import { useSettings } from '../../data/useSettings'
import { isTime, type Occurrence } from '../../domain/athletic/schedule'
import { PLANNED_KIND_LABELS, type PlannedItem, type PlannedKind, type PlannedSource } from '../../domain/athletic/timeline'
import { draftFromReference, draftToEntry, type EntryDraft } from '../../domain/entryDraft'
import type { MealDraft } from '../../domain/meal'
import { recentDistinct } from '../../domain/recent'
import { draftFromItem, mealFromItems, relogDraft } from '../../domain/saved'
import { newId } from '../../lib/id'
import { shiftLocalDate, toLocalDate } from '../../lib/dates'
import { EntryForm } from '../journal/EntryForm'
import { FoodSearch } from '../journal/FoodSearch'
import { MealReview } from '../scan/MealReview'
import { sessionTitle, timeText } from './useFueling'

type SourceTab = 'favorites' | 'meals' | 'recent' | 'search'
const SOURCE_TABS: Record<SourceTab, string> = { favorites: 'Favorites', meals: 'Saved meals', recent: 'Familiar', search: 'Search' }

/** Pick what to plan from favorites, saved meals, recently logged (familiar) foods or the food search. */
function SourcePicker({ onPick }: { onPick: (label: string, kind: PlannedKind | undefined, source?: PlannedSource) => void }) {
  const { measurement } = useSettings()
  const today = toLocalDate()
  const [tab, setTab] = useState<SourceTab>('favorites')
  const [query, setQuery] = useState('')
  const favorites = useLiveQuery(listFavorites, [])
  const templates = useLiveQuery(listTemplates, [])
  const recent = useLiveQuery(async () => recentDistinct(await listEntriesBetween(shiftLocalDate(today, -30), today), 12), [today])
  const list: { id: string; label: string; meta?: string; kind?: PlannedKind; source?: PlannedSource }[] =
    tab === 'favorites'
      ? (favorites ?? []).map((f) => ({ id: f.id, label: f.item.food.name, kind: f.item.kind === 'drink' ? 'drink' : undefined, source: { kind: 'favorite', id: f.id } }))
      : tab === 'meals'
        ? (templates ?? []).map((t) => ({ id: t.id, label: t.name, meta: `${t.items.length} item${t.items.length === 1 ? '' : 's'}`, kind: 'meal', source: { kind: 'template', id: t.id } }))
        : tab === 'recent'
          ? (recent ?? []).map((e) => ({ id: e.id, label: e.food.name, kind: e.kind === 'drink' ? 'drink' : undefined, source: { kind: 'entry', id: e.id } }))
          : []
  return (
    <div className="plan-src">
      <div className="chips" role="tablist" aria-label="Plan from">
        {(Object.keys(SOURCE_TABS) as SourceTab[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'chip chip--on' : 'chip'} onClick={() => setTab(t)}>
            {SOURCE_TABS[t]}
          </button>
        ))}
      </div>
      {tab === 'search' ? (
        <>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search foods" aria-label="Search foods to plan" />
          <FoodSearch query={query} system={measurement} onPick={(d: EntryDraft) => onPick(d.name, d.kind === 'drink' ? 'drink' : undefined)} />
        </>
      ) : list.length ? (
        <ul className="plan-src__list">
          {list.map((x) => (
            <li key={x.id}>
              <button type="button" className="linkish" onClick={() => onPick(x.label, x.kind, x.source)}>
                {x.label}
              </button>
              {x.meta && <span className="muted"> · {x.meta}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="note">{tab === 'favorites' ? 'No favorites yet.' : tab === 'meals' ? 'No saved meals yet.' : 'Nothing logged in the last 30 days.'}</p>
      )}
    </div>
  )
}

/**
 * Plan a meal, snack or drink — anchored to a session so it moves with it,
 * or at an optional time. Plans are reminders, never counted as eaten.
 */
export function PlannedForm({ date, sessions, competitionId, initial, onDone }: { date: string; sessions: Occurrence[]; competitionId?: string; initial?: PlannedItem; onDone?: () => void }) {
  const initialAnchor = initial ? (initial.anchor && sessions.some((s) => s.key === initial.anchor!.occurrenceKey) ? initial.anchor.occurrenceKey : '') : (sessions[0]?.key ?? '')
  const [label, setLabel] = useState(initial?.label ?? '')
  const [kind, setKind] = useState<PlannedKind>(initial?.kind ?? 'snack')
  const [source, setSource] = useState<PlannedSource | undefined>(initial?.source)
  const [anchor, setAnchor] = useState(initialAnchor)
  const [relation, setRelation] = useState<'before' | 'after'>(initial?.anchor?.relation ?? 'before')
  const [minutes, setMinutes] = useState(String(initial?.anchor?.minutes ?? 60))
  const [time, setTime] = useState(initial?.time ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [picking, setPicking] = useState(false)
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!label.trim()) return
        const m = Number(minutes)
        const occ = sessions.find((s) => s.key === anchor)
        await savePlanned({
          ...(initial ? { id: initial.id } : {}),
          label: label.trim().slice(0, 80),
          kind,
          date: occ?.date ?? initial?.date ?? date,
          ...(occ ? { anchor: { occurrenceKey: occ.key, relation, minutes: Number.isInteger(m) && m >= 0 && m <= 720 ? m : 0 } } : isTime(time) ? { time } : {}),
          ...(competitionId ?? initial?.competitionId ? { competitionId: competitionId ?? initial?.competitionId } : {}),
          ...(notes.trim() ? { notes: notes.trim().slice(0, 200) } : {}),
          ...(source ? { source } : {}),
        })
        if (!initial) {
          setLabel('')
          setNotes('')
          setSource(undefined)
        }
        onDone?.()
      }}
    >
      <div className="form__grid">
        <label className="field">
          Plan
          <input
            value={label}
            onChange={(e) => {
              setLabel(e.target.value)
              setSource(undefined)
            }}
            placeholder="e.g. Turkey sandwich and juice"
            maxLength={80}
          />
        </label>
        <label className="field">
          Kind
          <select value={kind} onChange={(e) => setKind(e.target.value as PlannedKind)}>
            {(Object.keys(PLANNED_KIND_LABELS) as PlannedKind[]).map((k) => (
              <option key={k} value={k}>
                {PLANNED_KIND_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button type="button" className="linkish" aria-expanded={picking} onClick={() => setPicking(!picking)}>
        {picking ? 'Hide food choices' : 'Choose from favorites, saved meals, familiar foods or search'}
      </button>
      {picking && (
        <SourcePicker
          onPick={(l, k, s) => {
            setLabel(l.slice(0, 80))
            if (k) setKind(k)
            setSource(s)
            setPicking(false)
          }}
        />
      )}
      <div className="form__grid">
        <label className="field">
          When
          <select value={anchor} onChange={(e) => setAnchor(e.target.value)}>
            {sessions.map((s) => (
              <option key={s.key} value={s.key}>
                Around {sessionTitle(s)} ({timeText(s.start)})
              </option>
            ))}
            <option value="">{sessions.length ? 'At a set time, or untimed' : 'At a set time, or untimed'}</option>
          </select>
        </label>
        {anchor ? (
          <>
            <label className="field">
              Minutes
              <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))} />
            </label>
            <label className="field">
              Before or after
              <select value={relation} onChange={(e) => setRelation(e.target.value as 'before' | 'after')}>
                <option value="before">before it starts</option>
                <option value="after">after it ends</option>
              </select>
            </label>
          </>
        ) : (
          <label className="field">
            Time (optional)
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        )}
      </div>
      <label className="field">
        Notes (optional)
        <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={200} placeholder="e.g. pack the night before" />
      </label>
      <p className="note">Plans are reminders for you. They are never counted as food you’ve eaten, even after their time passes — log it when you have it.</p>
      <div className="row">
        <button type="submit" className="btn btn--secondary" disabled={!label.trim()}>
          {initial ? 'Save plan' : 'Add to plan'}
        </button>
        {onDone && initial && (
          <button type="button" className="btn btn--ghost" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}

type Start = { kind: 'entry'; draft: EntryDraft } | { kind: 'meal'; meal: MealDraft } | { kind: 'loading' }

/**
 * Log a planned item after explicit confirmation: the shared entry form (or
 * Meal Review for a saved meal), starting from the plan's food, at the actual
 * time (now, unless changed). Logged at most once per plan.
 */
export function LogPlanned({ p, onDone }: { p: PlannedItem; onDone: () => void }) {
  const { measurement } = useSettings()
  const [start, setStart] = useState<Start>({ kind: 'loading' })
  const [meal, setMeal] = useState<MealDraft | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    const plain = () => ({ kind: 'entry' as const, draft: { ...draftFromReference(p.label, undefined, { system: measurement, kind: p.kind === 'drink' ? 'drink' : 'food' }), name: p.label } })
    async function load(): Promise<Start> {
      const s = p.source
      if (s?.kind === 'favorite') {
        const f = (await listFavorites()).find((x) => x.id === s.id)
        if (f) return { kind: 'entry', draft: draftFromItem(f.item) }
      } else if (s?.kind === 'template') {
        const t = (await listTemplates()).find((x) => x.id === s.id)
        if (t) return { kind: 'meal', meal: mealFromItems(t.items, { meal: plannedEntryId(p.id), item: newId }, { occasion: t.occasion }) }
      } else if (s?.kind === 'entry') {
        const e = await getEntry(s.id)
        if (e) return { kind: 'entry', draft: relogDraft(e) }
      }
      return plain()
    }
    void load().then((x) => {
      if (!live) return
      setStart(x)
      if (x.kind === 'meal') setMeal(x.meal)
    })
    return () => {
      live = false
    }
  }, [p, measurement])

  const done = (r: 'logged' | 'already' | 'missing') => {
    if (r === 'logged') onDone()
    else setMessage(r === 'already' ? 'This plan has already been logged. Edit the entry in the Journal instead.' : 'This plan no longer exists.')
  }

  return (
    <div className="plan-log">
      <p className="note">
        Confirm what you actually had and when. The time starts at now, not the planned time — change it if you ate earlier. Logging adds it to your journal once.
      </p>
      {message && (
        <p className="note" role="status">
          {message}
        </p>
      )}
      {start.kind === 'loading' ? (
        <p className="note">Loading…</p>
      ) : start.kind === 'meal' && meal ? (
        <MealReview meal={meal} onChange={setMeal} title={`Log ${p.label}`} saveLabel="Log as eaten" onSave={async () => done(await logPlannedMeal(p.id, meal))} onDiscard={onDone} />
      ) : start.kind === 'entry' ? (
        <EntryForm mode="new" initial={start.draft} showActivity={false} submitLabel="Log as eaten" onSubmitDraft={async (d) => done(await logPlannedEntry(p.id, draftToEntry(d)))} onCancel={onDone} />
      ) : null}
    </div>
  )
}
