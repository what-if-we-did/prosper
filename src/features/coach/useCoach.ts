import { sourceKey } from '../../domain/sources'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useEffect, useMemo, useState } from 'react'
import { listLinks, listOverrides, listPlanned, listPlans } from '../../data/athleticRepository'
import { listFavorites, listTemplates } from '../../data/savedRepository'
import { getDatabase, isFoodProduct } from '../../data/db'
import { useSettings } from '../../data/useSettings'
import { addDays, expandOccurrences, type Occurrence } from '../../domain/athletic/schedule'
import { associationMap, type Association, type PlannedItem } from '../../domain/athletic/timeline'
import { buildCoaching, type CoachResult } from '../../domain/coach/coach'
import {
  candidateFromEntry,
  candidateFromFavorite,
  candidateFromGeneric,
  candidateFromProduct,
  candidateFromTemplate,
  eligibleGeneric,
  familiarity,
  type FoodCandidate,
  type GenericFoodData,
} from '../../domain/coach/foods'
import { DEFAULT_COACH_PREFS, EMPTY_HISTORY, parseCoachHistory, parseCoachPrefs } from '../../domain/coach/preferences'
import type { JournalEntry } from '../../domain/journal'
import { recentDistinct } from '../../domain/recent'
import { foodKey, type Favorite, type MealTemplate } from '../../domain/saved'
import { toLocalDate } from '../../lib/dates'
import { loadGenericFoods } from '../../services/nutrition/localNutritionDb'
import { useNow } from '../fueling/useFueling'
import { useRecent } from '../today/recentEntries'

type GenericMap = Record<string, GenericFoodData>

/** The bundled catalogue, loaded once and only when guidance is on. */
let genericCandidates: { foods: GenericMap; candidates: FoodCandidate[] } | null = null
function useGeneric(enabled: boolean) {
  const [state, setState] = useState(genericCandidates)
  useEffect(() => {
    if (!enabled || state) return
    let live = true
    void loadGenericFoods().then((file) => {
      const foods = file.foods as unknown as GenericMap
      genericCandidates ??= {
        foods,
        candidates: Object.entries(foods)
          .filter(([, g]) => eligibleGeneric(g))
          .map(([id, g]) => candidateFromGeneric(id, g))
          .filter((c): c is FoodCandidate => c !== null),
      }
      if (live) setState(genericCandidates)
    })
    return () => {
      live = false
    }
  }, [enabled, state])
  return state
}

export interface CoachData {
  result: CoachResult
  entries: JournalEntry[]
  /** Generic catalogue is still loading (food ideas from it will follow). */
  loadingCatalogue: boolean
  today: string
  now: number
  /** Inputs the Insights tabs reuse (read-only). */
  candidates: FoodCandidate[]
  categoryOf: (e: JournalEntry) => string | undefined
  occurrences: Occurrence[]
  associations: Map<string, Association[]>
  planned: PlannedItem[]
  favorites: Favorite[]
  templates: MealTemplate[]
}

/** Everything the coach needs, read locally; nothing leaves the device. */
export function useCoach(): CoachData | undefined {
  const settings = useSettings()
  const now = useNow()
  const today = toLocalDate(new Date(now))
  const prefs = parseCoachPrefs(settings.coach) ?? DEFAULT_COACH_PREFS
  const history = settings.coachHistory ? parseCoachHistory(settings.coachHistory) : EMPTY_HISTORY
  const generic = useGeneric(prefs.enabled)
  const recentEntries = useRecent(today)
  const stored = useLiveQuery(async () => {
    const [favorites, templates, products, plans, overrides, links, planned] = await Promise.all([
      listFavorites(),
      listTemplates(),
      getDatabase().products.toArray().then((all) => all.filter(isFoodProduct)),
      listPlans(),
      listOverrides(),
      listLinks(),
      listPlanned(),
    ])
    const occurrences = expandOccurrences(plans, overrides, addDays(today, -14), addDays(today, 1))
    return { favorites, templates, products, occurrences, planned, links }
  }, [today])
  const data = useMemo(
    () => stored && recentEntries && { ...stored, entries: recentEntries, associations: associationMap(recentEntries, stored.occurrences, stored.links) },
    [stored, recentEntries],
  )

  return useMemo(() => {
    if (!data) return undefined
    const fam = familiarity(data.entries)
    const ingredients = new Map(data.products.map((p) => [p.gtin, p.ingredients]))
    const favKeys = new Set(data.favorites.map((f) => f.key))
    const recent = recentDistinct([...data.entries].sort((a, b) => b.consumedAt.localeCompare(a.consumedAt)), 40).filter((e) => !favKeys.has(foodKey(e)))
    const candidates = ([
      ...data.favorites.map((f) => candidateFromFavorite(f, fam)),
      ...data.templates.map(candidateFromTemplate),
      ...recent.map((e) => candidateFromEntry(e, fam, e.food.gtin ? ingredients.get(e.food.gtin) : undefined)),
      ...data.products.map((p) => candidateFromProduct(p, fam)).filter((c): c is FoodCandidate => c !== null),
      ...(generic?.candidates ?? []),
    ] as FoodCandidate[]).filter((c) => !settings.notForMe.includes(sourceKey(c.name)))
    const categoryOf = (e: JournalEntry) => (e.reference?.source === 'usda-fdc' ? generic?.foods[e.reference.id]?.category : undefined) ?? e.food.category
    const result = buildCoaching({
      now,
      today,
      profile: settings.profile,
      prefs,
      history,
      entries: data.entries,
      occurrences: data.occurrences,
      associations: data.associations,
      planned: data.planned,
      favorites: data.favorites,
      templates: data.templates,
      candidates,
      categoryOf,
    })
    return {
      result,
      entries: data.entries,
      loadingCatalogue: prefs.enabled && !generic,
      today,
      now,
      candidates,
      categoryOf,
      occurrences: data.occurrences,
      associations: data.associations,
      planned: data.planned,
      favorites: data.favorites,
      templates: data.templates,
    }
    // prefs/history are derived from settings on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, generic, now, today, settings.profile, settings.coach, settings.coachHistory, settings.notForMe])
}
