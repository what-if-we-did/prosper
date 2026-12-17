import type { MeasurementSystem } from '../domain/measurement'
import { formatVolume } from '../domain/measurement'
import type { DaySummary } from '../domain/summary'
import { TotalText } from './ValueText'

/** Descriptive totals only — no targets, no scores, no "remaining". */
export function DaySummaryCard({ summary, system }: { summary: DaySummary; system: MeasurementSystem }) {
  const n = summary.nutrients
  const partial = [n.energy, n.protein, n.carbohydrate, n.fat].some((t) => !t.complete && t.knownAmount !== null)
  return (
    <section className="card" aria-labelledby="summary-title">
      <h2 className="card__title" id="summary-title">
        What you've logged
      </h2>
      <div className="stats">
        <Stat label="Energy"><TotalText total={n.energy} unit="kcal" /></Stat>
        <Stat label="Protein"><TotalText total={n.protein} unit="g" /></Stat>
        <Stat label="Carbohydrate"><TotalText total={n.carbohydrate} unit="g" /></Stat>
        <Stat label="Fat"><TotalText total={n.fat} unit="g" /></Stat>
        <Stat label="Fluids" hydration><TotalText total={summary.fluidMl} unit="mL" convert={(ml) => formatVolume(ml, system)} /></Stat>
      </div>
      {partial && <p className="note">“≥” means some items don't have this value yet, so the true total is higher.</p>}
    </section>
  )
}

function Stat({ label, hydration, children }: { label: string; hydration?: boolean; children: React.ReactNode }) {
  return (
    <div className={hydration ? 'stat stat--hydration' : 'stat'}>
      <div className="stat__label">{label}</div>
      <div className="stat__value">{children}</div>
    </div>
  )
}
