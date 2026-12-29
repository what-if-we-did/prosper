/**
 * Which portion to start on. USDA's first measure is usually right ("1 nugget",
 * "1 slice"), so it is kept except where it plainly isn't what someone means:
 * a fluid ounce of coffee, or "1 cup, mashed" for a food that comes whole.
 * Only the preselection changes. A label's own serving is always kept.
 */
import type { PortionOption } from './foodReference'

const MEDIUM = /^1 medium\b/i
const FULL_CUP = /^1 cup( \(8 fl oz\))?$/i
/** A single fluid ounce, however USDA qualifies it ("(no ice)", "(NFS)"). */
const ONE_FL_OZ = /^1 fl oz\b/i
/** A cup of drink under its other names. */
const EIGHT_FL_OZ = /^1 (serving|cup) 8 fl oz$/i
/** A drink's own natural measure. */
const DRINK_UNIT = /^1 (can|bottle|milkshake|glass|drink|shot|jigger|espresso cup)\b/i
/** One whole item. */
const WHOLE = /^1 (large$|fruit|slice|bagel|egg)\b/i

export function defaultPortionIndex(servings: readonly Pick<PortionOption, 'label' | 'grams' | 'kind'>[]): number {
  if (!servings.length || servings[0].kind === 'label') return 0
  const find = (re: RegExp) => servings.findIndex((p) => re.test(p.label))
  const first = servings[0].label
  // Eggs: the plain "1 large" is the usual one.
  let i = find(/^1 large$/i)
  if (i < 0) i = find(MEDIUM)
  // Nobody logs a single fry.
  if (i < 0 && /^1 fry\b/i.test(first)) i = find(FULL_CUP)
  if (i < 0 && ONE_FL_OZ.test(first)) for (const re of [FULL_CUP, EIGHT_FL_OZ, DRINK_UNIT]) if (i < 0) i = find(re)
  if (i < 0 && /^1 cup\b/i.test(first)) i = find(WHOLE)
  return Math.max(0, i)
}

/** How many of the starting portion: a drink measured only by the fluid ounce starts at a cup's worth. */
export const defaultPortionQuantity = (label: string): number => (ONE_FL_OZ.test(label) ? 8 : 1)
