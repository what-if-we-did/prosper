import { normalise } from './search'

/** Containers and sizes say nothing about which food it was. */
const FILLER = new Set(['bowl', 'cup', 'plate', 'glass', 'mug', 'small', 'medium', 'large', 'homemade', 'with', 'and'])

/**
 * When nothing matches everything typed ("oat milk latte"), the foods that
 * match the most of its words, then the best match for each word in turn,
 * starting with the last, since the food itself usually comes last.
 */
export async function closestFoods<T>(query: string, search: (word: string) => Promise<T[]>, id: (r: T) => string, limit = 4): Promise<T[]> {
  const words = [...new Set(normalise(query).filter((w) => w.length >= 3))]
  if (words.length < 2) return []
  const telling = words.filter((w) => !FILLER.has(w))
  const found = new Map<string, { item: T; hits: number; rank: number; word: number }>()
  const perWord = await Promise.all(telling.map(search))
  perWord.forEach((results, i) => {
    results.forEach((item, rank) => {
      const f = found.get(id(item)) ?? { item, hits: 0, rank, word: i }
      f.hits += 1
      f.rank = Math.min(f.rank, rank)
      f.word = Math.max(f.word, i)
      found.set(id(item), f)
    })
  })
  return [...found.values()]
    .sort((a, b) => b.hits - a.hits || a.rank - b.rank || b.word - a.word)
    .slice(0, limit)
    .map((f) => f.item)
}
