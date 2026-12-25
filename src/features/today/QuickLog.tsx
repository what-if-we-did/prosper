import { useLiveQuery } from '../../data/useLiveQuery'
import { useConfirm } from '../../ui/useConfirm'
import { useEffect, useState } from 'react'
import { listEntriesBetween } from '../../data/journalRepository'
import { deleteTemplate, listFavorites, listTemplates, removeFavorite } from '../../data/savedRepository'
import type { JournalEntry } from '../../domain/journal'
import { recentDistinct } from '../../domain/recent'
import { entryFromItem, mealFromItems, type MealTemplate } from '../../domain/saved'
import { newId } from '../../lib/id'
import { shiftLocalDate, toLocalDate } from '../../lib/dates'
import { RelogMeal, TemplateEditor } from '../journal/RelogMeal'

type Tab = 'favorites' | 'meals' | 'recent'
const TAB_LABEL: Record<Tab, string> = { favorites: 'Favorites', meals: 'Saved meals', recent: 'Recent' }

/**
 * Today's shortcuts in one compact card: favorites, saved meals and recently
 * logged foods. Every pick opens the entry form or a meal review — nothing is
 * logged without confirmation.
 */
export function QuickLog({
  onPick,
  sections = false,
  consumedAt,
  onMealOpen,
}: {
  onPick: (e: JournalEntry) => void
  /** Journal → Saved: every list as its own section instead of tabs. */
  sections?: boolean
  /** Logging for a past day: a saved meal gets that time, not now. */
  consumedAt?: string
  /** A saved meal is being reviewed or edited here. */
  onMealOpen?: (open: boolean) => void
}) {
  const today = toLocalDate()
  const [confirmUi, confirm] = useConfirm()
  const favorites = useLiveQuery(listFavorites, [])
  const templates = useLiveQuery(listTemplates, [])
  const recent = useLiveQuery(async () => recentDistinct(await listEntriesBetween(shiftLocalDate(today, -30), today)), [today])
  const [chosen, setChosen] = useState<Tab | null>(null)
  const [logging, setLogging] = useState<MealTemplate | null>(null)
  const [editing, setEditing] = useState<MealTemplate | null>(null)

  const mealOpen = Boolean(logging || editing)
  useEffect(() => onMealOpen?.(mealOpen), [mealOpen, onMealOpen])

  if (!favorites || !templates || !recent) return null
  const has: Record<Tab, boolean> = { favorites: favorites.length > 0, meals: templates.length > 0, recent: recent.length > 0 }
  const tabs = (Object.keys(has) as Tab[]).filter((t) => has[t])
  if (!tabs.length) return null
  const tab = chosen && has[chosen] ? chosen : tabs[0]

  const panel = (t: Tab) =>
    t === 'favorites' ? (
        <ul className="quick__list">
          {favorites.map((f) => (
            <li key={f.id} className="quick__row">
              <button type="button" className="quick__pick" onClick={() => onPick(entryFromItem(f.item))}>
                {f.item.food.name}
              </button>
              <button type="button" className="btn btn--ghost" aria-label={`Remove ${f.item.food.name} from favorites`} onClick={() => void removeFavorite(f.id)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
    ) : t === 'meals' ? (
        (logging ? (
          <RelogMeal
            key={logging.id}
            initial={mealFromItems(logging.items, { meal: newId(), item: newId }, { occasion: logging.occasion, consumedAt })}
            onDone={() => setLogging(null)}
          />
        ) : editing ? (
          <TemplateEditor key={editing.id} template={editing} onDone={() => setEditing(null)} />
        ) : (
          <ul className="quick__list">
            {templates.map((t) => (
              <li key={t.id} className="quick__row">
                <button type="button" className="quick__pick" onClick={() => setLogging(t)}>
                  {t.name}
                  <span className="entry__meta"> · {t.items.length} {t.items.length === 1 ? 'item' : 'items'}</span>
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => setEditing(t)}>
                  Edit
                </button>
                <button type="button" className="btn btn--ghost" aria-label={`Delete saved meal ${t.name}`}
                  onClick={async () => {
                    if (await confirm({ title: `Delete “${t.name}”?`, body: <p>The saved meal is removed. Meals already logged stay in your journal.</p>, action: 'Delete saved meal', danger: true })) await deleteTemplate(t.id)
                  }}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        ))
    ) : (
        <div className="chips" role="group" aria-label="Log again">
          {recent.map((e) => (
            <button key={e.id} type="button" className="chip" onClick={() => onPick(e)}>
              {e.food.name}
            </button>
          ))}
        </div>
    )

  if (sections)
    return (
      <>
        {tabs.map((t) => (
          <section key={t} className="card quick saved__section" aria-label={TAB_LABEL[t]}>
            <h2 className="card__title" style={{ margin: 0 }}>{TAB_LABEL[t]}</h2>
            {panel(t)}
          </section>
        ))}
      </>
    )

  return (
    <section className="card quick" aria-label="Quick log">
      {tabs.length > 1 && (
        <div className="chips" role="tablist" aria-label="Quick log">
          {tabs.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'chip chip--on' : 'chip'} onClick={() => setChosen(t)}>
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>
      )}
      {tabs.length === 1 && <h2 className="card__title" style={{ margin: 0 }}>{TAB_LABEL[tab]}</h2>}

      {panel(tab)}
      {confirmUi}
    </section>
  )
}
