import { SettingsSubpage } from './SettingsPage'
import { CATEGORIES, REGISTRY_VERSION, SOURCE_STATUS_LABELS, sourcesIn } from '../../domain/sources/registry'

/** Settings → Science & Data Sources: every source Prosper uses, from the central registry. */
export function SourcesPage() {
  return (
    <SettingsSubpage title="Science & Data Sources" subtitle="Where Prosper's reference values, food data and recognition come from.">
      <section className="card">
        <p className="note">
          Reference values (how much of a nutrient is recommended for a population) come only from published Dietary Reference Intakes. Food values are measurements or estimates for foods, and food recognition is an AI-assisted
          suggestion that never supplies nutrition. Prosper is not clinically validated, medically approved or professionally reviewed.
        </p>
        <ul className="note sources__kinds">
          <li>
            <strong>Source verification</strong> compares Prosper’s values with the published source itself; its status is shown on each source. Reference values still pending verification are not shown in the app.
          </li>
          <li>
            <strong>Software testing</strong> only checks that Prosper applies its values consistently. It says nothing about whether a source is right for you.
          </li>
          <li>
            <strong>Professional review</strong> by a qualified nutrition professional has not taken place.
          </li>
        </ul>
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
    </SettingsSubpage>
  )
}
