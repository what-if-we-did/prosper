import { Link } from 'react-router'
import { CATEGORIES, REGISTRY_VERSION, SOURCE_STATUS_LABELS, sourcesIn } from '../../domain/sources/registry'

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
        <details className="note">
          <summary>How verification works</summary>
          Source verification (1F.1) compares Prosper's values with the published source itself; its status is shown on each source. This is separate from software testing, which only checks that
          Prosper applies its values consistently, and from professional review by a qualified nutrition professional, which has not taken place. Reference values whose verification is pending are not shown in the app.
        </details>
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
                          {s.status && <span className={`vtag vtag--${s.status}`}>{SOURCE_STATUS_LABELS[s.status]}</span>}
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
                          {s.status && (
                            <>
                              <dt>Verification status</dt>
                              <dd>
                                {SOURCE_STATUS_LABELS[s.status]}
                                {s.verifiedOn ? ` (inspected ${s.verifiedOn})` : ' (not yet inspected)'}
                              </dd>
                            </>
                          )}
                          {s.section && (
                            <>
                              <dt>Table or section</dt>
                              <dd>{s.section}</dd>
                            </>
                          )}
                          <dt>Verification record</dt>
                          <dd>{s.verified}</dd>
                          {s.supports && s.supports.length > 0 && (
                            <>
                              <dt>Supports</dt>
                              <dd>{s.supports.join('; ')}</dd>
                            </>
                          )}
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
      <p className="note">Source registry {REGISTRY_VERSION}. Methods, results and remaining gaps are in the project's NUTRITION_SCIENCE and SCIENTIFIC_VALIDATION documents.</p>
    </div>
  )
}
