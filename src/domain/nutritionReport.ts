/**
 * Nutrition report (1F): CSV text for a date range, built locally from the
 * same aggregation the screens use. Unknown values are left blank, never 0.
 */
import type { JournalEntry } from './journal'
import { NUTRIENTS } from './nutrients'
import type { MeasurementSystem } from './measurement'
import { referenceFor, populationLabel, DRI_DATASET, type ReferenceKey } from './dri/references'
import { TRACKED, entryValue, type PeriodNutrition, type TrackedKey } from './nutritionAnalysis'
import type { Profile } from './profile'
import { ACTIVITY_LABELS } from './profile'
import { countIngredient, formatSupplementAmount, NOT_COUNTED_TEXT } from './supplement'
import { upperLimitDays } from './supplementUL'

const ML_PER_FL_OZ = 29.5735295625

export const nutrientLabel = (k: TrackedKey) => (k === 'fluids' ? 'Fluids' : NUTRIENTS[k].label)

export function displayUnit(k: TrackedKey, system: MeasurementSystem): string {
  if (k === 'fluids') return system === 'us' ? 'fl oz' : 'mL'
  return NUTRIENTS[k].unit
}

/** Canonical amount → report unit (only fluids change with the measurement system). */
export function toDisplay(k: TrackedKey, amount: number, system: MeasurementSystem): number {
  return k === 'fluids' && system === 'us' ? amount / ML_PER_FL_OZ : amount
}

const num = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(Math.round(v * 100) / 100))
const pct = (a: number, b: number) => (b === 0 ? '' : `${Math.round((a / b) * 100)}%`)

export function csvCell(v: string | number): string {
  const s = String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const row = (cells: (string | number)[]) => cells.map(csvCell).join(',')

function sourceLabel(e: JournalEntry): string {
  const s = new Set<string>()
  for (const p of [...e.provenance, ...(e.reference ? [e.reference.provenance] : [])]) {
    if (p.source === 'usda-fdc') s.add('USDA FoodData Central')
    else if (p.source === 'open-food-facts') s.add('Open Food Facts')
    else if (p.method === 'label-ocr') s.add(e.kind === 'supplement' ? 'Supplement Facts (scanned, confirmed by user)' : 'Nutrition label (scanned)')
    else if (p.source === 'user' && e.kind === 'supplement') s.add('Supplement label (entered by user)')
    else if (p.source === 'user') s.add('Entered by user')
    else s.add(String(p.source))
  }
  return [...s].join('; ')
}

export interface ReportOptions {
  system: MeasurementSystem
  /** Include age, sex, height, weight and activity. Off by default. */
  includeProfile: boolean
}

export function reportCsv(period: PeriodNutrition, entries: readonly JournalEntry[], profile: Profile | null, opts: ReportOptions): string {
  const lines: string[] = []
  const totalDays = period.days.length
  lines.push(row(['Prosper nutrition report']))
  lines.push(row(['Period', period.from, period.to]))
  lines.push(row(['Days in period', totalDays]))
  lines.push(row(['Days logged', period.loggedDays]))
  if (period.todayLeftOut) lines.push(row(['Today', 'Still in progress: not in averages, lowest or highest days']))
  if (period.todayOnly) lines.push(row(['Today', 'The only logged day: figures are so far, not averages']))
  lines.push(row(['Reference population', populationLabel(profile)]))
  if (opts.includeProfile && profile) {
    lines.push(row(['Age (years)', profile.ageYears ?? '']))
    lines.push(row(['Sex for reference values', profile.sex]))
    lines.push(row(['Height (cm)', profile.heightCm ?? '']))
    lines.push(row(['Weight (kg)', profile.weightKg ?? '']))
    lines.push(row(['Activity', profile.activity ? ACTIVITY_LABELS[profile.activity] : '']))
  }
  lines.push(row(['Reference dataset', `US Dietary Reference Intakes (National Academies), Prosper dataset ${DRI_DATASET.version}`]))
  lines.push(row(['Notes', 'Recorded intake only. Blank = not known (never zero). Averages are over logged days with data; unlogged days are excluded. Reference values are population planning references, not individual requirements or a diagnosis. Supplement amounts are as printed on labels (not verified by Prosper); %DV is a labelling reference, not a personal target. Upper-limit columns count days whose recorded amount within the limit’s scope was above the UL; a day above a UL is not a medical finding.']))
  lines.push('')
  lines.push(row(['Summary']))
  lines.push(row(['Nutrient', 'Unit', period.todayOnly ? 'Today so far' : 'Average per logged day', 'Days with data', 'Days with incomplete data', 'Lowest day', 'Highest day', 'Total recorded', 'Label/product share', 'Estimated share', 'Entries with data', 'Entries without data (incl. partial)', 'Entries in another form', 'Reference type', 'Reference value', 'Upper limit (food-comparable)', 'From food and drinks (total)', 'From supplements (total)', 'Days with a supplement amount', 'Upper limit (UL)', 'UL applies to', 'Days compared with UL', 'Days above UL']))
  const own = entries.filter((e) => e.localDate >= period.from && e.localDate <= period.to).sort((a, b) => a.consumedAt.localeCompare(b.consumedAt))
  for (const k of TRACKED) {
    const s = period.stats[k]
    const ulDays = k === 'fluids' ? null : upperLimitDays(k as ReferenceKey, own, profile)
    const r = referenceFor(k as ReferenceKey, profile)
    const ref = r.status === 'available' ? r.reference : null
    const conv = (v: number | null) => (v === null ? null : toDisplay(k, v, opts.system))
    const known = s.reported + s.estimated
    lines.push(
      row([
        nutrientLabel(k),
        displayUnit(k, opts.system),
        num(conv(s.average)),
        s.daysWithData,
        s.partialDays,
        num(conv(s.min)),
        num(conv(s.max)),
        num(conv(s.total)),
        pct(s.reported, known),
        pct(s.estimated, known),
        s.withData,
        s.missing,
        s.otherForm,
        ref ? ref.type : r.status === 'suppressed' ? 'Not shown (profile incomplete)' : 'None',
        ref ? num(toDisplay(k, ref.value, opts.system)) : '',
        ref?.ul?.comparable ? num(toDisplay(k, ref.ul.value, opts.system)) : '',
        s.total === null ? '' : num(s.food),
        s.total === null ? '' : num(s.supplement),
        s.supplementDays,
        ulDays ? num(ulDays.ul.value) : '',
        ulDays ? (ulDays.scope === 'total' ? 'total intake' : `supplements (${ulDays.ul.appliesTo})`) : '',
        ulDays ? ulDays.compared : '',
        ulDays ? ulDays.above : '',
      ]),
    )
  }
  lines.push('')
  lines.push(row(['Daily totals (recorded)']))
  lines.push(row(['Date', 'Entries', ...TRACKED.map((k) => `${nutrientLabel(k)} (${displayUnit(k, opts.system)})`), 'Nutrients with incomplete data']))
  for (const d of period.days) {
    if (d.entryCount === 0) {
      lines.push(row([d.date, 0, ...TRACKED.map(() => ''), 'not logged']))
      continue
    }
    const partial = TRACKED.filter((k) => d.tallies[k].amount !== null && d.tallies[k].withData < d.tallies[k].relevant).map(nutrientLabel)
    lines.push(row([d.date, d.entryCount, ...TRACKED.map((k) => num(d.tallies[k].amount === null ? null : toDisplay(k, d.tallies[k].amount!, opts.system))), partial.join('; ')]))
  }
  lines.push('')
  lines.push(row(['Food, beverage and supplement entries']))
  lines.push(row(['Date', 'Time', 'Food or drink', 'Kind', 'Serving', 'Source', 'Values', ...TRACKED.map((k) => `${nutrientLabel(k)} (${displayUnit(k, opts.system)})`)]))
  for (const e of own) {
    const t = new Date(e.consumedAt)
    const time = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
    const certs = new Set<string>()
    const vals = TRACKED.map((k) => {
      const v = entryValue(e, k)
      if (v.status !== 'known') return ''
      certs.add(v.certainty === 'reported' ? 'label/product (as reported)' : e.kind === 'supplement' ? 'converted (FDA factor)' : 'estimated')
      if (v.incomplete) certs.add(`partial: part of the label isn’t counted for ${nutrientLabel(k)} (minimum)`)
      return num(toDisplay(k, v.amount, opts.system))
    })
    lines.push(row([e.localDate, time, e.food.name, e.kind, e.serving.description ?? `${e.serving.quantity} ${e.serving.unit}`, sourceLabel(e), [...certs].join(' + '), ...vals]))
  }
  const supps = own.filter((e) => e.kind === 'supplement' && e.supplement)
  if (supps.length) {
    lines.push('')
    lines.push(row(['Supplement labels (as printed, per label serving)']))
    lines.push(row(['Date', 'Time', 'Supplement', 'Brand', 'Amount taken', 'Label serving', 'Ingredient', 'Amount', 'Unit', 'Printed as', 'Form', 'Folic acid (mcg)', '%DV (as printed)', 'Added to totals']))
    for (const e of supps) {
      const f = e.supplement!.facts
      const t = new Date(e.consumedAt)
      const time = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
      const unit = f.servingSize.unit
      for (const i of f.ingredients) {
        const c = countIngredient(i)
        lines.push(
          row([
            e.localDate, time, e.food.name, e.food.brand ?? '', formatSupplementAmount(e.serving.quantity, unit), formatSupplementAmount(f.servingSize.amount, unit),
            i.name, num(i.amount), i.unit ?? '', i.qualifier === 'less-than' ? 'less than (upper bound)' : i.amount === undefined ? 'no amount' : 'amount', i.form ?? '', num(i.folicAcidMcg), num(i.dailyValuePercent),
            c.counted ? (c.method === 'converted' ? `yes (converted: ${c.conversion?.text ?? "FDA factor"})` : 'yes (as printed)') : `no — ${NOT_COUNTED_TEXT[c.reason]}`,
          ]),
        )
      }
    }
  }
  return lines.join('\r\n') + '\r\n'
}
