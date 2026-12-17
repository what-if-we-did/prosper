import { Link } from 'react-router'
import { CATEGORIES, REGISTRY_VERSION, sourcesIn } from '../../domain/sources/registry'

/** Settings → Science & Data Sources: every source Prosper uses, from the central registry. */
export function SourcesPage() {
  return (
    <div className="page">
      <header>
        <p className="note">
          <Link to="/settings">‹ Settings</Link>
        </p>
        <h1 className="page__title">Science &amp; Data Sources</h1>
        <p className="page__subtitle">Where Prosper's reference values, food data and recognition come from.</p>
      </header>
      <section className="card">
        <p className="note">
          Reference values (how much of a nutrient is recommended for a population) come only from published Dietary Reference Intakes. Food values are measurements or estimates for foods, and food recognition is an AI-assisted
          suggestion that never supplies nutrition. Prosper is not clinically validated, medically approved or professionally reviewed.
        </p>
      </section>
      {CATEGORIES.map((c) => {
        const list = sourcesIn(c.id)
        return (
          <section key={c.id} className="card" aria-labelledby={`cat-${c.id}`}>
            <h2 className="card__title" id={`cat-${c.id}`}>
              {c.title}
            </h2>
            {list.length === 0 ? (
              <p className="note">{c.empty}</p>
            ) : (
              <ul className="nlist">
                {list.map((s) => (
                  <li key={s.id} className="nrow">
                    <details>
                      <summary>
                        <span className="nrow__name">{s.title}</span>
                        <span className="nrow__ref">
                          {s.organization} · {s.kind}
                        </span>
                      </summary>
                      <div className="nrow__detail">
                        <p className="note">{s.role}</p>
                        <dl className="facts">
                          {s.url && (
                            <>
                              <dt>Link</dt>
                              <dd>
                                <a href={s.url} target="_blank" rel="noreferrer noopener">
                                  {s.url.replace(/^https:\/\//, '')}
                                </a>
                              </dd>
                            </>
                          )}
                          <dt>Version</dt>
                          <dd>{s.version}</dd>
                          <dt>Last verified</dt>
                          <dd>{s.verified}</dd>
                          {s.limitations.length > 0 && (
                            <>
                              <dt>Limitations</dt>
                              <dd>{s.limitations.join(' ')}</dd>
                            </>
                          )}
                        </dl>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
      <p className="note">Source registry {REGISTRY_VERSION}. Details of methods and validation are in the project's NUTRITION_SCIENCE document.</p>
    </div>
  )
}
