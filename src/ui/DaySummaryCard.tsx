import type { MeasurementSystem } from '../domain/measurement'
import { formatVolume } from '../domain/measurement'
import type { DaySummary } from '../domain/summary'
import { Link } from 'react-router'
import { TotalText } from './ValueText'
import { DropIcon, EggIcon, FlameIcon, GrainIcon, LeafIcon, OliveIcon } from './icons'

/** Descriptive totals only — no targets, no scores, no "remaining". */
export function DaySummaryCard({ summary, system, link }: { summary: DaySummary; system: MeasurementSystem; link?: string }) {
  const n = summary.nutrients
  const partial = [n.energy, n.protein, n.carbohydrate, n.fat].some((t) => !t.complete && t.knownAmount !== null)
  return (
    <section className="card" aria-labelledby="summary-title">
      <h2 className="card__title" id="summary-title">
        What you've logged
      </h2>
      <div className="stats">
        <Stat icon={<FlameIcon />} label="Energy"><TotalText total={n.energy} unit="kcal" /></Stat>
        <Stat icon={<EggIcon />} label="Protein"><TotalText total={n.protein} unit="g" /></Stat>
        <Stat icon={<GrainIcon />} label="Carbohydrate"><TotalText total={n.carbohydrate} unit="g" /></Stat>
        <Stat icon={<OliveIcon />} label="Fat"><TotalText total={n.fat} unit="g" /></Stat>
        <Stat icon={<LeafIcon />} label="Fiber"><TotalText total={n.fiber} unit="g" /></Stat>
        <Stat icon={<DropIcon />} label="Fluids" hydration><TotalText total={summary.fluidMl} unit="mL" convert={(ml) => formatVolume(ml, system)} /></Stat>
      </div>
      {partial && <p className="note">“≥” means some items don't have this value yet, so the true total is higher.</p>}
      {link && (
        <p className="note">
          <Link to={link}>Vitamins, minerals and reference values →</Link>
        </p>
      )}
    </section>
  )
}

function Stat({ label, hydration, icon, children }: { label: string; hydration?: boolean; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={hydration ? 'stat stat--hydration' : 'stat'}>
      {icon && <span className="stat__icon" aria-hidden="true">{icon}</span>}
      <div className="stat__label">{label}</div>
      <div className="stat__value">{children}</div>
    </div>
  )
}
