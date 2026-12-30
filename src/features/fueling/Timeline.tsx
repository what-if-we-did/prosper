import { Fold } from '../../ui/Fold'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useConfirm } from '../../ui/useConfirm'
import { useState, type ReactNode } from 'react'
import { clearLink, deletePlanned, isPlannedLogged, setLink } from '../../data/athleticRepository'
import { useSettings } from '../../data/useSettings'
import { evaluateGuidance, sessionContext } from '../../domain/athletic/guidance'
import { INTENSITY_LABELS, isTrainingSession, type Occurrence } from '../../domain/athletic/schedule'
import { buildTimeline, NOTHING_RECORDED, PLANNED_KIND_LABELS, RELATION_LABELS, windowIntake, type EntryLink, type PlannedItem, type Relation } from '../../domain/athletic/timeline'
import { draftFromEntry } from '../../domain/entryDraft'
import type { JournalEntry } from '../../domain/journal'
import { formatServing, type MeasurementSystem } from '../../domain/measurement'
import { TallyAmount } from '../nutrition/shared'
import { GuidanceList } from './GuidanceList'
import { Sheet } from '../../ui/Sheet'
import { ActivityIcon, DropIcon, PillIcon, UtensilsIcon } from '../../ui/icons'
import { EntryForm } from '../journal/EntryForm'
import { LogPlanned, PlannedForm } from './PlanParts'
import { SupplementForm } from '../supplements/SupplementForm'
import { draftFromEntry as supplementDraft } from '../supplements/draft'
import { sessionTitle, timeText, type FuelingData } from './useFueling'

type PlanRow = { p: PlannedItem; at?: number }

const STATUS_TEXT = { scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled' } as const

/** Which planned items have a confirmed, still-existing journal record. */
function useLoggedPlans(planned: readonly PlannedItem[]) {
  return useLiveQuery(async () => {
    const out = new Set<string>()
    for (const p of planned) if (await isPlannedLogged(p)) out.add(p.id)
    return out
  }, [planned]) ?? new Set<string>()
}

/**
 * Chronological view: sessions, recorded entries (with their session context)
 * and plans, each with an explicit status. Plans are never counted as eaten
 * and become "Logged" only after the user confirms them.
 */
export function TimelineCard({ data, range, title = 'Fueling timeline', action }: { data: FuelingData; range?: { from: number; to: number }; title?: string; action?: ReactNode }) {
  const { measurement: system, view } = useSettings()
  const [confirmUi, confirm] = useConfirm()
  const visual = view !== 'data'
  const r = range ?? data.range
  const { items, untimed } = buildTimeline(r, data.entries, data.occurrences, data.associations, data.planned)
  const names = new Map(data.occurrences.map((o) => [o.key, `${sessionTitle(o)} (${timeText(o.start)})`]))
  const linkOf = new Map(data.links.map((l) => [l.entryId, l]))
  const choices = data.occurrences.filter((o) => o.status !== 'cancelled' && o.type !== 'rest')
  const logged = useLoggedPlans(data.planned)
  const [sheet, setSheet] = useState<{ mode: 'edit' | 'log'; p: PlannedItem } | { mode: 'entry'; e: JournalEntry } | null>(null)
  const sessionsFor = (p: PlannedItem) => choices.filter((o) => o.date === p.date || o.key === p.anchor?.occurrenceKey)
  // Visual shows each session once, as a time range; Data keeps start and end rows.
  const [showLogged, setShowLogged] = useState(false)
  const loggedCount = items.filter((it) => it.kind === 'entry').length
  const shown = items.filter((it) => (showLogged || it.kind !== 'entry') && (!visual || it.kind !== 'session-end'))

  const planRow = ({ p, at }: PlanRow) => {
    const isLogged = logged.has(p.id)
    return (
      <li key={`p-${p.id}`} className={`tl tl--planned${isLogged ? ' tl--logged' : ''}`}>
        <span className="tl__time">{at === undefined ? 'No time' : timeText(at)}</span>
        {visual && (
          <span className="tl__icon" aria-hidden="true">
            {p.kind === 'drink' ? <DropIcon /> : <UtensilsIcon />}
          </span>
        )}
        <span className="tl__body">
          <span className="tl__line">
            <span className={isLogged ? 'badge badge--logged' : 'badge'}>{isLogged ? 'Logged' : 'Planned'}</span>
            {at === undefined && <span className="badge badge--muted">Untimed</span>} {PLANNED_KIND_LABELS[p.kind]}: <strong>{p.label}</strong>
          </span>
          {p.notes && <span className="tl__ctx">{p.notes}</span>}
          {p.anchor && <span className="tl__ctx">{p.anchor.minutes} min {p.anchor.relation} {names.get(p.anchor.occurrenceKey) ?? 'a session'}</span>}
          <span className="tl__actions">
            {!isLogged && (
              <button type="button" className="linkish" onClick={() => setSheet({ mode: 'log', p })}>
                Log as eaten…
              </button>
            )}
            <button type="button" className="linkish" onClick={() => setSheet({ mode: 'edit', p })}>
              Edit
            </button>
            <button type="button" className="linkish" aria-label={`Remove plan ${p.label}`} onClick={async () => {
                if (await confirm({ title: `Remove “${p.label}”?`, body: <p>The plan is removed. Journal entries are not affected.</p>, action: 'Remove plan' })) await deletePlanned(p.id)
              }}>
              Remove
            </button>
          </span>
        </span>
      </li>
    )
  }

  return (
    <section className={visual ? 'card ftl-card' : 'card ftl-card ftl-card--data'} aria-labelledby="timeline-title">
      <div className="card__head">
        <h2 className="card__title" id="timeline-title">
          {title}
        </h2>
        {action}
      </div>
      {loggedCount > 0 && (
        <button type="button" className="btn btn--ghost" aria-expanded={showLogged} onClick={() => setShowLogged(!showLogged)}>
          {showLogged ? 'Hide' : 'Show'} logged foods ({loggedCount})
        </button>
      )}
      {items.length === 0 && untimed.length === 0 ? (
        <p className="note">Nothing scheduled, planned or recorded for this period. {NOTHING_RECORDED}</p>
      ) : (
        <ol className={visual ? 'ftl' : 'ftl ftl--data'}>
          {shown.map((it) => {
            if (it.kind === 'session-start' || it.kind === 'session-end') {
              const o = it.occurrence
              const start = it.kind === 'session-start'
              return (
                <li key={`${it.kind}-${o.key}`} className={`tl tl--session tl--${o.status}`}>
                  <span className="tl__time">
                    {o.timeUncertain ? '~' : ''}
                    {timeText(it.at)}
                  </span>
                  {visual && (
                    <span className="tl__icon" aria-hidden="true">
                      <ActivityIcon />
                    </span>
                  )}
                  <span className="tl__body">
                    <span className="tl__line">
                      <strong>{visual ? sessionTitle(o) : `${start ? 'Start' : 'End'}: ${sessionTitle(o)}`}</strong>
                      {visual && o.end > o.start && <span className="muted"> · until {timeText(o.end)}</span>}
                    </span>
                    <span className="tl__ctx">
                      <span className={`badge badge--context status--${o.status}`}>{STATUS_TEXT[o.status]}</span>
                      {o.timeUncertain && <span className="badge badge--muted">Estimated time</span>}
                      {o.intensity ? ` ${INTENSITY_LABELS[o.intensity]}` : ''}
                    </span>
                  </span>
                </li>
              )
            }
            if (it.kind === 'planned') return planRow({ p: it.planned, at: it.at })
            return (
              <EntryItem
                key={it.entry.id}
                entry={it.entry}
                at={it.at}
                system={system}
                names={names}
                assoc={it.associations}
                link={linkOf.get(it.entry.id)}
                choices={choices}
                visual={visual}
                onEdit={() => setSheet({ mode: 'entry', e: it.entry })}
              />
            )
          })}
          {untimed.map((p) => planRow({ p }))}
        </ol>
      )}
      <p className="note">Recorded items are only what you logged; planned items are not counted as eaten and are never marked logged automatically. Each recorded item counts once in totals, even when it sits between two sessions.</p>
      <Sheet open={sheet !== null} title={sheet?.mode === 'log' ? 'Log planned item' : sheet?.mode === 'edit' ? 'Edit plan' : 'Edit entry'} onClose={() => setSheet(null)}>
        {sheet?.mode === 'log' && <LogPlanned key={sheet.p.id} p={sheet.p} onDone={() => setSheet(null)} />}
        {sheet?.mode === 'edit' && <PlannedForm key={sheet.p.id} date={sheet.p.date} sessions={sessionsFor(sheet.p)} initial={sheet.p} onDone={() => setSheet(null)} />}
        {sheet?.mode === 'entry' && (sheet.e.kind === 'supplement' ? (
          <SupplementForm key={sheet.e.id} mode="edit" prior={sheet.e} initial={supplementDraft(sheet.e, 'edit')!} onSaved={() => setSheet(null)} onCancel={() => setSheet(null)} />
        ) : (
          <EntryForm key={sheet.e.id} mode="edit" prior={sheet.e} initial={draftFromEntry(sheet.e)} showActivity={false} onSaved={() => setSheet(null)} onCancel={() => setSheet(null)} />
        ))}
      </Sheet>
      {confirmUi}
    </section>
  )
}

function EntryItem({
  entry,
  at,
  system,
  names,
  assoc,
  link,
  choices,
  visual,
  onEdit,
}: {
  entry: JournalEntry
  at: number
  system: MeasurementSystem
  names: Map<string, string>
  assoc: { occurrenceKey: string; relation: Relation; manual: boolean }[]
  link?: EntryLink
  choices: Occurrence[]
  visual: boolean
  onEdit: () => void
}) {
  const [editing, setEditing] = useState(false)
  const label = assoc.length ? assoc.map((a) => `${RELATION_LABELS[a.relation]} ${names.get(a.occurrenceKey) ?? 'session'}`).join(' · ') : 'Not linked to a session'
  return (
    <li className="tl tl--entry">
      <span className="tl__time">{timeText(at)}</span>
      {visual && (
        <span className="tl__icon" aria-hidden="true">
          {entry.kind === 'drink' ? <DropIcon /> : entry.kind === 'supplement' ? <PillIcon /> : <UtensilsIcon />}
        </span>
      )}
      <span className="tl__body">
        <span className="tl__line">
          <span className="badge badge--recorded">Recorded</span> <strong>{entry.food.name}</strong> <span className="muted">· {formatServing(entry.serving, system)}</span>
        </span>
        <span className="tl__ctx">
          {label}
          {link ? ' (set by you)' : ''}{' '}
          <button type="button" className="linkish" onClick={() => setEditing(!editing)} aria-expanded={editing}>
            Change session
          </button>{' '}
          <button type="button" className="linkish" onClick={onEdit}>
            Edit entry
          </button>
        </span>
        {editing && (
          <label className="field">
            Session for this entry
            <select
              value={link ? (link.occurrenceKey ?? 'none') : 'auto'}
              onChange={(e) => {
                const v = e.target.value
                void (v === 'auto' ? clearLink(entry.id) : setLink(entry.id, v === 'none' ? null : v))
                setEditing(false)
              }}
            >
              <option value="auto">Automatic (by time)</option>
              <option value="none">Not linked to a session</option>
              {choices.map((o) => (
                <option key={o.key} value={o.key}>
                  {sessionTitle(o)} ({timeText(o.start)})
                </option>
              ))}
            </select>
          </label>
        )}
      </span>
    </li>
  )
}

const PHASES: Relation[] = ['before', 'during', 'after']

/** One session: recorded intake in each window beside the guidance that applies. */
export function SessionContextCard({ o, data }: { o: Occurrence; data: FuelingData }) {
  const { profile, measurement: system } = useSettings()
  const [phase, setPhase] = useState<Relation>(() => (Date.now() < o.start ? 'before' : Date.now() < o.end ? 'during' : 'after'))
  if (!isTrainingSession(o)) return null
  const ctx = sessionContext(o, data.occurrences)
  const w = windowIntake(o, phase, data.entries, data.associations)
  const result = evaluateGuidance(profile, ctx, phase)
  return (
    <section className="card" aria-label={`Around ${sessionTitle(o)}`}>
      <h2 className="card__title">
        {sessionTitle(o)} <span className="muted">· {timeText(o.start)}</span>
      </h2>
      {ctx.hoursToNextSession !== undefined && ctx.hoursToNextSession < 8 && <p className="note">Another session starts {Math.round(ctx.hoursToNextSession * 10) / 10} h after this one ends.</p>}
      <div className="chips" role="tablist" aria-label="Phase">
        {PHASES.map((p) => (
          <button key={p} type="button" role="tab" aria-selected={phase === p} className={phase === p ? 'chip chip--on' : 'chip'} onClick={() => setPhase(p)}>
            {RELATION_LABELS[p]}
          </button>
        ))}
      </div>
      <h3 className="nrow__h">Recorded {phase === 'before' ? 'in the 4 hours before' : phase === 'during' ? 'during' : 'in the 2 hours after'}</h3>
      {w.nothingRecorded ? (
        <p className="note">{NOTHING_RECORDED}</p>
      ) : (
        <>
          <dl className="facts facts--inline">
            <dt>Carbohydrate</dt>
            <dd>
              <TallyAmount t={w.carbohydrate} system={system} />
            </dd>
            <dt>Protein</dt>
            <dd>
              <TallyAmount t={w.protein} system={system} />
            </dd>
            <dt>Drinks</dt>
            <dd>
              <TallyAmount t={w.fluids} system={system} />
            </dd>
          </dl>
          {w.entries.length > 0 && (
            <Fold key={phase} label={`Show foods (${w.entries.length})`}>
              <p className="note">{w.entries.map((e) => e.food.name).join(', ')}</p>
            </Fold>
          )}
          <p className="note">
            Recorded intake only — anything not logged isn't included. "—" means not recorded, "≥" means some items lack the value.
          </p>
        </>
      )}
      <h3 className="nrow__h">Guidance</h3>
      <GuidanceList result={result} system={system} empty="No specific guidance applies to this part of the session." />
    </section>
  )
}
