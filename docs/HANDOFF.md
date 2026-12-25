# Handoff — after Assignment 1I-A (Visual Identity & Theme Overhaul)

> **Historical record.** Later work is in [overhaul/PROGRESS.md](overhaul/PROGRESS.md) and [AUDIT.md](AUDIT.md). The app now has two themes (Floral and Alpine); the five listed below no longer apply.

> **1I-A: complete as a presentation-layer change.** No routes, tabs, calculations, coaching rules, food data, recognition or database tables changed. No nutritional values or interpretations were added or altered, so the scientific gate is not affected. Design details: [ARCHITECTURE.md → Design system](ARCHITECTURE.md#design-system-1i-a).

## 1I-A summary

| Area | What's there |
|---|---|
| Themes | Five: Botanical, Golden Hour, Open Air (1E palettes unchanged), **Floral** (parchment, dusty rose, sage, olive, muted gold; Playfair Display headings; soft 12/20/28 px corners) and **Alpine** (cool ivory, forest green, slate blue, muted teal; bold system sans; structured 8/12/18 px corners). Each has light and dark palettes; all pass the WCAG AA contrast test, which now also checks muted text and text on tinted surfaces and the active nav colour |
| Artwork | Original hand-written SVG in `src/ui/art/`: Floral (blossoming branch and sprig, pastel meadow with mountains) and Alpine (layered ranges with snow, framing firs, misty forest). Tinted by the theme's `decor-1..5` tokens, so dark mode re-tints it. Header scene behind page titles, foot scene behind the navigation; decorative only (aria-hidden, no pointer events). No mock pixels are shipped. Adds two small SVG components to the main bundle and one 23 KB font file, downloaded only when Floral headings are shown |
| Views | **Visual** (default): roomy, illustrated summary tiles with icons, entries as cards, full art. **Data**: compact spacing, numbers-first summary grid, journal and nutrient rows as table rows with tabular figures, art reduced, foot scene hidden. Same components and data in both; CSS-driven by `<html data-view>` |
| Controls | Visual/Data toggle in the top bar of every screen (same place in every theme and view) and in Settings → Appearance, which also shows theme previews with their artwork |
| Shell | Floating rounded navigation (same five tabs) with an active pill; update banner, undo bar and restore dialog restyled; consistent disclosure summaries with an info marker; links, fieldsets and bare inputs follow the theme |
| Today | Log food or drink, Scan and water shortcuts moved above the summary so logging stays one tap away; the entry form still opens right below them. Favorites/recent stay after Fueling |
| Clutter | Science & Data Sources: "How verification works" is now a disclosure; the not-clinically-validated statement stays visible. Adolescent and athlete reference notes on Nutrition remain visible because they affect interpretation. Other explanatory text already sat behind "About this…" disclosures and was left as is (content consolidation belongs to the content assignments) |

### Data model changes

- **No Dexie version change; backup stays v4.**
- New setting `view` (`'visual' | 'data'`, default `visual`), validated and included in backups; an unknown value from a newer version is skipped. `theme` accepts `floral` and `alpine`; older versions skip them (existing behaviour).
- localStorage mirrors for first paint: `prosper.themeVars` now also carries style variables; new `prosper.themeMeta` (`palette`, `art`) and `prosper.view`.

### Validation

- **Automated tests:** 422 passed (419 before). Theme suite: five themes, style variables, art ids, extra contrast pairs. Settings: view independence and persistence; backup round-trip includes `view`; new themes and views restore, unknown view skipped.
- **Lint, type-check and build:** clean (the existing large-chunk warning for the food catalogue is unchanged). The font is precached (`woff2` added to the Workbox glob).
- **Browser check:** Playwright on the built app, 390 px, a seeded backup restored through Settings (6 days of meals and water, a 16-year-old wrestler with weekday practice):
  - 12 screens (Today, Nutrition, Journal, Insights, Fueling, Fueling schedule, Settings, Nutrition Guidance, Scan, Report, Science & Data Sources, a nutrient detail) × 5 theme/view/appearance combinations (Floral visual light, Floral data dark, Alpine visual dark, Alpine data light, Botanical data light) plus Floral visual dark: no horizontal overflow, no page errors;
  - pre-paint: after reload, Floral + dark + Data were applied (background, heading font, `data-art`, `data-view`) before React mounted;
  - Data view and Floral persisted across reload and were mirrored for the next start;
  - all five tabs navigate; Log food or drink → search "apple" → save added an entry; the water shortcut added an entry; journal count 35 restored + 2 = 37 after switching themes and views (no data touched);
  - Botanical draws no art and keeps its palette.
  The check found and fixed: a flex-layout overflow on Report (date inputs), unstyled links (browser blue), bare date inputs and fieldsets, Alpine treeline behind long subtitles, and Alpine dark mountains too faint.

### 1I-A owner acceptance test (phone)

1. Settings → Appearance: pick Floral, then Alpine. Check the previews show their artwork. Switch Light, Dark and System.
2. Use the Visual/Data switch at the top of Today. Visit every tab and Fueling, Competition, Insights, a nutrient detail, Report and Science & Data Sources in both views.
3. Try Floral + Data and Alpine + Visual: theme and view are independent.
4. Close and reopen the app (or reload): it opens in the chosen theme and view with no Botanical flash.
5. Log food (search and save), log water, scan a barcode, build a meal on Scan and review it: workflows unchanged.
6. Back up; restore on another device: theme and view come across.
7. Check Botanical, Golden Hour and Open Air still look as before (they gain the shared navigation, tiles and controls, not artwork).

### Known limitations

- Artwork is vector illustration, not painted watercolour: it suggests the mocks' mood rather than reproducing them. Replacing a pack with optimised raster art is a contained change (BACKLOG).
- Data view is mostly a presentation change of existing components; richer tables and comparisons that need new layouts are left for the content assignments. No targets, goals or "remaining" amounts from the mocks were added.
- Mock elements outside scope were not built: profile avatar, Activity tab, meal photos, rings against targets, coach banners and dashboard metrics.
- Meal Review (Scan → Meal) and the Competition page were not opened in the browser check (the seed had no meal draft or competition); they use the same shared classes and need the owner's look.
- Professional review status is unchanged.

---

# Earlier: Assignment 1H (Silent Nutrition Coach)

> **1H: complete; the scientific gate is satisfied for every suggestion that ships, by reuse.** No new nutritional values or publications were added: suggestions reuse the verified 1F.1 DRI engine and the 28 verified 1G rules, plus documented product heuristics. Guidance that needed new sources (ODS food-source lists, DGA food groups) is suppressed because those sources could not be inspected (HTTP 403 / host not reachable). Professional review is still outstanding. Evidence and methods: [COACHING_SCIENCE.md](COACHING_SCIENCE.md).

## 1H summary

| Area | What's there |
|---|---|
| Domain | `src/domain/coach/`: `coaching.json` (rules, evidence references, heuristics, suppressed items; version `coach-2026-12-17`), `rules.ts`, `applicability.ts`, `observations.ts`, `foods.ts`, `restrictions.ts`, `context.ts`, `preferences.ts`, `coach.ts` (`buildCoaching`, `prioritize`). Pure and deterministic |
| Today | "Ideas for today", below logging so it never interrupts scanning or logging: 1–3 collapsed suggestions (Settings), hidden when off, paused or empty |
| Insights | `#/nutrition/insights` (button on Nutrition): all ideas, journal patterns, "not enough data yet" with reasons, set-aside items with Restore, How this works (method, heuristics with values, what's not included and why, version) |
| Settings | Settings → Nutrition Guidance → `#/settings/guidance`: on/off, show on Today, how many (1/2/3), pause today or a week, areas of interest (follow profile goals or choose), athletic ideas toggle, restore hidden and dismissed, clear guidance history |
| Suggestion | Observation, why, action, food ideas (portion, amounts with "≈"/"≥", origin and value basis, label-check note), applicable 1G guidance with About this guidance, About this suggestion (who it's for, calculation, evidence with status, link to the reference, limitations, review status), Review / Use meal / Save, Show similar ideas, Not now, Hide topic |
| Activity | Before (next session within 4 h), after (ended within 2 h) and competition day (next event, breaks, planned items marked "a plan, not counted as eaten"). Adult ranges only at 19+; adolescents food-based. In-progress sessions: quiet |
| Safety | No deficiency, dehydration, REDs or recovery judgements; no targets, budgets, scores or good/bad labels; numeric comparisons adults 19+ only; unknown age never adult; unsupported life stages and conditions get an education card instead of numbers; never "allergy-safe" |

### Data model changes

- **No Dexie version change; backup stays v4.**
- New setting `coach` (preferences; validated, included in backups).
- New device-only setting `coachHistory` (dismissals, pause, what was shown): never exported, ignored if present in a backup, kept on replace-restore, cleared on its own from Settings. Clearing it never touches the journal or preferences.
- Older backups restore unchanged (no `coach` → defaults).
- Source registry version `1H`: `supports` lines added to USDA FDC, NASEM tables, ACSM/AND/DC 2016 and Desbrow 2021. No new sources.

### Validation

- **Automated tests:** 419 passed, up from 366. New: `domain/coach/coach.test.ts` (47) and `data/coach.test.ts` (6). See COACHING_SCIENCE → Verification results.
- **Lint, type-check and build:** clean (the existing large-chunk warning for the lazily loaded food catalogue is unchanged).
- **Browser check:** one Playwright run on the built app, 390 px, synthetic data seeded into IndexedDB, fixed clock. 14 screens, no page errors, no horizontal overflow:
  - adult everyday wellness with a peanut allergy, favorites and a saved meal (Today, Insights, Settings; light and dark): lunch ideas from the saved meal, calcium pattern, fibre pattern, variety;
  - 16-year-old wrestler with weekday practice (Today, Insights): before-practice card without adult amounts, calcium and iron food ideas;
  - multi-event competition day (light and dark): one competition card with next event, breaks and the planned snack;
  - no age, almost empty journal: only "Add your age" and "How much is recorded";
  - guidance turned off: nothing on Today; Insights says it's off.
  The check found and fixed two issues: an unmapped stored goal crashed interest calculation (now ignored), and the label-check note repeated under every food (now said once).

### 1H owner acceptance test (phone)

1. Settings → Personal Profile: age 19+, a nutrient of interest (e.g. calcium) and an allergy (e.g. peanuts). Log a few days of meals.
2. Today: "Ideas for today" appears below the log buttons, collapsed. Open one: check the observation, why, food ideas with portion and source, the label-check note, About this suggestion.
3. Review a food idea: the normal entry form opens with an editable portion; nothing is logged until you save. Save a catalogue food as a favorite.
4. Not now: the idea disappears. Settings → Nutrition Guidance → Restore hidden and dismissed brings it back.
5. Nutrition → Insights and ideas: patterns, "Not enough data yet", How this works.
6. Change the age to 16: no reference comparisons; food ideas only. Remove the age: only "Add your age".
7. With exercise context on, add a session 2 h from now: the before-session card comes first. Create a competition with three events today; one competition card replaces the per-event cards; move an event and check the card follows.
8. Pause for today: Today's card disappears; Insights still lists everything. Turn guidance off: nothing anywhere.
9. Back up, restore on another device: guidance preferences come across, dismissals don't.
10. Check in Golden Hour and Open Air themes, light and dark.

### Known limitations

- Generic USDA foods have no ingredient or allergen data; screening is by name and category and is conservative, never a safety statement.
- Food-source and food-group guidance (ODS, DGA) is suppressed until those sources are inspected.
- Observations describe records; under-recording looks like low intake, which is why the copy says so and why only complete days count.
- Times of day use the device clock; meal ideas use the existing breakfast/lunch/dinner/snack windows.
- No notifications (out of scope). Professional review has not happened.

---

# Earlier: Assignment 1G (Athletic Fueling & Recovery)

> **1G: complete for implemented guidance; the scientific gate is satisfied for every rule that ships.** Unsupported guidance is suppressed and listed. Professional clinical review is still outstanding. Evidence for each rule: [ATHLETIC_SCIENCE.md](ATHLETIC_SCIENCE.md).

## 1G summary

| Area | What's there |
|---|---|
| Opt-in | Profile gains `exerciseContext` ("Exercise nutrition context"), `athleticLevel` (competitive, recreational or occasional), `activityKinds` and `sports`. Fueling shows when `exerciseContext` or the existing `athleteMode` is on (`athleticEnabled`). When both are off, the Today card and the Nutrition link are hidden and everything else is unchanged |
| Schedule | `#/nutrition/fueling/schedule`. Sessions record sport, type (practice, conditioning, strength, competition, tournament event, recovery, rest), date, start, minutes, intensity, heat, notes and an estimated-time flag. Weekly rules (weekdays plus an optional end date) are stored once; occurrences are computed, never stored. Per-occurrence exceptions (done with actual minutes, cancelled, moved, changed) are overrides keyed `planId\|originalDate`. Edits apply to "only this", "this and later" (`changeFrom` splits the rule) or "every session". Cross-midnight sessions appear on both days. Nothing is marked done automatically |
| Fueling page | `#/nutrition/fueling?date=`: Up next with its guidance, the day's schedule with quick Done, Cancel and Move, a chronological timeline (sessions, journal entries and planned items), one card per session with Before, During and After tabs (recorded carbohydrate, protein and drinks in that window plus the applicable guidance), Plan a meal, quick logging (form, water, favorites, saved meals, recent), everyday context, competition list, and About this guidance (age group, limits, items left out) |
| Associations | Automatic by time: up to 4 h before, during, or up to 2 h after a session. An entry can sit in two contexts (after A and before B); window sums are views, and totals count each entry once. Manual correction ("Change" on a timeline entry) is stored in `entryLinks`, never in the entry. Keys don't change when a session moves, so links survive. Empty windows read "No food recorded during this period." |
| Competition mode | `#/nutrition/fueling/competition/:id`: multi-day (day tabs), events with estimated times, gaps between events, −15 and +15 minute shifts, Move and Done, planned meals, snacks and drinks anchored before or after an event (they move with it), session cards, quick logging, edit and delete. No weigh-in, weight-class or cutting tools |
| Guidance engine | `domain/athletic/guidance.ts` reads `guidance.json`: 28 rules, each with sources and fixture ids. Populations: adult 19+, adolescent 13–18, child under 13, unknown (never assumed adult). Per-kg ranges use weight for adults only. Each item has a kind (published range or general education), why it applies, the calculation, the source passage and its limitations. Suppressed rules come back with a reason |
| Today | Compact Fueling card when enabled: next session, or recovery context in the 2 h after a session, with a link |
| Sources | Six registry entries under "Athletic nutrition guidance": three full text (verified) and three abstract-only (partial) |

### Data model changes

- **Dexie v5:** new tables `activityPlans`, `activityOverrides`, `competitions`, `plannedFueling` and `entryLinks`. No existing table or entry changes.
- **Backup v4:** adds those five lists. Files in v3, v2 and the 1A format still restore.
- **Merge:** adds schedule records this device lacks.
- **Replace:** replaces them.
- **Settings → Data & Privacy → Delete activity schedule:** clears only the athletic tables.
- **Deleting a session or competition:** removes its overrides and links. Journal entries are never deleted.

### Validation

- **Automated tests:** 366 passed, up from 322. New suites:
  - `domain/athletic/athletic.test.ts` (38 tests): source fixtures, populations, suppression, duration and intensity, recurrence, exceptions, cross-midnight sessions, associations, planned versus recorded intake, hydration, and no double counting.
  - `data/athletic.test.ts` (6 tests): backup v4, older formats, deletion, and "this and later" edits.
- **Lint, type-check and build:** clean.
- **Browser check:** one focused run with Playwright on a 390 px viewport, 19 checks passed, no page errors:
  - an adolescent with weekly practice and a two-day, multi-event tournament;
  - an adult recreational runner;
  - Fueling turned off.

### 1G owner acceptance test (phone)

1. Settings → Personal Profile → Edit. Turn on Exercise nutrition context (or athlete mode). Add sports, then save.
2. Today shows a Fueling card. Nutrition shows a Fueling button.
3. Fueling → Add session. Add a weekly practice (for example Mon–Fri at 3:30 for 120 min, Hard). On today's practice, try Done (with actual minutes), Cancel, Restore and Move.
4. Edit → "Only this date": change one practice's time and check that the other days are unchanged.
5. Log a snack 1–2 h before practice. The timeline should show "Before … practice". Tap Change to unlink it or link it to another session.
6. Competition mode → New competition, over two days. Add three events with estimated times. Use +15 and −15. Plan a snack "30 min after" an event, then move the event; the snack should move with it.
7. For the wrestler (under 19): check that no gram or per-kg amounts appear, only food-based guidance. For an adult with a weight: check the gram ranges, then open About this guidance to see the calculation and source passage.
8. Back up and restore (merge) on another device. The schedule should come across.
9. Delete activity schedule: the journal stays.
10. Turn exercise context off: the Fueling card and button disappear, and the rest of Prosper is unchanged.

### Known limitations

- No notifications or coaching; those belong to 1H.
- Intensity is self-reported.
- Heat is a yes/no flag.
- Times are local wall-clock times. A rescheduled occurrence is found only within 14 days of its original date.
- Competitions show up to 14 days.
- Three guidance sources were inspected as abstracts only and support education only.
- Professional review has not happened.

### Reusable foundations for 1H

- `evaluateGuidance(profile, sessionContext(o, all), phase)` and `dailyGuidance(profile)` are pure and return items, reasons and suppressions.
- `expandOccurrences`, `associationMap`, `windowIntake` and `buildTimeline` give 1H the session context and recorded intake without new science.
- 1H should add observations as new rules in `guidance.json`, with fixtures, rather than new calculations.

# Earlier: Assignment 1F (Personalized Nutrition Awareness)

> **1F.1 (scientific verification): complete; acceptance gate satisfied.** All 567 reference values are verified against primary NASEM/IOM publications. Professional clinical review is still outstanding. See [SCIENTIFIC_VALIDATION.md](SCIENTIFIC_VALIDATION.md) for results and corrections C1–C8. What changed for users:
>
> - Fluids show an approximate beverage reference ("≈ AI"), with its limits explained.
> - Fluids now count drinks only.
> - The macro energy split needs complete data.
> - Verification status is shown on each reference and source.

Scientific sources, methods, fixtures and limitations: **[NUTRITION_SCIENCE.md](NUTRITION_SCIENCE.md)** (permanent standard for 1G/1H too).

## 1F summary

| Area | What's there |
|---|---|
| Reference engine | `src/domain/dri/dri.json` (versioned dataset) + `references.ts`. US DRIs (NASEM; NIH ODS fact sheets) for ages 9+, female/male, bands 9–13 … 71+. RDA vs AI vs UL vs CDRR vs AMDR kept distinct. No age → no references; ages 5–8 unsupported; sex unspecified → only references equal for both sexes. Protein uses 0.95/0.85/0.80 g/kg × weight when weight is known. Height/activity never change values. ULs compared only when they apply to total intake (not A, E, niacin, folate, magnesium). No energy requirement, calorie target or deficit anywhere |
| Nutrients | Catalogue adds **pantothenic acid, biotin, manganese** (USDA ingestion: FDC 1170/1176/1101; 897/906 foods gained B5/Mn, no existing value changed; biotin absent in USDA). Label parser reads B5, biotin, manganese; "folic acid" no longer maps to folate (different form). OFF maps the three too. Forms documented (`NUTRIENT_FORMS`): A as RAE, folate DFE, E alpha-tocopherol, niacin preformed vs NE reference. OFF values for A/folate/E are counted as "another form", never mixed into totals |
| Aggregation | `src/domain/nutritionAnalysis.ts` (pure, nothing stored): per nutrient known sum, label-reported vs estimated split, entries missing, other-form, foods missing it, coverage; top contributors; energy split vs AMDR; periods with averages over logged days with data (unlogged days excluded), min/max, partial days. Fluids = each entry's own hydration once. Meals count once (no stored totals) |
| Nutrition tab | New bottom-nav destination (5 items). Day / Week / Month chips, ‹ › and calendar, URL `#/nutrition?view=&date=`. Cards: Your record (entries, days logged, data coverage), reference context (population, adolescent / athlete notes, "How to read these numbers"), Energy split, **Your focus** (nutrients of interest + goal-linked nutrients; moved, never hidden), Energy & macros, Hydration, Vitamins, Minerals & choline. Each row: recorded (— / ≥ / ~), reference type + value, % as text, neutral meter (hatched when partial); expands to coverage, contributors, missing foods, weekly/monthly SVG chart, link to detail |
| Nutrient detail | `#/nutrition/n/<key>`: role, recorded or average, label vs estimated share, chart, top foods, reference (full type name, population, equation, form, UL with scope, CDRR), limitations, sources with links, "not clinically validated" |
| Today | Summary adds Fiber and a link "Vitamins, minerals and reference values →" |
| Sources | Central registry `src/domain/sources/registry.json` (DRI sources moved there; `dri.json` refers by id). **Settings → About → Science & Data Sources** (`#/settings/sources`): reference standards (NASEM DRI reports, ODS, USDA DRI calculator, FDA labeling), food composition (FoodData Central, FNDDS, SR Legacy, Open Food Facts, your labels), recognition (SigLIP 2, Swin Food-101, ONNX Runtime, Tesseract.js), and an empty "Athletic and wellness guidance" category for 1G/1H. Each: role, link, version, last verified, limitations. Web pages are marked "not verified online" (network restricted here); USDA downloads, model revisions and library versions are marked verified 2026-12-17 by checksum/pin |
| About this reference | On every nutrient detail (rows link to it): where the value came from, why it applies to your profile (band, sex, weight equation), how recorded intake was calculated, label-reported vs estimated vs missing counts, data sources, and how many foods were AI-identified (recognition names the food only) |
| Report | `#/nutrition/report?from=&to=` (max 1 year): period, days logged, coverage, population, optional profile (off by default), summary table, daily totals, entries, interpretation notes. **Print or save as PDF** (print CSS hides nav/controls) and **Download CSV** (summary, daily totals, entries; blanks for unknown; fluids in chosen units). All local |

### Data model changes

None to IndexedDB, entries, settings or backups (Dexie v4, journal schema 3, backup v3 unchanged). Three new optional nutrient keys; backups containing them validate (keys come from the catalogue). `genericFoods.json` regenerated (additive only).

### Validation

- `npm run lint` clean; `npm test` **159 tests** (+59): independent DRI fixtures for 12 profiles × 29 references, all 11 band boundaries, ULs (comparable and not), RDA/AI, CDRR, AMDR by stage, missing age / unsupported age / unspecified sex, per-kg protein, no effect of height/activity, provenance on every reference; tally/coverage/unknown vs no-log, water not counted as missing, fluids once, meals once, other-form exclusion, contributors, energy split, portion scaling, µg/mg, week/month boundaries (incl. leap year), unlogged-day exclusion, CSV totals/blanks/profile exclusion/units; Dexie: recalculation after edit, delete, undo, re-log, meal save retry and meal delete + undo. `npm run build` passes.
- One browser check (headless Chromium, built app, 390 px): synthetic 16-year-old female athlete (55 kg, interests iron/calcium) — 14–18 references (iron 15 mg, calcium 1,300 mg, protein 47 g from 0.85 g/kg), athlete note, iron "≥ 11.1 mg" with the unknown cookie listed, contributors, OFF vitamin A excluded, Week/Month views and chart, iron detail (RDA 15 mg, UL 45 mg, sources), report CSV (days logged 2, iron avg 7.55, no profile fields, fl oz), print view hides navigation; adult male 40 — iron 8, protein 56, magnesium 420 mg, Golden Hour dark; no age — references suppressed, Open Air light. Settings → Science & Data Sources lists all 15 sources with the empty guidance category; About this reference panel. No page errors. 31/31 checks.
- **Not verified:** physical phones; every screen in every theme (3 combinations viewed); screen readers; reference values against the live USDA calculator (network restricted — see NUTRITION_SCIENCE.md); actual PDF output of each browser's print dialog.

### Known limitations

- Ages under 9, pregnancy and lactation are not supported (a note says so). No vegetarian iron or smoker vitamin C adjustment.
- Biotin and iodine are rarely known; manganese and B5 only for SR Legacy foods; added sugars and vitamin D are often unknown; salt added at the table is unrecorded.
- Weeks run Sunday–Saturday. Charts show day-of-month labels only. The report's daily table lists energy, macros, fiber and fluids (all nutrients are in the CSV).
- Nutrients of interest are still chosen from the 1E list of 14 in Settings.

### 1F owner acceptance test (phone)

1. Update. A fifth tab, **Nutrition**, appears. Today shows the same summary plus Fiber and a link to Nutrition.
2. With no age in your profile: Nutrition lists everything you logged, no reference values, and asks for your age.
3. Settings → Profile: age 15–17, sex, weight, athlete. Nutrition shows "ages 14-18", the athlete note, Your focus first. Try sex "prefer not to say": iron and protein references disappear, calcium remains.
4. Log foods with and without full nutrition (a generic food, a scanned product, a custom item with only energy). Unknowns show "—" or "≥", the custom food appears under "Without this value", nothing reads as 0 unless known.
5. Tap rows: coverage, top contributors; open a detail page: reference type in full, UL scope, sources (links open the NASEM/ODS pages).
6. Week and Month: unlogged days appear as dots and don't lower averages; ‹ › and the calendar move by period.
7. **Science spot-check (recommended before sharing with others):** for 2–3 profiles (e.g. female 16, male 40, female 75) compare Prosper's values with the USDA DRI calculator and record any difference in NUTRITION_SCIENCE.md.
8. Edit a portion, delete an entry and Undo, re-log a meal: totals update immediately.
9. Settings → About → **Science & Data Sources**: four categories, open a source (link, version, last verified, limitations); the guidance category says none are in use. On a nutrient detail open **About this reference**.
10. Report and export: pick a range, print / save as PDF, download the CSV and open it in a spreadsheet; profile details appear only when ticked.
11. Check Nutrition and Sources in each theme, light and dark.

---

# Earlier: 1E (Everyday Journal, Personal Profiles & Themes)

## 1E summary

| Area | What's there |
|---|---|
| Favorites | ☆ / ★ on any entry (tap it in Today or Journal). One favorite per food (reference record, else barcode, else name); stores a copy of the food and its portion. Listed in Today → Quick log → Favorites; ✕ removes. Favorites rank first in search (+0.18), below the exact-name bonus, so "banana" still shows Banana before a "Banana bread" favorite |
| Recent / frequent | Quick log → Recent (distinct foods, last 30 days). In search, logged foods get +0.15 plus up to +0.05 for how often they were logged |
| Saved meals | A journal meal → **Save as meal** (name prompt). Quick log → Saved meals: tap to open a **Log meal** review (copies, current time, editable), **Edit** (name, occasion, items, portions — only the template changes), ✕ delete (logged meals stay). Templates hold copies, never links, so history and templates never change each other |
| Confirmation | Every shortcut opens the entry form or a meal review; nothing is logged without Add / Save. Meal re-logs fix their entry ids when the review opens, so a double tap or retry never duplicates |
| Remembered portions | Each saved entry records the food's portion (household portion by label, weight or unit). Picking the same food from search or recognition starts at that portion. Untouched suggested plate portions are not remembered |
| Recognition corrections | Choosing another suggestion than the model's first ("Your choice" → Use this) is remembered as from→to. Next time the same first answer appears **and** the corrected label is among the model's own candidates, it is moved first ("You chose this before"). Labels the model doesn't propose are never added; accepting the model's answer weakens the correction. Settings → Data → Forget recognition corrections. No model change |
| Hydration | Settings → Logging → Water shortcuts: up to 4 amounts typed in fl oz or mL (stored in mL, 10–3000 mL). Without a list, the earlier single quick-water amount is used |
| Journal | One day at a time: ‹ › days, calendar (native date input), **Today**; the day is in the URL (`#/journal?date=…`). Day totals as before. Entries: edit, **Log again now**, favorite. Meals: Log again (review), Save as meal, Edit, Delete |
| Undo | Deleting an entry or a meal shows "Removed … · Undo" for 10 s; Undo restores the same entries (ids, times, values). Meal delete no longer asks first (Undo replaces the confirm). In memory only |
| Profile | Settings → Personal Profile (all optional, local): nickname, age (5–120, whole years), sex for reference values (female / male / prefer not to say), height (ft+in or cm), weight (lb or kg), activity (lightly / moderately / very active / competitive athlete), athlete mode, wellness goals (8, multi-select), dietary preferences (8 + free text), restrictions & allergies (free text), nutrients of interest. Out-of-range input is an error, never replaced. **Clear profile** removes only the profile. Nothing is calculated from it |
| Athlete mode | Controls the optional training-context field when logging: saving a profile sets it to athlete mode (off → hidden). Without a profile the earlier checkbox remains (existing behaviour) |
| 1F foundation | `domain/profile.ts`: `lifeStage()` → adolescent (<18) / adult / **unknown** when no age (never assumed adult); `referenceInputs()` returns explicit nulls / 'unspecified' |
| Today | Greeting with nickname ("Good evening, Sam"); summary; **Log food or drink** and **Scan**; water shortcut buttons; one compact Quick log card (Favorites / Saved meals / Recent tabs, only non-empty ones); unfinished meal and grouped journal unchanged. Works with no profile |
| Themes | Settings → Appearance: System / Light / Dark (unchanged) and a theme preview grid (swatches in the current appearance), applied immediately, persisted (IndexedDB + localStorage for first paint). **Botanical** (default, identical to before), **Golden Hour** (cream, honey, amber, terracotta; dark: warm charcoal, bronze), **Open Air** (soft white, sky blue, eucalyptus, slate; dark: blue-grey, muted blue/green) |

### Data model changes

- Dexie **v4**: new tables `favorites`, `mealTemplates`, `portionMemory`, `corrections`. No change to existing tables or entries; journal schema stays 3.
- Settings: `profile` (or absent), `theme` ('botanical' default), `hydrationShortcuts` (null = earlier `quickWaterMl`).
- Backup **v3**: adds the four tables; profile / theme / shortcuts are in settings and validated (`parseProfile`, theme id, amounts). v1 and v2 backups restore unchanged (new lists empty). Merge never overwrites local favorites, templates, portions or corrections. A theme unknown to this version is skipped, not fatal. Settings → Data says backups may contain the profile and are not encrypted. Delete all data clears the new tables too.

### Validation

- `npm run lint` clean; `npm test` **100 tests** (adds: profile validation, normalisation, unspecified values, adolescent/adult/unknown life stage; favorites toggle and search ranking without burying exact matches; template from a journal meal, edits independent both ways; re-logging a saved meal twice → no duplicates, originals untouched; remembered portions incl. suggested portions not remembered; corrections reorder only among the model's candidates, weaken/forget; undo of entry and meal delete; profile persistence, athlete mode sync, independent clear; theme/appearance persistence; hydration shortcut conversions and fallback; backup v3 round-trip, merge without duplicates, v2 compatibility, malformed 1E data rejected; theme tokens complete, WCAG AA contrast in all 6 palettes, Botanical = tokens.css); `npm run build` passes.
- One browser integration check (headless Chromium, built app): profile set up (Sam, 16, athlete) → Golden Hour, then Dark, survives reload → Today greets "Good evening, Sam" → search banana → log → favorite → log the favorite from Quick log (2 entries) → save the meal as "Weekday breakfast" → log it from Saved meals with a double-click on Save meal (exactly +2 entries) → Journal previous day / Today → delete meal → Undo restores it. No page errors.
- **Not verified:** physical phones, every screen in every theme (only Today in Open Air light and Settings in Golden Hour dark were looked at), recognition corrections in the live camera flow (logic unit-tested only), screen readers.

### Known limitations

- Corrections apply to the single-food suggestion card, not to Complete Plate regions or "Something else" picks.
- Favorites and saved meals are on Today, not inside Scan's Meal mode.
- The journal calendar is the browser's date input (looks different per platform); future days are not selectable.
- Undo lasts 10 s and does not survive closing the app.
- Saved meals store no time and an optional occasion; logging one uses the current time.
- Theme previews show swatches, not a full mock screen. Camera overlay colours are fixed (over live video).

### 1E owner acceptance test (phone)

1. Update, open Today: same look as before (Botanical), greeting without a name.
2. Settings → Personal Profile → Set up: nickname, age (try 15 and an adult age), sex or prefer not to say, optional height/weight, activity, goals, preferences, an allergy. Save; Today greets you by name. Turn athlete mode off: the training-context field disappears when logging; on: it returns.
3. Settings → Appearance: try each theme in Light and Dark and System; text stays readable; close and reopen the app: the choice is kept, no flash of the wrong colours.
4. Log a food by search; tap it in the journal → ☆ Add to favorites. Today → Quick log → Favorites → tap → the form opens prefilled → Add. Search the food: ★ Favorite near the top, but an exact generic match is still first.
5. Change a food's portion (e.g. 2 medium bananas) and log; search it again: it starts at 2.
6. Build or open a meal → Save as meal. Today → Saved meals → tap → review → Save meal (tap twice quickly: logged once). Edit the saved meal (rename, remove an item): yesterday's journal is unchanged.
7. Journal: ‹ / › and the calendar; Today returns. On a past day: Log again on an entry and on a meal (logged now, at today's date).
8. Delete an entry and a meal → Undo within 10 s.
9. Recognition: when Prosper suggests X but you pick Y from the chips, Use this; next time X is first and Y is a candidate, Y comes first ("You chose this before"). Settings → Forget recognition corrections resets.
10. Settings → Logging → Water shortcuts: add 16.9 fl oz (or 500 mL), remove one; Today shows the buttons.
11. Back up: the note mentions the profile and no encryption. Restore the file on another browser/device (Merge and Replace): profile, theme, favorites and saved meals come back. Clear profile: journal and favorites remain.

---

# Earlier: 1D-C (Everyday Food Library Expansion)

## 1D-C summary

| Area | What's there |
|---|---|
| Library size | `src/data/genericFoods.json`: **2,488 foods** (was 251). 1,486 FNDDS 2021–2023 + 1,002 SR Legacy 2018-04, every one with its FDC id. 204 are per 100 mL. ~1.8 MB raw, **~307 KB gzipped** (was 37 KB); still a lazily imported chunk, loaded on first search and precached for offline use |
| Coverage by category | Dishes 386 · Vegetables 352 · Drinks 201 · Dairy 195 · Grains 164 · Meat & poultry 154 · Fish & seafood 143 · Fruit 133 · Fats, oils & dressings 132 · Sweets & desserts 88 · Nuts & seeds 84 · Snacks 77 · Legumes 76 · Condiments & sauces 69 · Baked goods 62 · Spices & herbs 55 · Sweeteners & spreads 40 · Pantry 34 · Eggs 25 · Other 13 · Meals 5 |
| How records are chosen | Rules, not a hand list (`tools/data/usda-selection.mjs`), run by the existing generator. FNDDS: all WWEIA categories except baby foods/formula; drops "NS as to…", school-lunch, Puerto-Rican-style and "made with butter/margarine/oil…" variants; collapses from-fresh/frozen/canned/restaurant variants; caps 4 per food pair, 3 per family, 13 per WWEIA category (shortest descriptions win). SR: per-category rules (raw / boiled / canned-drained vegetables, unsweetened fruit, unsalted nuts, ground beef by fat %, named steaks, pork and poultry cuts, fish raw/cooked, legumes, oils, dressings, spices, grains, flours, baking items), brands and niche variants (low-sodium, fortified, industrial) excluded, and only foods whose name Americans report eating in FNDDS. Records that duplicate a curated food (same FDC id or same name) are skipped |
| Existing records | All 251 earlier ids kept with **identical** nutrient values, names and FDC ids (fixture `src/data/genericFoods.baseline.json` + test). 16 curated liquids gained `1 tbsp` portions; FNDDS "Guideline amount…" portions were dropped. Journal entries hold their own snapshot, so history is unaffected. New ids are `usda-<fdcId>` |
| Values | Copied from USDA only. Nutrients USDA does not report stay absent (unknown), never 0. Per-mL foods are converted with the record's own cup/fl-oz density (or 1 g/mL, noted). Always shown as **estimated** generic values, micronutrients included |
| Servings | Up to 5 USDA household portions per food. Every per-mL food also offers **1 tbsp** and **1 fl oz** (volume conversions of the same record). Half-and-half: 1 cup, 1 fl oz, ½ fl oz container, 1 tbsp (~20 kcal). Per-mL foods can now also be logged in tbsp/tsp (`measureUnits`) |
| Search | Same offline matcher. Additions: aliases from rules (half & half / half-and-half, heavy (whipping) cream, scallions / green onions, garbanzo / chickpeas, hamburger meat → ground beef, protein bar, salad dressing, creamer…); exact name/alias bonus (+0.2); curated everyday foods +0.06; length bonus uses the name length; memoised normalisation (~15 ms/query over the whole library in tests); still 12 results |
| Recognition | 10 of the 17 unmapped vocabulary labels now resolve: bread-pudding, chocolate-mousse, escargots, lobster-bisque, sashimi, spaghetti-bolognese, tuna-tartare, meatballs, sausage, brownie (catalogue rows, no model or vocabulary change). Still none: beet-salad, croque-madame, macarons, risotto, seaweed-salad, shrimp-and-grits, takoyaki — no FNDDS/SR record matches them closely enough |

### Remaining coverage gaps

- No branded foods (SR brands excluded; branded data is Open Food Facts' job via barcode).
- The per-category cap trims rarer FNDDS dishes and regional variants; add specific ones to the catalogue by FDC id if users miss them.
- SR Legacy is 2018 data and lacks vitamin D / added sugars for many foods (shown as unknown).
- Some near-duplicates across datasets remain (e.g. "Onions, green, raw" and "Onions, spring or scallions, raw"; FNDDS and SR milks).
- Non-US foods are thin (USDA scope).
- Some SR names stay clunky ("Cheese, cheddar, sharp, sliced"); search finds them, but they read like database rows.

### Validation

- `npm run lint` clean; `npm test` **80 tests** (adds: size and range of the library; all 251 earlier ids and values preserved; unique FDC ids for bulk records and unique names; missing nutrients absent rather than zero; half-and-half tbsp/fl oz portions and energy per tbsp; per-mL foods always have a tbsp portion; category coverage; the 10 newly mapped labels; search relevance for the representative queries (Half-and-half, half & half, heavy cream, butter, cheddar, eggs, chicken thighs, ground beef, hamburger meat, coffee, olive oil, mayonnaise, rice, bread, broccoli, apples, protein bars, salad dressing, scallions, garbanzo beans, milk, chicken); exact-name ranking); `npm run build` passes, and the food chunk is in the service-worker precache (limit raised to 4 MB explicitly so it can never be dropped silently).
- **Not verified:** search speed on a phone (first search parses ~1.8 MB once); browser UI with the larger library.

### 1D-C owner acceptance test (phone)

1. Open the app online once after updating (precaches the new library), then switch to airplane mode.
2. Search "half and half", "half & half", "Half-and-half": **Cream, half and half** first. Pick it: servings include **1 tbsp** and **1 fl oz**; 1 tbsp ≈ 20 kcal.
3. Search heavy cream, butter, cheddar, eggs, chicken thighs, ground beef (fat percentages listed), hamburger meat, coffee, olive oil, mayonnaise, rice, bread, broccoli, apples, protein bars, salad dressing, scallions: a sensible plain food is first.
4. Log something you logged before: it still appears first.
5. Point the camera at a brownie, meatballs or sashimi: the suggestion now has nutrients.

---

# Earlier: 1D-B (Complete Plate & Continuous Scanning)

## 1D-B summary

| Area | What's there |
|---|---|
| Logging preference | Settings → **Food Logging**: Single item (default, unchanged workflow) or Multiple items. Also switchable on Scan (**One item / Meal** chips); stored in settings (`loggingMode`), included in backups |
| Meal building | In Meal mode every confirmation path (live recognition, barcode, typed barcode, label OCR, search, custom entry) ends in **Add to meal** instead of saving; scanning resumes. A compact tray shows the item count and **Review**. Food and drinks mix freely |
| Duplicates | The same capture (barcode, recognition label or search pick) again within 10 s is refused as accidental with **Add another** / **Skip**; repeats via the review form, "Add another" or later captures are allowed (`domain/meal.ts addItem`) |
| Complete Plate | Meal mode: **Find foods on the plate** (camera) or the gallery button. Region-based recognition with the installed models (no new model, see below). Each found food is a separately editable suggestion with its own region's alternatives; untick wrong ones; **Select an area** draws a box around a missed food; nothing is added until **Add N to meal**. Confident mixed dishes stay one food |
| Portions | USDA household portions as before; plate items start at the food's first typical portion and are marked **Suggested portion** (also stored as `serving.amountSource: 'suggested'`) until the user changes the amount; ½ / 1 / 1½ / 2× chips in review; US units by default, metric when selected |
| Review | Meal occasion, date/time, items (tap to edit/replace, ✕ remove, quantity chips), **Add food or drink**, **Scan more**, estimated combined totals with incomplete-information count ("≥" totals), **Save meal**, Discard (confirmed) |
| Saving | One Dexie transaction: entries + draft removal. Entry ids are the items' keys, so a double tap or retry rewrites the same rows. Each item stays an individual journal entry with `meal: { id }`; a meal has no stored totals |
| Reliability | The unfinished meal is stored in IndexedDB (`mealDrafts`, device-only, not in backups) on every change: survives navigation, restart and app updates (the 1D-A.1 updater never reloads a touched app on its own). Today shows **Unfinished meal · Resume / Discard**. Recognition failure leaves barcode, label, search and manual adds working. Plate photos are held in memory only and released when closed or when leaving Scan |
| Today & Journal | Meals appear as one row (occasion, time, item count, names, combined energy) that expands to the items; items remain editable and deletable individually; **Edit meal** (same review, replaces only that meal's entries) and **Delete meal**. Day totals are computed from entries, so nothing is counted twice |
| Data | `JOURNAL_SCHEMA_VERSION` 3: optional `meal` and `serving.amountSource`; no migration. Dexie v3 adds the `meal.id` index and `mealDrafts`. Backups: same format (v2); meal groups round-trip; malformed groups are dropped; older backups restore unchanged |

### Multi-food recognition approach

No detector or segmentation model. The photo's centred square is classified as a whole plus five overlapping regions (four 60 % quadrants and the centre) with the already-loaded models, sequentially (6 inferences; Prepared dishes only runs on regions where Everyday foods sees a dish). Each region contributes only its top answer (≥ 20 % and food); regions with the same answer merge; different answers on strongly overlapping regions (IoU > 0.6) keep the more confident; at most 6 items. If the whole photo is a Food-101 dish at ≥ 45 % and most regions agree, it stays one mixed dish. Alternatives are only offered as corrections for their own region — never as separate foods. Manual **Select an area** classifies the drawn box. Logic: `services/recognition/plate.ts` (tested); page side: `features/scan/plateAnalysis.ts`.

Why no extra model: open-vocabulary detectors/segmenters that run in a browser (OWL-ViT/OWLv2, Grounding DINO, SAM variants) are 100–600 MB or far slower on phones, and food-specific detectors with commercial licences were not found. The assisted region approach reuses what is loaded and costs a few seconds once per plate. Revisit if owner testing shows foods that sit side by side in one region are routinely missed.

### Limitations

- Region recognition needs foods in different parts of the frame; two foods inside one quadrant yield one answer (use Select an area). Small items (sauces, garnish) are usually missed. Confidence is uncalibrated.
- Phone timing unmeasured: about 6 × the single-frame time (~0.5 s each on desktop WASM).
- Suggested portions are the USDA record's first household measure — a starting point, not a visual estimate. Nothing is derived from image size.
- Recognised foods without a USDA record keep unknown nutrients (shown as "—" / "≥" totals).
- Editing a meal sets one time and occasion for all its items.

### Validation

- `npm run lint` clean; `npm test` **73 tests** (adds: logging preference default/persistence; draft persistence across a fresh connection and discard; accidental vs intentional duplicates; portion scaling and suggested→user portions; missing values stay unknown with incomplete totals; atomic save, double save, failure mid-save writes nothing; edit/delete without touching other entries; backup round-trip incl. malformed groups; no double counting; plate dedup, mixed dish, overlap suppression, manual region); `npm run build` passes.
- Browser (headless Chromium, real worker, Everyday foods, WASM): Meal mode → plate photo of an apple and an orange → **1. Apple | 2. Orange** → added; search "banan" → Banana → Add to meal → tray 3 items → page reload → tray still 3 → Review shows 2 "Suggested portion" badges → 2× chip → totals ~411 kcal → Save meal (double-click) → 3 rows in the database; Today shows one "Snack · 3 items" group and day totals equal the meal totals; expands to the 3 items; Journal groups it too.
- **Not verified:** physical phones (timing, camera plate capture, touch box selection), a real mixed plate (chicken / rice / broccoli), barcode/label paths inside Meal mode in a browser (same components as single mode, covered by type-checking only), light/dark appearance of the new tray/review/plate UI.

### 1D-B owner acceptance test (phone)

1. Settings → Food Logging shows **Single item**; Scan behaves exactly as before (one confirmation saves).
2. On Scan tap **Meal**. Scan a barcode → Log → **Add to meal**; the tray shows 1 item and scanning resumes. Keep the same barcode in view and log it again within a few seconds → "already in this meal" → **Add another** works.
3. **Find foods on the plate** over a plate of chicken, rice and broccoli: up to a few seconds of "Looking for foods… n/6", then separate suggestions. Untick a wrong one, switch one to an alternative, **Select an area** around a missed food, **Add … to meal**.
4. Add a drink by search and a custom food via the pencil. Leave Scan, open Today: **Unfinished meal · Resume**. Close the app fully and reopen: still there.
5. **Review**: set the meal, adjust a portion (½–2× or tap the item), remove one, check the "Suggested portion" badges and "≥" totals when something has no values. **Save meal**.
6. Today: one meal row with combined energy; expand it; edit one item on its own; **Edit meal** to add/remove an item; day totals and fluids match the items. Journal shows the same. **Delete meal** leaves other entries.
7. Airplane mode: build and save a meal with search/manual items. Backup and restore (merge) keeps the meal grouped.
8. Light and dark: tray, review, plate photo boxes, meal rows.

---

# Earlier: 1D-A.1 (Stabilization)

## 1D-A.1 summary

**Root cause of the owner's recognition worker error.** The PWA was built with `registerType: 'autoUpdate'` (Workbox `skipWaiting` + `clientsClaim`) and the plain `registerSW.js`, which never reloads the page. On the first launch after the 1D-A deploy the phone ran the *1C* app from its precache (hence the 1C scanner text "about 93 MB" — 1C's `MODEL_DOWNLOAD_BYTES = 93_000_000`; 1D-A shows 70 MB). The 1D-A service worker then installed, activated immediately and deleted the 1C precache, while the 1C page kept running. When that page started recognition, its hashed worker chunk was neither in the cache nor on GitHub Pages any more (replaced by 1D-A's), so the worker failed to load. Not an ONNX Runtime, operator or model problem: the 1D-A code runs SigLIP 2 q4 in a browser worker (Chromium, WASM) and gave correct suggestions. Reproduced in the build: precache of the running version deleted on activation; after the fix the old chunk is still served (HTTP 200) while the new version waits.

**Fixes**
- Updates (`src/app/appUpdate.ts`, `vite.config.ts`): new versions install and wait; never take over a running page. Applied immediately if the app hasn't been touched since it opened, otherwise offered by a discreet banner (never on Scan) or Settings → About → **Update now**. Checks at start, on returning to the foreground and hourly; a missing chunk or worker script triggers a check. Settings → About shows the build id and **Check for updates**. Nothing in IndexedDB, `localStorage`, model or OCR caches is cleared.
- Recognition (`recognition.worker.ts`, `onnxFoodRecognition.ts`): each model is loaded, warmed up (one blank inference) and run in isolation. WebGPU → WASM fallback at runtime import, session creation, warm-up and per frame. A failing model is switched off and remembered on the device (reset per build), so it isn't retried on every scan; a worker crash while loading a model (memory) is attributed to that model and the others restart. Scan shows "Food recognition is unavailable" with the reason, **Retry** and a Settings link while barcodes, labels and typing keep working. Settings → Recognition: **Retry** (clear the failure) and **Repair** (delete + re-download that model; journal untouched) replace Re-download.
- Model/app compatibility (`modelStore.ts`): before each start, the stored manifest is compared with the deployed one (online); only changed files are re-downloaded. Fixes a latent bug where a label/embeddings change kept the old `embeddings.bin`. 1B caches of Prepared dishes stay valid (no per-part digests needed while the model is unchanged).
- Cadence: Prepared dishes runs only when Everyday foods sees a Food-101 dish in its top 5 (and the view is food). Plain foods, drinks and non-food scenes cost one inference instead of two; when both run, fusion is unchanged. Side effect: plain foods are no longer diluted 50/50 by a dishes-only model, so their confidence is that of Everyday foods alone.

**Transition note.** Phones still running 1D-A have the old auto-update registration. They pick up this version once Prosper is fully closed (swipe away) and reopened; from then on updates are handled as above.

**Validation (this assignment)**
- `npm run lint` clean, `npm test` 59 passed (adds: conditional dishes inference; changed-files-only manifest sync; 1B-part compatibility), `npm run build` passes.
- Browser (headless Chromium, Playwright, real worker, WASM): Everyday foods alone on an apple/orange photo → Mandarin orange / Apple / Orange (~0.55 s per frame, ~1.2 s load incl. warm-up). Both models: both loaded; the dishes model skipped for this plain-fruit frame. Dishes files corrupted → Everyday keeps working, dishes marked "files are damaged", not reloaded on the next start; Repair restores both. Everyday corrupted → Prepared dishes alone works.
- Update (two production builds under `vite preview`): v1 running and touched → v2 waits, old chunk still served; Check for updates → Update now → v2; IndexedDB, `localStorage` and model cache intact. Fresh untouched launch → newer v3 applied automatically.

**Not verified:** any physical phone; WebGPU (no adapter in headless Chromium, so the WebGPU → WASM fallback paths are untested); iOS Safari/WebKit; real memory pressure with both models; the installed-PWA (home screen) update path; UI appearance of the new banner and Settings rows in light/dark.

## 1D-A.1 owner acceptance test (phone)

1. Merge and wait for the Pages deploy. Open the installed app, then **swipe it away and reopen** (one-time, to leave the 1D-A updater). Settings → About shows a build id that matches the merge commit's first 7 characters.
2. Scan: the recognition card (if no model) says about **70 MB**, not 93 MB.
3. With Everyday foods installed: scan a banana, an apple, milk — suggestions appear; no worker error.
4. Install Prepared dishes too: a pizza or burger is still named; a banana is still named (only Everyday foods runs for it).
5. If a model fails on the phone: Scan shows the reason, Retry, and barcodes / label / typing still work; Settings → Recognition shows the failed model with Retry and Repair; the other model keeps working.
6. Next deploy: keep the app open on Today and tap around → a "new version is ready" banner appears (not on Scan) → Update → journal, settings and models are still there. Settings → About → Check for updates says "latest version" otherwise.
7. Airplane mode: open the app, scan with an installed model, search and log a food.

---

# Earlier: 1D-A (Expanded Intelligence)

## State

Everything from 1A–1C still works: camera scanner, barcode → Open Food Facts (consented), label OCR, entry editing, recent foods, backup/restore, appearance. 1D-A adds measurement preferences, a much larger offline food library with search, manual barcode entry and a second, open-vocabulary recognition model with model management.

| Area | Status |
|---|---|
| Measurements | Settings → **Measurements**: US customary (default) or Metric. `domain/measurement.ts` converts for display and input only; stored values stay grams / millilitres and are never rewritten (no migration). US: fl oz for drinks and hydration, oz/lb for weights, cups/tbsp/tsp kept as household measures; metric: mL, L, g, kg. Nutrients always kcal, g, mg, µg. Applied in Today (totals, quick water, list), Journal, entry form (portion units, fluid field), Scan (form defaults), Settings and search results |
| Quick water | Setting is now `number \| null`; null = 8 fl oz (236.6 mL) in US or 250 mL in metric. Presets follow the chosen system; a previously chosen value (e.g. 250 mL) is kept and shown converted |
| Generic food library | `src/data/genericFoods.json`: **251 foods**, 37 KB gzipped, lazy-loaded. 179 curated USDA records pinned by FDC id (`tools/data/generic-catalogue.mjs`): fruit, vegetables (raw and cooked where they differ), chicken/beef/pork/fish/eggs (raw and cooked), rice/oats/pasta (dry and cooked), bread, cereal, milk/yogurt/cheese, nuts/seeds/legumes, drinks (per 100 mL), snacks, everyday meals; plus 15 more Food-101 dishes. The 72 Food-101 dishes from 1C are carried over **unchanged** (values verified identical). **87** foods serve Food-101 classes (was 72) |
| Food search | Type in "What did you have?" on any new entry (Today, Scan → pencil). Offline: previously logged foods, saved products and generic foods; aliases ("garbanzo", "yoghurt", "OJ"), plurals, partial words and typos ("bananna", "chicken brest"). Each row shows source, first serving and energy. Picking fills the form with that food's servings; typing on logs a custom food. Picked items are recorded as identification method `search` |
| Manual barcode | Scan → **Type a barcode**: 8/12/13/14 digits, check digit validated, then the same lookup card as a scanned code (cache → consent → Open Food Facts → label scan) |
| Recognition | Two optional on-device models, either alone or combined: **Everyday foods** (SigLIP 2, open vocabulary, ~250 labels incl. all 101 dishes, 70.3 MB) and **Prepared dishes** (Swin Food-101, 93.3 MB, unchanged from 1B). Non-food probes ("a person", "a room", "a nutrition facts label"…) suppress food guesses on non-food scenes. Suggestions only; nutrition comes from the confirmed food's generic record |
| Model management | Settings → **Recognition**: each model's capabilities, size, licence, status (not downloaded / downloading % / on this device / failed / couldn't load on this device); Download, Remove (confirmed; journal untouched), Re-download. Nothing downloads at startup. The Scan page's one-tap download installs Everyday foods |

## Recognition design

- **Model**: `google/siglip2-base-patch32-256` (Apache-2.0), vision tower only, 4-bit ONNX (`onnx-community/siglip2-base-patch32-256-ONNX` @ `7efccb86…`, `onnx/vision_model_q4.onnx`, 69.9 MB) + 393 KiB float16 label embeddings = **70.3 MB** download. Input 256 px, mean/std 0.5.
- **Why**: NutriLens uses MobileCLIP-S2, whose weights are under Apple's research licence — not usable for public distribution. SigLIP 2 is Apache-2.0, runs on the existing ONNX Runtime Web (WASM/WebGPU) worker, and the B/32 variant needs about a third of the compute of B/16 on a phone. A spot check on ~17 real phone photos (scratch only, not committed) found the q4 export closer to correct than int8 (int8 named a pomegranate "red velvet cake" and a window "lemon"; q4 got both), and smaller.
- **Vocabulary**: `tools/recognition/vocabulary.mjs` (262 labels: 101 Food-101 dishes adapted from NutriLens's vocabulary, ~150 everyday foods, 11 non-food probes). Text embeddings are computed at build time (`build-embeddings.mjs`, prompt-ensembled, lower-cased) and committed; the app ships no tokenizer or text model. `src/services/recognition/vocabulary.json` is the app's copy (ids, names, food links).
- **Fusion** (`recognition/fusion.ts`): with both models, an equal-weight linear mixture over vocabulary ids; Food-101 outputs map onto vocabulary ids via `f101`. Untuned by design (no evaluation set). "Not food" when non-food probes take ≥ 50 % or the top food < 15 %.
- **Worker**: one worker, one ONNX Runtime, one session per installed model, each isolated (see 1D-A.1). Everyday foods runs on every analysed frame (1.5 s cadence from 1B); Prepared dishes only when a dish is in view.
- **Storage**: `public/models/{everyday,food101}/` with per-part SHA-256 (new in 1D) checked as each part downloads; Cache Storage `prosper-models-v1`; resumable. 1B caches of the dishes model remain valid.
- **Identity**: confirmed suggestions store `externalIds` `prosper-recognition/<vocab id>` and, for dishes, `food-101/<class>` as before.

## Data sources

- **USDA FoodData Central** CSV downloads (public domain), read directly by `tools/build-generic-foods.mjs`: SR Legacy 2018-04 (`FoodData_Central_sr_legacy_food_csv_2018-04.zip`, sha256 `b8081729…6fd0`) and FNDDS 2021–2023 (`FoodData_Central_survey_food_csv_2024-10-31.zip`, sha256 `5ccc25ec…4f29c`). The downloads are not committed. FNDDS survey files store legacy nutrient numbers (208 = energy) in `food_nutrient.nutrient_id`; the builder maps them.
- Nutrients USDA does not report stay absent (unknown). Drinks are converted to per 100 mL with the density from USDA's own cup / fl oz weight. Portions are USDA household measures for each record (max 5).
- Provenance on every generic value: `usda-fdc`, `FDC <id>` (SR) or `FNDDS <id>`, dataset name, public domain; always **estimated** (generic food, not the one eaten).
- No AI-generated or AI-adjusted nutrition anywhere (NutriLens's Claude-derived library and overlay remain excluded).

## Validation performed

- `npm run lint` clean; `npm test` **56 tests** (33 from 1A–1C plus: unit formatting and fl oz / mL round trips, canonical storage of US inputs; search normalisation, aliases, typos, ranking; food library integrity — ids, units, plausible energy/macros, portions, raw vs cooked, 1C values unchanged, vocabulary links, drinks per 100 mL; service search across generic/product/history and label resolution; fusion; model download → offline load → embeddings → removal, corrupted part rejected and resumed download); `npm run build` passes.
- Everyday model inference was checked in Node (onnxruntime-node) on sample phone photos during selection only.

**Not verified (owner acceptance):** anything on a real phone; the everyday model inside the browser worker (WASM and WebGPU, 4-bit `MatMulNBits` on Safari/iOS); memory with both models loaded on older phones; fusion behaviour on real meals; the Settings and search UI visually in light and dark.

## 1D-A owner acceptance test (phone)

1. Merge, open the site (update the installed app).
2. **Settings → Measurements**: US customary is selected. Today shows fluids in fl oz and "+ 8 fl oz water". Switch to Metric: the same entries show mL/g, totals unchanged. Switch back.
3. **Today → Log food or drink**, type `banan` → Banana (Fruit · 1 cup, sliced…) → pick → portions list (oz in US), ½–2 chips, "Typical values · estimate". Try `chicken brest`, `garbanzo`, `oj`, `rice` (cooked and uncooked both listed). Log one, then search its name again: it appears first as "Logged before".
4. **Scan → Type a barcode**: enter a product's digits → same product card as scanning. A wrong digit says it isn't valid.
5. **Settings → Recognition**: two models with sizes. Download **Everyday foods** (~70 MB, Wi-Fi). Scan a banana, an apple, a glass of milk, a bowl of rice: suggestions should name them; point at a wall or a person: "No food recognised". **Use this** opens the USDA record (e.g. Banana, cup/medium portions).
6. Download **Prepared dishes** too: a pizza or burger should still be named well (both models combined). Remove one model: recognition keeps working with the other; journal unchanged. Re-download works.
7. Airplane mode: search, logging and recognition still work.
8. Check light/dark on Settings → Recognition, the search list and the barcode entry.

## Conventions (unchanged, plus)

- Never write a nutrient as `0` unless it is knowably zero; recognition never supplies nutrients itself.
- Canonical units only in storage (g, mL); convert in `domain/measurement.ts`.
- New generic foods: add a row to `tools/data/generic-catalogue.mjs` with an FDC id (or adjust the rules in `tools/data/usda-selection.mjs`), rebuild; never hand-edit `genericFoods.json`. Curated ids and values must stay stable (`genericFoods.baseline.json` test).
- New recognition labels: edit `tools/recognition/vocabulary.mjs`, rebuild embeddings (needs the SigLIP 2 text tower, see the script header), commit both outputs.

## Known limitations

- (1D-C: now 7) vocabulary labels have no reliable USDA record (beet-salad, croque-madame, macarons, risotto, seaweed-salad, shrimp-and-grits, takoyaki): recognising them leaves nutrients unknown.
- Generic records are single representative foods (e.g. "Sandwich, NFS", "Burrito, NFS", milk 2 % as "Milk"); the user should pick the closest variant in search.
- Recognition confidence is not calibrated; fusion weights and thresholds are untuned. Everyday-foods accuracy on mixed plates is lower than on single foods (single-label classifier; multi-food is 1D-B).
- Both models together are ~164 MB on the device and two sessions in memory; older phones may only manage one (reported in Settings).
- Earlier limitations remain: English/US labels only for OCR, unencrypted backups, Food-101 training-data licence caveat for the dishes model.

## Deferred

- Multi-food segmentation, portion estimation and combined meal logging (1D-B).
- Tuning fusion weights / confidence bands from owner testing; temperature calibration.
- A larger vocabulary or a fine-tuned linear probe on SigLIP embeddings (NutriLens-style) if owner testing shows systematic confusions.
