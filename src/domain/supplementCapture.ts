/**
 * Supplement Facts captures (reliability follow-up to Assignment 11B).
 *
 * - Rows read from OCR lines the engine was unsure of are flagged for the
 *   person to check against the label; nothing is corrected or guessed.
 * - Several photos of one panel (a label that wraps around a bottle) merge
 *   into one set of rows: a row read again with the same amount is not added
 *   twice; a row read with a different amount keeps the first reading and is
 *   flagged with both, for the person to decide.
 * Amounts, units, forms and qualifiers stay exactly as read.
 */
import type { SupplementFacts, SupplementIngredient } from './supplement'
import type { ParsedSupplementFacts } from './supplementFactsParser'

/** Lines below this engine confidence (0–100) are flagged. A starting value: to be tuned on real labels. */
export const LOW_LINE_CONFIDENCE = 70

export interface LabelRead {
  facts: SupplementFacts
  /** False when no serving size was read, or photos disagreed (then it must be entered). */
  servingRead: boolean
  /** Photos read different serving sizes. */
  servingConflict: boolean
  titled: boolean
  /** Per ingredient: why it should be checked against the label (undefined = read cleanly). */
  checks: (string | undefined)[]
  captures: number
}

export const LOW_CONFIDENCE_CHECK = 'Read with low confidence'

export function labelRead(parsed: ParsedSupplementFacts, lines?: Array<{ confidence: number }>): LabelRead {
  return {
    facts: parsed.facts,
    servingRead: parsed.servingRead,
    servingConflict: false,
    titled: parsed.titled,
    checks: parsed.rowLines.map((at) => {
      const c = lines?.[at]?.confidence
      return c !== undefined && c < LOW_LINE_CONFIDENCE ? LOW_CONFIDENCE_CHECK : undefined
    }),
    captures: 1,
  }
}

const key = (s: string | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
const sameValue = (a: SupplementIngredient, b: SupplementIngredient) => a.amount === b.amount && a.unit === b.unit && (a.qualifier ?? '') === (b.qualifier ?? '')
const show = (i: SupplementIngredient) => (i.amount === undefined ? 'no amount' : `${i.qualifier === 'less-than' ? '< ' : ''}${i.amount} ${i.unit ?? ''}`.trim())

/** Merge a further capture into the rows read so far. */
export function mergeReads(a: LabelRead, b: LabelRead): LabelRead {
  const rows = [...a.facts.ingredients]
  const checks = [...a.checks]
  b.facts.ingredients.forEach((ing, n) => {
    const at = rows.findIndex((r) => key(r.name) === key(ing.name) && (key(r.form) === key(ing.form) || !r.form || !ing.form))
    if (at < 0) {
      rows.push(ing)
      checks.push(b.checks[n])
      return
    }
    const prev = rows[at]
    if (sameValue(prev, ing)) {
      // Read the same twice: keep one row, adding what only the second reading caught.
      rows[at] = { ...ing, ...prev, ...(prev.form || !ing.form ? {} : { form: ing.form }) }
      checks[at] = checks[at] && b.checks[n] ? checks[at] : undefined
    } else {
      checks[at] = `Read as ${show(prev)} in one photo and ${show(ing)} in another`
    }
  })
  const sa = a.facts.servingSize
  const sb = b.facts.servingSize
  const conflict = a.servingConflict || b.servingConflict || (a.servingRead && b.servingRead && (sa.amount !== sb.amount || sa.unit !== sb.unit))
  const servingSize = a.servingRead ? sa : sb
  const other = [a.facts.otherIngredients, b.facts.otherIngredients].filter(Boolean).sort((x, y) => y!.length - x!.length)[0]
  const per = a.facts.servingsPerContainer ?? b.facts.servingsPerContainer
  return {
    facts: {
      servingSize,
      ...(per !== undefined ? { servingsPerContainer: per } : {}),
      ingredients: rows,
      ...(other ? { otherIngredients: other } : {}),
    },
    servingRead: !conflict && (a.servingRead || b.servingRead),
    servingConflict: conflict,
    titled: a.titled || b.titled,
    checks,
    captures: a.captures + b.captures,
  }
}
