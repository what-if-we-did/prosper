# Coaching science — Assignment 1H (Silent Nutrition Coach)

> **Gate status: satisfied for every suggestion that ships, by reuse.** 1H adds **no new nutritional values, thresholds or publications**. Every scientific statement comes from the verified 1F.1 DRI engine or the 28 verified 1G guidance rules; everything else is a documented **product heuristic** (below), labelled as such in the app. Guidance that would have needed new sources is **suppressed** and listed. Professional review (RD/CSSD) has **not** happened, and Prosper must not be described as clinically validated.

## What the coach is

A deterministic, rule-based layer (`src/domain/coach/`) that reads the profile, journal, schedule, favorites, saved meals, saved products and the bundled USDA catalogue, and produces a few optional suggestions. No runtime AI, no chat, no network, no telemetry. The same inputs and clock give the same suggestions and ids.

Each suggestion carries: an observation, why it is relevant now, an optional action, optional food ideas, the 1G guidance items that apply, its calculation, its evidence (with source status), the population it was built for, limitations, and the professional-review disclosure.

## Categories and priority

Priority is a **product heuristic, not a medical risk ranking**:

| Tier | Kind | Rules | Where |
|---|---|---|---|
| 1 | Activity | `activity-before` (next session within 4 h), `activity-after` (ended within 2 h), `competition-day` | Today + Insights |
| 2 | Current meal | `meal-ideas` (familiar foods for this meal, only when nothing is recorded for it yet) | Today + Insights |
| 3 | Nutrients of interest | `nutrient-pattern` (adults 19+ only), `nutrient-foods`, `teen-nutrient-context` | Today + Insights |
| 4 | Longer-term | `hydration-recording`, `variety`; Insights-only: `pattern-frequent`, `pattern-recording`, `pattern-timing`, `pattern-training` | Mostly Insights |
| 5 | Education | `education-age`, `education-unsupported` | Today + Insights |

Conflicts: competition mode covers its own events' before/after cards; an activity suggestion covers the current-meal suggestion. The same food is not offered twice. Suggestions shown on Today in the last 3 days move behind unseen ones of the same tier (rotation; shown today keeps its place). No urgency language, no counts, no badges.

## Reused evidence (no new science)

| Need | Reused from | Status |
|---|---|---|
| Nutrient reference values (RDA/AI), age/sex bands, applicability | 1F.1 `referenceFor` (NASEM DRI Summary Tables; 567 values verified) | Verified; approximate or pending references are never used for observations |
| Before/after/competition guidance, adult ranges, adolescent food-based rules, refuel window (2 h), pre window (4 h) | 1G `evaluateGuidance`, `dailyGuidance`, `WINDOWS` (ACSM/AND/DC 2016, NATA 2017, Desbrow 2021, SDA 2014 abstract) | As in 1G: each item shows its own source status |
| Recorded intake around sessions | 1G `windowIntake`, `associationMap` | Software only (1F aggregation semantics) |
| Food composition | USDA FoodData Central (FNDDS / SR Legacy) via the bundled catalogue; label and user values from the journal | Composition data; basis shown on every idea |

The REDs/low-energy-availability education item (`all-energy-availability`) stays in Fueling and is never repeated by the coach.

## Publications inspected in 1H

None newly relied on. Attempts made on 2026-12-17, none circumvented:

- **NIH Office of Dietary Supplements fact sheets** (food-source tables): HTTP 403 to automated access. Not inspected → food-source lists suppressed; food ideas use USDA composition only.
- **NCBI Bookshelf** (NASEM DRI chapters, e.g. NBK545442): reCAPTCHA. Not inspected → no new DRI interpretation.
- **nationalacademies.org / nap.nationalacademies.org**: Akamai bot check. Not inspected (already noted in 1F.1).
- **Dietary Guidelines for Americans**: host not reachable from the build environment → food-group amounts and variety recommendations suppressed; variety observations are descriptive only.
- **21 CFR 101.54** (FDA nutrient content claims) — reachable; used only to decide **not** to imply "good source"/"high in" claims, because those rest on Daily Values and regulated reference amounts, not personal references.

## Methodology

### Applicability (`applicability.ts`)
- Population from 1G `athleticPopulation`: adult 19+, adolescent 13–18, child under 13, unknown (never treated as adult).
- `numeric` (comparisons with reference values) only for adults with no unsupported condition.
- Unsupported (no numeric comparisons; an education card recommends a doctor or registered dietitian): pregnancy, breastfeeding, diabetes, kidney disease, PKU, eating disorder, heart disease/blood pressure, cancer, digestive disease, "medical diet" — matched from the profile's restriction text — and ages under 9.
- `minor`: age missing or under 18. Permanent safety rules apply to everyone anyway: no weight loss, restriction, deficits, compensatory exercise, dehydration strategies, supplement dosing, body-composition targets, diagnoses or risk scores.

### Nutrient observations (`observations.ts`)
- Adults only, verified non-approximate reference, nutrients in `SUGGESTIBLE` (never sodium or total sugars — Prosper gives no "eat more" ideas for nutrients with a limit-type reference).
- 7 days ending yesterday; a day counts only if food was logged in at least 2 different meals and **every** entry on it has a value (missing is never low); ≥ 3 such days with 2+ meals and ≥ 3 complete ones; described only if recorded intake was below the reference on ≥ 67 % of complete days.
- Copy: "On X of Y days with complete … data, recorded … was below the RDA/AI of …. This describes your records, not a deficiency."
- Adolescents, children, unknown age and unsupported profiles get food ideas instead (`nutrient-foods`); teen athletes also see the verified 1G `teen-day-nutrients` and `young-supplements` items for calcium, iron and vitamin D.

### Other observations
- **Drinks** (`hydration-recording`): about *recording* only, on ≥ 4 recorded days of 7, shown only when drinks were recorded on fewer than half. No targets, no dehydration inference, weekly id so it can't repeat daily.
- **Variety**: distinct foods and USDA categories over 14 days (≥ 5 recorded days); groups excluded by the user's restrictions are never listed as missing.
- **Recording**, **timing** (median first/last recorded time), **frequent foods**, **food after sessions** (via `windowIntake`, ≥ 3 past sessions in 14 days): Insights only, descriptive, "recorded times can differ from when you ate", "empty means nothing was recorded".

### Food ideas (`foods.ts`, `restrictions.ts`)
- Candidates: favorites, saved meals, recently logged foods, saved products, and everyday USDA catalogue foods (oils, condiments, sweets, supplements, formulas, powders, alcohol, raw meat/fish/eggs, dry grains/legumes excluded).
- Amounts are the **actual** composition for one typical portion (first household portion of 15–250 g or 60–360 mL); unknown values are never treated as zero — a food without the value isn't offered.
- Ranking (internal, never shown): the amount per portion relative to the catalogue's distribution (top quarter for catalogue foods, above median for familiar ones) plus a familiarity bonus; one catalogue food per category; deterministic tie-break by name. Before longer sessions, lighter choices (less fat and fibre per gram of carbohydrate) are preferred — a proxy for the ACSM/AND/DC remark that such foods may need limiting, labelled as a heuristic.
- Catalogue drinks only for a nutrient or before activity, never sweetened soft, sports or energy drinks.
- Restrictions: recognised allergens (peanuts, tree nuts, milk, eggs, wheat/gluten, soy, shellfish, fish, sesame) and diets (vegetarian, vegan, pescatarian, gluten-free, dairy-free, halal, kosher) match name, category and saved ingredient lists; unrecognised text is matched by name only and says so. Known conflicts are excluded; generic mixed dishes without ingredients are excluded when any restriction is listed. Nothing is ever called allergy-safe; every idea says how far it was checked and asks to check labels. Halal/kosher note that certification can't be known.
- Ideas are never logged automatically: Review opens the normal entry form with an editable portion; saved meals open the normal meal re-log; Save adds a favorite.

## Heuristics (`coaching.json`, version shown in Insights)

All are product heuristics, **not** scientific thresholds; they are shown in Insights → How this works.

| Id | Value | What it controls and why |
|---|---|---|
| `nutrient-window` | 7 days | Look-back for nutrient observations. Product heuristic. The 7 complete days before today. Today is left out because it is still in progress, so a partly recorded day can't look low. |
| `nutrient-min-logged-days` | 3 days | Recorded days needed for a nutrient observation. Conservative application heuristic, not a medical threshold: one or two days say too little about a pattern. |
| `nutrient-min-meals` | 2 meals | Meals a day needs before it counts. Product heuristic, not a published standard. Food in at least two of breakfast, lunch, dinner or snack; drinks, water and supplements add to totals but are not meals. A day when someone really ate once is left out too. |
| `nutrient-min-complete-days` | 3 days | Days with complete data needed. Product heuristic. A day counts only when every entry on it has a value for the nutrient. Days with missing values are never treated as low. |
| `nutrient-below-share` | 0.67 share of complete days | How consistent a pattern must be. Conservative application heuristic: an observation is shown only when recorded intake was below the reference on at least two thirds of the complete days, so a single low day never produces one. |
| `variety-window` | 14 days | Look-back for variety and frequent foods. Product heuristic. Two weeks covers a typical weekly routine twice. |
| `variety-min-logged-days` | 5 days | Recorded days needed for variety and timing patterns. Conservative application heuristic. |
| `hydration-window` | 7 days | Look-back for drink recording. Product heuristic. The 7 complete days before today. |
| `hydration-min-logged-days` | 4 days | Recorded days needed for a drink-recording note. Conservative application heuristic. |
| `hydration-recorded-share` | 0.5 share of recorded days | When a drink-recording note appears. Product heuristic: shown only when drinks were recorded on fewer than half of the recorded days. It is about recording, never about how much someone drank, and it is not repeated (see cooldown). |
| `training-window` | 14 days | Look-back for nourishment after sessions. Product heuristic. Two weeks of completed or past sessions. |
| `training-min-sessions` | 3 sessions | Sessions needed for a training pattern. Conservative application heuristic. |
| `prominent` | fewer 1, standard 2, more 3 suggestions | Suggestions shown on Today. Product heuristic for a quiet Today screen. Everything else stays on the Insights page. |
| `recently-shown-days` | 3 days | Rotation of longer-term ideas. Product heuristic. A nutrient, variety or education idea shown on Today in the last 3 days moves behind ideas that haven't been shown, so the same note doesn't open every day. |
| `dismiss-days` | activity 2, meal 1, nutrient 7, pattern 7, education 30 days | How long 'Not now' lasts. Product heuristic. Activity and meal ideas carry the session or the date in their id, so they don't return for the same occasion. |
| `food-ideas` | 3 foods | Food ideas per suggestion. Product heuristic; 'Show similar ideas' shows the next 3. |
| `relevance-percentile` | 0.75 percentile | When a catalogue food is offered for a nutrient. Food-ranking heuristic: the food's amount per typical portion is in the top quarter of Prosper's everyday USDA foods for that nutrient. It ranks foods by their recorded composition; it is not a nutrient-content claim such as 'good source' or 'high in'. |
| `familiar-percentile` | 0.5 percentile | When a familiar food is offered for a nutrient. Food-ranking heuristic: favorites, saved meals and foods you've logged need only be above the median, so familiar choices come first. |
| `portion-limits` | minGrams 15, maxGrams 250, minMl 60, maxMl 360 g / mL | Typical portion used for catalogue foods. Product heuristic: the first USDA household portion within this range, so amounts reflect an ordinary serving rather than a quart or a pinch. Portions stay editable. |
| `comfort-proxy` | fatPerCarbohydrate 0.33, fiberPerCarbohydrate 0.17 g per g carbohydrate | Lighter pre-activity choices (adults, sessions over 60 min). Food-ranking heuristic that applies the ACSM/AND/DC comment that foods high in fat, protein or fibre may need avoiding before an event. The ratios are Prosper's proxy, not published values. |

## Suppressed (not implemented, with reasons)

These are listed in `coaching.json → suppressed` and shown in Insights → "Not included, and why":

- **Deficiency, inadequacy, dehydration, low energy availability or recovery judgements from the journal.** A journal can't establish any of these. Prosper describes records only.
- **Food-source lists from NIH Office of Dietary Supplements fact sheets.** The fact sheets refused automated access (HTTP 403) on 2026-12-17 and were not inspected. Food ideas use USDA composition data only.
- **Dietary Guidelines for Americans food-group amounts and variety recommendations.** Not inspected in this assignment (host not reachable). Variety observations are descriptive and make no recommendation about amounts.
- **'Good source' or 'high in' nutrient content claims (21 CFR 101.54).** Those claims use Daily Values and regulated reference amounts per food category, not personal references; Prosper ranks foods without making claims.
- **Food quality scores and good/bad labels.** Product guardrail. Ranking scores are internal and never shown.
- **Numerical nutrient comparisons under 19.** Younger users get food ideas and existing food-based guidance instead.
- **Personal fluid targets and water reminders.** Prosper doesn't know individual needs; the beverage reference is approximate. Drink-recording notes appear rarely and never as reminders.
- **Calorie targets, budgets, deficits, weight, weigh-ins, cutting, fasting and supplement doses.** Product guardrails; never implemented.
- **Low energy availability (REDs) education on Today.** Kept in Fueling as education, not repeated by the coach.

## Verification results

1. **Source verification:** no new sources. Reused values keep their 1F.1/1G status.
2. **Software testing:** `domain/coach/coach.test.ts` (47 tests) and `data/coach.test.ts` (6 tests): evidence resolution (every athletic reference exists in the 28 rules), heuristics labelled as heuristics, numeric rules adult-only, ages and unknown age, unsupported populations, incomplete data, insufficient history, today excluded, ranking determinism and provenance, unknown values never offered, restriction conflicts and unknown ingredients, unrecognised restrictions, certification notes, saved meals and favorites, activity priority, adolescent activity guidance without adult amounts, competition day (breaks, planned vs recorded, schedule changes, no weight-class/cutting/fasting/dehydration language), dedupe, dismissal and cooldown, pause, hidden topics, frequency, rotation, stable ids, preference parsing, persistence, backup/restore, and a sweep over six profiles and three times of day for restrictive, diagnostic or scoring language.
3. **Professional review:** not done.

## Remaining work

- Inspect ODS fact sheets and the DGA (owner-supplied copies) before any food-source or food-group guidance.
- Professional review of the coach copy, restriction screening and the adolescent experience.
- Ingredient-level allergen data for generic foods (USDA records have none).
