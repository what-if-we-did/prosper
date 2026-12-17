import { useState } from 'react'
import { clearLink, deletePlanned, setLink } from '../../data/athleticRepository'
import { useSettings } from '../../data/useSettings'
import { evaluateGuidance, sessionContext } from '../../domain/athletic/guidance'
import { isTrainingSession, type Occurrence } from '../../domain/athletic/schedule'
import { buildTimeline, NOTHING_RECORDED, PLANNED_KIND_LABELS, RELATION_LABELS, windowIntake, type EntryLink, type Relation } from '../../domain/athletic/timeline'
import type { JournalEntry } from '../../domain/journal'
import { formatServing, type MeasurementSystem } from '../../domain/measurement'
import { TallyAmount } from '../nutrition/shared'
import { GuidanceList } from './GuidanceList'
import { sessionTitle, timeText, type FuelingData } from './useFueling'

/** Chronological view: sessions, recorded entries (with their session context) and plans. */
export function TimelineCard({ data, range, title = 'Fueling timeline' }: { data: FuelingData; range?: { from: number; to: number }; title?: string }) {
  const { measurement: system } = useSettings()
  const r = range ?? data.range
  const { items, untimed } = buildTimeline(r, data.entries, data.occurrences, data.associations, data.planned)
  const names = new Map(data.occurrences.map((o) => [o.key, `${sessionTitle(o)} (${timeText(o.start)})`]))
  const linkOf = new Map(data.links.map((l) => [l.entryId, l]))
  const choices = data.occurrences.filter((o) => o.status !== 'cancelled' && o.type !== 'rest')

  return (
    <section className="card" aria-labelledby="timeline-title">
      <h2 className="card__title" id="timeline-title">{title}</h2>
      {items.length === 0 ? (
        <p className="note">Nothing scheduled or recorded for this period. {NOTHING_RECORDED}</p>
      ) : (
        <ol className="timeline">
          {items.map((it) => {
            if (it.kind === 'session-start' || it.kind === 'session-end') {
              const o = it.occurrence
              const start = it.kind === 'session-start'
              return (
                <li key={`${it.kind}-${o.key}`} className={`tl tl--session tl--${o.status}`}>
                  <span className="tl__time">{timeText(it.at)}</span>
                  <span className="tl__body">
                    <strong>
                      {start ? (o.timeUncertain ? 'About ' : '') + 'Start' : 'End'}: {sessionTitle(o)}
                    </strong>
                    <span className="muted"> · {o.status === 'scheduled' ? 'Scheduled' : o.status === 'completed' ? 'Completed' : 'Cancelled'}</span>
                  </span>
                </li>
              )
            }
            if (it.kind === 'planned')
              return (
                <li key={`p-${it.planned.id}`} className="tl tl--planned">
                  <span className="tl__time">{timeText(it.at)}</span>
                  <span className="tl__body">
                    <span className="badge">Planned</span> {PLANNED_KIND_LABELS[it.planned.kind]}: {it.planned.label}
                    <button type="button" className="icon-btn" aria-label={`Remove plan ${it.planned.label}`} onClick={() => void deletePlanned(it.planned.id)}>
                      ×
                    </button>
                  </span>
                </li>
              )
            return <EntryItem key={it.entry.id} entry={it.entry} at={it.at} system={system} names={names} assoc={it.associations} link={linkOf.get(it.entry.id)} choices={choices} />
          })}
        </ol>
      )}
      {untimed.length > 0 && (
        <>
          <p className="note">Planned, time not set:</p>
          <ul className="entries">
            {untimed.map((p) => (
              <li key={p.id} className="tl tl--planned">
                <span className="badge">Planned</span> {PLANNED_KIND_LABELS[p.kind]}: {p.label}
                <button type="button" className="icon-btn" aria-label={`Remove plan ${p.label}`} onClick={() => void deletePlanned(p.id)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="note">Planned items are not counted as eaten. Each recorded item counts once in totals, even when it sits between two sessions.</p>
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
}: {
  entry: JournalEntry
  at: number
  system: MeasurementSystem
  names: Map<string, string>
  assoc: { occurrenceKey: string; relation: Relation; manual: boolean }[]
  link?: EntryLink
  choices: Occurrence[]
}) {
  const [editing, setEditing] = useState(false)
  const label = assoc.length ? assoc.map((a) => `${RELATION_LABELS[a.relation]} ${names.get(a.occurrenceKey) ?? 'session'}`).join(' · ') : 'Not linked to a session'
  return (
    <li className="tl tl--entry">
      <span className="tl__time">{timeText(at)}</span>
      <span className="tl__body">
        {entry.food.name} <span className="muted">· {formatServing(entry.serving, system)}</span>
        <span className="tl__ctx">
          {label}
          {link ? ' (set by you)' : ''}{' '}
          <button type="button" className="linkish" onClick={() => setEditing(!editing)} aria-expanded={editing}>
            Change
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
          <p className="note">
            {w.entries.map((e) => e.food.name).join(', ')}. Recorded intake only — anything not logged isn't included. "—" means not recorded, "≥" means some items lack the value.
          </p>
        </>
      )}
      <h3 className="nrow__h">Guidance</h3>
      <GuidanceList result={result} system={system} empty="No specific guidance applies to this part of the session." />
    </section>
  )
}
