/**
 * Combining the two recognition heads into one ranked list over the shared
 * vocabulary (src/services/recognition/vocabulary.json).
 *
 * - Dishes head (Food-101 classifier): a probability for each of 101 dishes,
 *   mapped onto their vocabulary ids.
 * - Everyday head (SigLIP 2 zero-shot): cosine similarity between the image
 *   embedding and each label embedding, softmax over the vocabulary. Non-food
 *   probe labels take part, so a scene that looks like a person or a room
 *   pulls probability away from every food.
 *
 * With both, the result is an equal-weight mixture of the two distributions.
 * A linear mixture is deliberately simple and conservative: a dish both heads
 * agree on stays confident, an everyday food the dishes head has never seen
 * keeps at most half its zero-shot probability, and nothing is sharpened
 * beyond what either head said. Weights are untuned (no evaluation set);
 * revisit after owner testing.
 *
 * The approach follows NutriLens packages/food-recognition (MIT, © 2026
 * Thejus Dutt), which uses a log-linear fusion with fitted parameters.
 */
import { softmax } from './preprocess'

export interface VocabEntry {
  id: string
  name: string
  f101?: string
  food?: string
  nonFood?: boolean
}

export interface FusedLabel {
  /** Vocabulary id. */
  id: string
  prob: number
}

export interface FusedResult {
  /** Food labels only, best first. */
  top: FusedLabel[]
  /** Probability mass on non-food probes (everyday head only; 0 without it). */
  nonFood: number
}

export const MIX_DISHES = 0.5

/** Softmax of SigLIP similarities over the vocabulary. */
export function zeroShotProbs(imageEmbedding: ArrayLike<number>, labelEmbeddings: Float32Array, dim: number, logitScale: number, temperature = 1): Float32Array {
  const n = labelEmbeddings.length / dim
  let norm = 0
  for (let c = 0; c < dim; c++) norm += imageEmbedding[c] * imageEmbedding[c]
  norm = Math.sqrt(norm) || 1
  const logits = new Float32Array(n)
  for (let r = 0; r < n; r++) {
    let dot = 0
    const off = r * dim
    for (let c = 0; c < dim; c++) dot += imageEmbedding[c] * labelEmbeddings[off + c]
    logits[r] = (dot / norm) * logitScale
  }
  return softmax(logits, temperature)
}

/**
 * Fuse head outputs into one ranking over vocabulary ids.
 * @param dishes  Food-101 probabilities with their labels (as in the model's manifest), or null
 * @param everyday zero-shot probabilities, index-aligned with `everydayLabels`, or null
 */
export function fuse(
  vocab: VocabEntry[],
  dishes: { labels: string[]; probs: ArrayLike<number> } | null,
  everyday: { labels: string[]; probs: ArrayLike<number> } | null,
  limit = 5,
): FusedResult {
  const byF101 = new Map(vocab.filter((v) => v.f101).map((v) => [v.f101!, v.id]))
  const nonFoodIds = new Set(vocab.filter((v) => v.nonFood).map((v) => v.id))
  const score = new Map<string, number>()
  const add = (id: string, p: number) => score.set(id, (score.get(id) ?? 0) + p)

  const wDishes = dishes && everyday ? MIX_DISHES : dishes ? 1 : 0
  const wEveryday = 1 - wDishes
  let nonFood = 0
  if (dishes) {
    dishes.labels.forEach((label, i) => {
      const id = byF101.get(label)
      if (id) add(id, wDishes * dishes.probs[i])
    })
  }
  if (everyday) {
    everyday.labels.forEach((id, i) => {
      const p = everyday.probs[i]
      if (nonFoodIds.has(id)) nonFood += p
      else add(id, wEveryday * p)
    })
  }
  const top = [...score.entries()]
    .map(([id, prob]) => ({ id, prob }))
    .sort((a, b) => b.prob - a.prob)
    .slice(0, limit)
  return { top, nonFood }
}

/**
 * Whether the dishes model is worth running on a frame: the zero-shot answer
 * is food and one of its top labels is a Food-101 dish. For plain foods,
 * drinks and non-food scenes the dishes model (which only knows 101 dishes)
 * would add nothing but noise, so it is skipped and the frame costs one
 * inference instead of two.
 */
export function seesDish(vocab: VocabEntry[], everyday: { labels: string[]; probs: ArrayLike<number> }, topN = 5): boolean {
  const dishIds = new Set(vocab.filter((v) => v.f101).map((v) => v.id))
  const { top, nonFood } = fuse(vocab, null, everyday, topN)
  return nonFood < 0.5 && top.some((t) => dishIds.has(t.id))
}
