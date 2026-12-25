# Progress
All design audits approved; no implementation performed by this kit.

| Phase | Status |
|---|---|
| 00-preparation | Approved |
| 01-design-foundation | Approved — merged to main (d1120b4), deployed (Pages run 50214089351 succeeded) |
| 02-today | Approved — merged to main (09c7873), deployed (Pages run 50215163844 succeeded) |
| 03-scan-meal-review | Approved — merged to main (ade6a42), deployed (Pages run 50216636995 succeeded) |
| 04-journal | Visually approved — merged to main (0d7274e), deployed (Pages run 50218583706 succeeded); owner stress testing and real-device testing ongoing |
| 05-nutrition | Visually approved — merged to main (a53601e), deployed (Pages run 50219914683 succeeded); owner stress testing and real-device testing ongoing |
| 06-insights | Provisionally approved — merged to main (c0533fe), deployed (Pages run 50222769961 succeeded); owner stress testing and real-device testing ongoing |
| 07-activity-fueling | Complete — merged and deployed; owner stress testing ongoing |
| 08-competition | Complete — merged to main (38c1933), deployed (Pages run 50233587796 succeeded); awaiting owner review |
| 09-settings-supporting | Complete — merged to main (072e89c), deployed (Pages run 50234510863 succeeded); awaiting owner review |
| 10-release-readiness | Automated validation complete — merged to main (bf73416), deployed (Pages run 50235393963 succeeded); owner stress testing and physical-device testing outstanding |
| 11-supplements | Complete — 11A–11D deployed (87a02dc, Pages run 50332631738); 11E audit corrections merged; 11F scanning reliability (see below); owner verification items outstanding |

Next: owner review of 11E and the outstanding verification items.

For each phase record commit (if authorized), changed files, checks actually run/results, blockers, owner review and next phase. Do not mark approved until owner confirms.

## 00-preparation

- **Baseline:** branch `claude/peaceful-keller-2wsuad`, fast-forwarded to `main` @ `54889ac` (overhaul kit added on top of `f08fd3c`, the 1I-A visual overhaul merge, PR #14). The working tree was clean before the changes.
- **Instructions:** there was no `CLAUDE.md`, so one was created with the permanent rules from `CLAUDE.overhaul.md` and links to the existing conventions in `docs/HANDOFF.md`, `docs/ARCHITECTURE.md` and the science docs, which were left as they are. `CLAUDE.overhaul.md` was kept unchanged; `CLAUDE.md` supersedes it.
- **Test commands:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Last recorded baseline (HANDOFF 1I-A): 422 tests passed; lint, typecheck and build clean, apart from the existing large-chunk warning for the food catalogue. Not re-run in this phase.
- **Design system paths (all exist):** `src/styles/themes.ts`, `src/styles/tokens.css`, `src/styles/global.css`, `src/app/useAppearance.ts`, `src/ui/art/` (`floral.tsx`, `alpine.tsx`, `index.tsx`).
- **Reference location:** `reference/<archive>/` at the repo root; per-image paths are in `ARTWORK_MAP.md`. The 11 original PNGs from Journal, Fueling, Alpine Competition Fueling Plan and Supporting are committed unmodified, with owner approval. `.gitignore` was narrowed to re-include only those folders' `*.png`; ZIPs, secrets, exports and other reference material stay ignored. Not deployed: the folder is outside `public/` and the build.
- **Privacy check:** all 11 images were viewed. They show placeholder data only (for example, opponents "R. Carter" and "M. Hayes", and invented weights and records), with no real personal information. Each embedded C2PA manifest holds only generator, signing-certificate and timestamp data.
- **Known issues carried in (from HANDOFF 1I-A and REQUIREMENTS):**
  - Meal Review and Competition were not browser-checked in 1I-A.
  - Legacy Botanical, Golden Hour and Open Air are still in the theme selector. The design system says to hide them, with the mapping Botanical/Golden Hour → Floral and Open Air → Alpine.
  - The shell has a global 560 px width cap.
  - The Activity tab doesn't exist yet.
  - The Competition 14-day selector inconsistency needs to be verified.
  - Artwork is vector, not raster.
- **Changed files:** `CLAUDE.md` (new), `docs/overhaul/PROGRESS.md`.
- **Checks run:** none. These are documentation-only changes; no code was touched.
- **Remaining archives (received later, same procedure):** the nested `Prosper_Remaining_Mocks.zip` matched the four separate uploads byte for byte. Meal Review, Nutrition and Insights were committed: 6 original PNGs, with placeholder data only and the same C2PA generator and signing record. The 2 Today PNGs stay local and git-ignored because both show the greeting "Good Morning, Jessica". The owner must confirm the name is a placeholder before they are committed; they are used locally as the reference for 01.
- **Owner review:** approved. Owner will add the original mock references to the repository; `ARTWORK_MAP.md` gets their repository-relative paths once they're available.

## 01-design-foundation

- **Themes:**
  - **Floral light:** controls are now olive (`#56632f`), with dusty rose as the secondary accent and active navigation, and antique gold as the accent.
  - **Floral dark:** retuned to botanical twilight (green charcoal, ivory text, sage controls), using the suggested values from DESIGN_SYSTEM.md.
  - **Alpine dark:** retuned to blue hour with the suggested values. Alpine light is unchanged.
  - **Contrast:** all of these pass the existing WCAG AA test pairs.
- **Default and legacy themes:**
  - Floral is the default for new installations, including the static CSS fallback and pre-paint.
  - Botanical, Golden Hour and Open Air are marked `legacy`. They're hidden from the picker unless they're the current choice (then shown as "Retired"); they still apply, and backups still restore them.
  - Proposed safe mapping (`LEGACY_THEME_MAP`): Botanical → Floral, Golden Hour → Floral, Open Air → Alpine. It is documented only; nothing switches automatically.
  - **Behaviour change to review:** an existing install that never explicitly chose a theme had the implicit Botanical default, and now opens in Floral.
- **Appearance:**
  - Theme, view and System/Light/Dark stay independent and persistent.
  - Pre-paint now also sets the resolved `data-mode` and defaults to Floral; this was verified with the app bundle blocked.
- **Navigation:**
  - The tabs are now Today · Journal · Scan (raised, centre) · Nutrition · Activity.
  - Settings opens from a profile button in the header, next to the Visual/Data switch.
  - Insights stays reachable from Today and Nutrition.
  - Activity has the sub-tabs Fueling (default), Schedule and Competition: `/activity`, `/activity/schedule`, `/activity/competition`, `/activity/competition/:id`.
  - The old `/nutrition/fueling…` addresses redirect, keeping their query strings.
  - The Competition tab shows the existing competitions list; the full landing page is 08.
  - The camera page (`/scan`) shows no header controls.
- **Shared primitives:**
  - `SubTabs` (`src/ui/SubTabs.tsx`)
  - `ArtBanner` (`src/ui/art/index.tsx`)
  - `ActivityTabs` and `CompetitionsCard` (`src/features/fueling/ActivityTabs.tsx`)
  - Profile button and header layout
  - Nav, home, apple, activity and profile icons
- **Artwork strategy:**
  - Each art pack now supplies a header band and a foot scene per appearance.
  - The bands are raster crops of clean mock regions, listed in `ARTWORK_MAP.md`. The pack falls back to the tinted SVG where no mock exists (Floral dark).
  - CSS picks the appearance from `data-mode`.
  - Data view reduces the art and hides the foot scene.
- **Responsive layout:** the content column is 560 px on phones and 720 px on tablets. Data view at ≥1100 px uses a 1080 px two-column dashboard in which headers, navigation rows, forms and dialogs span both columns.
- **Changed files:**
  - `index.html`, `vite.config.ts` (precaches WebP)
  - `src/app/App.tsx`, `AppShell.tsx`, `useAppearance.ts`
  - `src/styles/themes.ts`, `tokens.css`, `global.css`, `themes.test.ts`
  - `src/data/settingsRepository.ts`, `everyday.test.ts`
  - `src/ui/art/index.tsx`, `src/ui/icons.tsx`, `src/ui/SubTabs.tsx` (new), `src/assets/art/*.webp` (new)
  - `src/features/fueling/ActivityTabs.tsx` (new), `FuelingPage.tsx`, `SchedulePage.tsx`, `CompetitionPage.tsx`, `SessionRow.tsx`, `FuelingTodayCard.tsx`
  - `src/features/nutrition/NutritionPage.tsx`, `shared.tsx` (link paths only)
  - `src/features/settings/AppearanceSettings.tsx`
  - `docs/overhaul/ARTWORK_MAP.md`, this file
- **Checks run:**
  - `npm run lint`: clean.
  - `npm run typecheck`: clean.
  - `vitest run src/styles src/data`: 61 passed. These are the theme and contrast tests, settings, and backup.
  - `npm run build`: clean, with the existing large-chunk warning.
  - Playwright on the built app (no data seeded):
    - 8 routes × 8 combinations (Floral/Alpine × light/dark × Visual/Data) at 390 px: no horizontal overflow, no page or console errors, correct `data-palette`, `data-art`, `data-mode` and `data-view`.
    - Pre-paint with the app JS blocked, for both a stored Alpine/dark/Data setting and a fresh install.
    - Redirects, the profile button, and the legacy theme picker.
    - 820 px Visual and 1280 px Data.
  - Visual review of the screenshots.
  - Full regression not run (reserved for 10).
- **Not verified / known issues:**
  - Not checked on a real phone, or with seeded journal or activity data.
  - Meal Review lives on `/scan`, so it currently has no view switch; 03 restores it there.
  - At 360 px the Today greeting wraps to two lines.
  - The 594-px-wide band crops look soft on very wide screens.
  - The Alpine SVG pack (`src/ui/art/alpine.tsx`) is now unused; it is kept, not deleted.
  - The Today mocks are still local only, pending the owner's confirmation about the "Jessica" greeting. *(Resolved: see the owner decisions below.)*
- **Owner review:** technical implementation accepted; visual review pending. Do not start 02 until the visual review is approved.
- **Owner decisions (accepted):**
  - Explicitly chosen legacy themes are preserved.
  - Floral is the new default.
  - The two-line greeting at 360 px is fine.
  - The Floral dark SVG artwork fallback stays for now.
  - The Meal Review view switch is deferred to 03.
  - Artwork softness on wide screens is deferred to 10.
- **Today references:** the committed copies (`… (generic greeting).png`) replace "Good Morning, Jessica" with "Good Morning"; nothing else is altered. The originals are not committed.

## 02-today
Changed: `src/features/today/TodayPage.tsx` (rewritten), `src/features/today/TodayParts.tsx` (new: QuickActions, Log/Water sheets, GlanceCard, MealsSummary, NutrientHighlights, SevenDayTrend), `src/features/fueling/useTodayActivity.ts` (new, hook extracted unchanged from FuelingTodayCard), `src/features/fueling/FuelingTodayCard.tsx`, `src/ui/Sheet.tsx` (new modal dialog), `src/ui/icons.tsx`, `src/styles/global.css` (Overhaul 02 section).
- Visual: greeting, four quick actions (Log food sheet, Scan, Water sheet, Insights), glance card (recorded fluids/protein totals in decorative rings, no targets), coach ideas, logged-occasion meal summary with Edit entries disclosure, today's activity, themed coach banner.
- Data: recorded totals, macronutrient split, focus-nutrient highlights (meters only where `referenceFor` is available), 7-day trend with coverage note, full entry list, activity, coach ideas; two columns at ≥1100 px.
- All values come from existing engines (`summarize`, `analyzeDay`, `macroShare`, `usePeriod`, `referenceFor`, `focusKeys`, coach and fueling guidance). No scientific logic changed. Unfinished-meal recovery kept at top.
Checks run: `tsc -b` clean; `npm run lint` clean; `npm run build` clean; Playwright on `vite preview` with seeded IndexedDB — Floral/Alpine × light/dark × Visual/Data at 390, 820 and 1280 px plus empty day: no horizontal overflow, 0 console errors; water sheet custom amount saved and closed; Escape closes log sheet. Vitest not rerun (no domain/data changes).
Known limitations: mock food photos not used (no permanent photo storage); trend has no reference line; rings carry no targets by design; not checked on a physical device.

## 03-scan-meal-review
Changed: `src/features/scan/MealReview.tsx` (new: Visual/Data review), `MealReviewPage.tsx` (new route `/scan/review`), `mealPhoto.ts` (new: in-memory photo), `MealBuilder.tsx` (old review removed, re-exported), `ScanPage.tsx`, `useScanner.ts` (`active` flag), `useMealDraft.ts`, `src/domain/meal.ts` (`scaleMeal`, `stepQuantity`), `src/data/meal.test.ts`, `src/features/journal/MealEditor.tsx` (Resume → review), `src/app/App.tsx`, `src/ui/icons.tsx`, `src/styles/global.css` (Overhaul 03 section).
- Scan stays camera-first with no view toggle. Meal review moved to `/scan/review`: the scanner unmounts there, which releases the camera, and the Visual/Data toggle comes back. The camera is also released while plate analysis or a confirmation/manual form is open, and it restarts when that closes. The existing visibility handling is unchanged.
- Visual review follows the mocks: Scan · Review · Add item tabs, the plate photo if one was taken, a meal details list (tap to edit, quick ½–2× chips), large recorded totals, a whole-meal adjuster (−/+ and slider), and actions. Data review: compact totals including fiber, per-item kcal/P/C/F with −/+ steppers, an expandable table of all recorded nutrients with item coverage, and two columns at ≥1100 px.
- Whole-meal multiplier: `scaleMeal` multiplies each item's own quantity, so nutrients rescale through the existing portion logic. Individual edits keep their proportions, and suggested portions stay marked as suggested.
- The actions are distinct. Log meal writes entries (the existing atomic, idempotent `saveMeal`). Save meal creates a reusable template, and a repeat tap updates it rather than adding a copy. Favorite foods adds each item to favorites once. Finish later keeps the persisted draft, which shows as Unfinished meal on Today. Discard asks for confirmation. Only Log writes journal entries.
- Plate photo: a downscaled copy is kept as an in-memory object URL for the review only. It is released on log or discard and is never written to IndexedDB, backups or the network; after a reload the draft is recovered without it. The mock's "Key nutrients/Meal insight" tiles were not implemented because their claims are unsupported. A factual totals/coverage note is shown instead.
- Recognition, barcode, OCR, plate analysis, corrections, duplicate checks and persistence code are unchanged apart from the camera `active` flag.
Checks run: `tsc -b` clean; `npm run lint` clean; `npm run build` clean; `vitest src/data` 58 passed (includes new scaleMeal/stepQuantity tests). Playwright with a fake camera and a seeded draft, Floral/Alpine × light/dark × Visual/Data at 390 px plus Data 1280 and Visual 820: no overflow, toggle present, 0 console errors. The run also confirmed:
- ×1.25 scaled energy from 471 to 589 kcal and the stored quantities.
- A Data item step updated the totals.
- Save meal ×2 produced 1 template, and Favorite ×2 produced 4 favorites with no duplicates.
- A double-tapped Log wrote 4 entries, cleared the draft and returned to Today.
- Camera live tracks were 1 → 0 (manual form) → 1 (cancel) → 0 (review route).
Not exercised: plate analysis end-to-end (models not downloaded in this environment) and physical devices. After logging, the review returns to Today because the origin before Scan isn't tracked.

## 04-journal
Changed:
- `src/features/journal/JournalPage.tsx` (Entries, rewritten).
- New: `JournalParts.tsx`, `JournalCalendar.tsx`, `JournalSaved.tsx`, `NutrientCoverage.tsx` (shared with Meal Review).
- `DayEntries.tsx` (filter, openMeals); `src/ui/EntryList.tsx` (openMeals).
- `src/features/today/TodayParts.tsx` (LogSheet exported, optional `consumedAt`); `QuickLog.tsx` (`sections` layout).
- `src/features/scan/MealReview.tsx` (uses NutrientCoverage).
- `src/data/journalRepository.ts` (`searchEntries`, read-only) and its test.
- `src/app/App.tsx` (`/journal/calendar`, `/journal/saved`); `src/styles/global.css` (Overhaul 04 section).

What it does:
- **Entries.** A date pill (prev/next, picker, Today) and historical search across all entries (name or note, newest 50; a result opens its day). The New entry sheet reuses the shared entry form, favorites, saved meals and recent foods; on a past day it defaults to midday that day.
  - Visual: illustrated banner, a timeline of expandable occasion groups, a hydration row and a notes row. Each group reuses `DayEntries`, so edit, delete/undo, re-log and save-as-meal are unchanged. The hydration total comes from `summarize`, so each drink counts once. A factual "Day takeaway" lists counts, the time span, recorded energy/protein/fluids and incomplete totals.
  - Data: recorded totals and MacroShare (only when complete), a chronological list and a nutrient coverage table.
- **Calendar.** Month navigation in the address (`?month=`, `?day=`). Indicators come only from actual journal entries (meal groups or entries) and from schedule occurrences that are not cancelled and not rest; they show only when exercise context is on. Visual uses dots and diamonds; Data uses counts. The selected-day panel opens that day or the Schedule.
- **Saved.** Favorites, saved meals (log via Meal Review, edit, delete) and recent foods. Picking a food opens the entry form, so nothing is logged until it is confirmed.

Not implemented from the mocks (deferred or unsupported): Energy/Mood/Reflection rows, Trends/Notes tabs (trends live in Nutrition and Insights), meal photos, % bars against targets and evaluative summaries.

Checks run:
- `tsc -b`, `npm run lint` and `npm run build`: all clean.
- `vitest src/data`: 59 passed, including a new historical-search test.
- Playwright with seeded data: Entries, Calendar and Saved × Floral/Alpine × light/dark × Visual/Data at 390 px, plus 1280 px. All 30 views show no overflow and 0 console errors. The run also confirmed:
  - Delete then undo: 11 → 10 → 11 entries.
  - An edit was saved with the count unchanged.
  - Search "oatmeal" opened `?date=` for that day; the previous-day button moved back one day.
  - New entry on a past day defaulted to `…T12:00` that day.
  - Opening a favorite and a saved meal wrote no entries; Log meal then wrote 2, and templates were unchanged.
  - Selecting a calendar day with a session showed it.
- Not checked on physical devices.

## 05-nutrition
Changed:
- `src/features/nutrition/NutritionPage.tsx` (rewritten: shell, Visual and Data overviews).
- New: `NutritionTabs.tsx` (Macros, Micros, Trends, Food sources); `NutrientRows.tsx` (rows moved unchanged apart from `valueFor`).
- `period.ts` (`valueFor`: day total or average over days with data); `shared.tsx` (`DailyChart` optional `onPick` drill-through).
- `src/domain/nutritionAnalysis.ts` (`rangeEnding`, `previousRange`, `compareStat`) and its tests.
- `src/features/today/TodayParts.tsx` (trend link to `/nutrition/trends`); `src/app/App.tsx` (four routes); `src/styles/global.css` (Overhaul 05 section).

What it does:
- **Sub-tabs.** Overview · Macros · Micros · Trends · Food sources, in both views. Day/week/month and date stay in the address across tabs. Nutrient detail, report/export and sources pages are unchanged and linked from every overview.
- **Visual overview.**
  - Recorded energy (decorative ring, no target).
  - Protein, carbs and fat, hydration and fiber, each with a meter only where a verified, applicable reference exists. Fat and energy show "No applicable reference".
  - A focus-nutrient spotlight, top foods by energy with shares of the recorded total, and coach ideas (today) or a link to Insights.
  - A references card (profile context, how-to-read) plus links.
- **Data overview.** Record coverage, recorded totals or daily averages with references, macro distribution (existing completeness rule), focus rows, a 7-day trend and references.
- **Macros.** Distribution, macro/fluid rows with averages, references and expandable contributors, plus top-3 contributors each for energy/protein/carbs/fat.
- **Micros.** Search, filter (all/vitamins/minerals/focus, with reference, with data) and sort (group/name/% of reference/coverage). Rows expand to coverage, range, chart, contributors, the UL note and detail links.
- **Trends.** 7/30/90 days ending on a chosen date, or a custom range; nutrient chips plus other nutrients; the reference line where applicable; average over days with data, range, previous equal period and change (only when both periods have data). Unlogged days show as dots and unknown values as flat lines, never zero and never connected. Bars and a day-by-day table open the Journal day.
- **Food sources.** Ranked contributors (existing `topContributors`) with amount, share of the recorded total, entries, days and a Journal link. Entries without a value are disclosed as excluded.

Not implemented from the mocks (unsupported): calorie targets ("of 2,200 kcal"), macro goals, "Intake vs target" and "Nutrients on track" adequacy labels, and food photos.

Checks run:
- `tsc -b`, `npm run lint` and `npm run build`: all clean.
- `vitest src/domain src/data`: 396 passed, including new tests for month/year range boundaries, previous periods, averages over days with data, no comparison against gaps, unknown kept unknown, and contributor totals equal to the period total.
- Playwright with 41 days of seeded data (gaps, partial values, micros): Overview in both themes × light/dark × both views, all Data tabs at 390 px, plus 1280 px. 20 views showed no overflow and 0 console errors. The run also confirmed:
  - Trends 30-day: average 955 kcal over 26 data days, previous period 11 data days, change shown.
  - A bar opens `/journal?date=`.
  - Micros search, filter and %-sort work.
  - Iron sources sum to 100% and the excluded entries are disclosed.
  - Week averages are labelled with their references.
- Not checked on physical devices.

## 06-insights
Changed:
- `src/features/coach/InsightsPage.tsx` rewritten as Insights → Today (Visual and Data).
- New: `InsightsTabs.tsx` (Patterns, Goals, Plan); `InsightsParts.tsx` (shell and sub-tabs, guidance states, icons, food cards, Science & sources, not-enough-data); `CoachControls.tsx` (guidance toggles, interests, pinned nutrients, athletic toggle, hidden/set-aside, shared with Settings → Guidance).
- `CoachSettings.tsx` now reuses `CoachControls` (same controls and behaviour).
- `useCoach.ts` exposes the inputs it already loads (candidates, categories, schedule, planned, saved) for reuse.
- `src/domain/coach/insights.ts`: pure selections (`ideasOf`, `todayFocus`, `foodHighlights`, `recordCalendar`, `coverageOf`, `upcomingSessions`, `loosePlanned`). It adds no rules, values or thresholds.
- `src/data/coachRepository.ts` (`unhideTopic`); `src/data/savedRepository.ts` (`toggleNutrientOfInterest`, which changes only that list of an existing profile).
- `src/app/App.tsx` (three routes under `/nutrition/insights/`); `src/styles/global.css` (Overhaul 06 section).
- Tests in `coach.test.ts` (domain and data).

What it does:
- **Today.** The focus and up to three tiles are the coach's own first suggestions. With none applicable there is no focus and no padding.
  - Visual has a banner, icon tiles that open the full suggestion (why, action, guidance, sources, limitations, Not now / Hide), food idea cards, today's actual session and its first 1G item, a link to Plan and Science & sources.
  - Data has compact focus with recording coverage, the three suggestion cards, more ideas collapsed, activity, not-enough-data reasons, set-aside, and sources expanded.
- **Patterns.** A four-week calendar of recorded food, recorded drinks and scheduled sessions (taps open the Journal day), with coverage. It also shows variety, frequently recorded foods, meal timing (with entry counts by meal), drink recording and recording around sessions, each with its existing sufficiency check and reason.
  - Nutrient observations are the existing age-gated pattern suggestions, with an explicit note when numerical comparisons are off (under 19, no age, unsupported situation).
  - Data uses a compact observation table.
- **Goals.** Interests (profile goals or own choice), pinned nutrients, guidance on/off, Today count, pause/resume, athletic ideas, and hidden topics (restored one at a time) plus dismissed ideas. There are no targets, scores or streaks.
- **Plan.**
  - Actual scheduled sessions in the next 7 days, with their planned items tagged "Planned" and the first before-session 1G item (expandable in Data).
  - Session suggestions from the coach.
  - Portable ideas: the existing `portable` ranking, screened for restrictions, only with athletic coaching and an upcoming session.
  - Other planned meals, saved meals and favorites, familiar foods, and food inspiration.
  - Says plainly that plans aren't entries. Logging stays in Journal → Saved and Activity.
- Disabled guidance shows a turn-on card (Goals still works); paused shows a Resume note. Nothing is recorded as "shown" from Insights (unchanged).

Not implemented from the mocks (unsupported or deferred): calorie/macro "Today's Plan" targets, nutrient "Consistent/Increasing" trend labels, fluid amounts ("Aim for 80 oz"), "In season" produce (no reliable source), food photography (category icons instead), a day picker for future days (no future insights), and the "Support energy, performance and recovery" fixed copy.

Checks run:
- `tsc -b`, `npm run lint` and `npm run build`: all clean.
- `vitest src/domain src/data`: 403 passed. New tests cover:
  - Focus and tiles follow coach order (max 3, no patterns), and nothing is invented when guidance is off.
  - Teen and unknown-age profiles get no numerical comparison.
  - Food ideas respect dairy restrictions and never repeat.
  - The record calendar treats water as a drink, not food, and leaves out cancelled sessions.
  - Upcoming sessions are actual ones, with plans kept separate.
  - Pin/unpin persistence (no profile → no change) and unhiding one topic.
- Playwright, seeded with 30 days (gaps), a recurring schedule, a competition, planned items, favorites and dairy restrictions:
  - All four tabs in Floral/Alpine × light/dark × Visual/Data at 390 px, plus 1280 px: no overflow and 0 console errors.
  - Functional: tile opens its card; Not now → Set aside → Restore; pin persists after reload; pause/resume; disabled and re-enabled; calendar tap opens the Journal day; no dairy in any idea.
  - Empty, teen, no-age and disabled states reviewed.
- Not checked on physical devices.

## 07-activity-fueling
Changed:
- `FuelingPage.tsx` rewritten (Visual and Data).
- `Timeline.tsx` reworked: explicit statuses, plan edit/log/remove, entry edit, Visual and Data styles.
- New `PlanParts.tsx`: `PlannedForm`, moved from `QuickFuel.tsx`, now with sources, notes and edit; `LogPlanned` confirm-to-log.
- `SchedulePage.tsx` adds a calendar: Visual week cards; Data week/month table with sport/type/status filters.
- New `domain/athletic/activityDay.ts` (day kind, week, month and filters) with tests.
- `PlannedItem` gains optional `source` and `logged`. Backup validation accepts both and rejects malformed values; there is no schema migration.
- `athleticRepository.ts` adds `logPlannedEntry`, `logPlannedMeal` and `isPlannedLogged`. `savePlanned` keeps the logged state on edit.
- Also: `CompetitionPage.tsx` (import only), `NutritionPage.tsx` (`Metric` exported), `global.css` (Overhaul 07 section).

What it does:
- **Fueling Visual.**
  - A day banner from the actual schedule: Competition day, Activity day, Rest day only when a rest day is scheduled, or neutral "No activity scheduled".
  - Session cards with existing Done/Cancel/Move/Edit, plus up next.
  - Timeline with icons.
  - Drinks recorded with the applicable reference via the Nutrition `Metric`.
  - Per-phase focus from existing 1G guidance, and session context cards.
  - Quick log, a Fueling guide (`dailyGuidance`), and Customize plan / Fueling guide / Science & sources shortcuts.
- **Fueling Data.**
  - Sessions table (time, sport, type, duration, intensity, status, estimated).
  - Recorded carbohydrate, protein and fluids, with coverage.
  - Before/during/after breakdown per session (existing `windowIntake`).
  - Compact timeline, guidance, and limitations expanded.
- **Timeline statuses:** Scheduled/Completed/Cancelled, Estimated time, Recorded, Planned, Untimed and Logged.
- **Plans and logging.**
  - Plans can be picked from favorites, saved meals, familiar (recent) foods or food search, with an optional time or session anchor and notes.
  - "Log as eaten…" opens the shared entry form, or Meal Review for saved meals, at the actual time (now, editable), never the planned time.
  - Each plan logs at most once: a deterministic entry or meal id plus a transaction check. A plan is never auto-marked by time. Deleting the logged entry makes the plan plain again.
- **Schedule.** Week/month navigation and filters. Selecting a day or session opens its fueling day. Existing create/edit, one/this-and-later/all scopes, skip, cancel and delete are unchanged. Competition is unchanged (Assignment 08).

Not implemented from the mocks (unsupported or deferred): hydration goal ("64 / 80 oz"), fixed meal-phase copy and food photos, Training/Rest/Competition/Travel day selector (the day type comes from the schedule; travel deferred), and plan focus slogans.

Checks run:
- `tsc -b`, `npm run lint` and `npm run build`: all clean.
- `vitest src/domain src/data`: 411 passed. New tests cover:
  - Day kind (rest only when scheduled), cancelled sessions and local-date boundaries.
  - Week/month boundaries and filters.
  - Plans are never logged by time, log once at the confirmed time, keep their logged state on edit, and revert when the entry is deleted.
  - A saved meal logs once.
  - Backup round-trip and rejection.
  - Existing recurring-edit tests still pass.
- Playwright, short pass (owner asked to limit), with a recurring practice, an anchored plan, an untimed plan, a recorded entry and a teen athlete profile:
  - Fueling and Schedule in Floral light Visual, Alpine dark Visual and Floral dark Data at 390 px, plus Alpine light Data at 1280 px: no overflow and 0 console errors.
  - Log planned → exactly one new entry and a Logged badge; adding a plan with notes; month view and status filter; the recurring edit scope choices are present.
  - One Data-timeline layout bug found and fixed.
- Not checked: detailed visual review across all eight combinations (owner), physical devices.

## Fix — profile after turning off athlete (competition) mode
- Root causes:
  - `saveProfile` rewrote the separate `showActivityContext` setting on every profile save.
  - Unticking athlete mode dropped the exercise context it had implied, hiding the activity fields and Fueling on reload.
- Fixes:
  - `showActivityContext` now follows athlete mode only when athlete mode changes.
  - Unticking athlete mode keeps exercise context on (it can still be turned off explicitly).
- Changed: `src/data/savedRepository.ts`, `src/features/settings/ProfileSettings.tsx`, plus a regression test in `src/data/everyday.test.ts`.
- Checks: `everyday.test.ts` 15 passed; `tsc -b` clean.
- Not reproduced in the browser; the owner should confirm on device.


## Fix — independent audit items
Completed (verified against code, each with a regression test in `src/data/athletic.test.ts`):
1. `rememberPortions` (secondary write used by journal, meal and planned logging) no longer fails a successful journal write; errors are logged.
2. `changeFrom` moves planned-fueling anchors from the change date onward to the new plan. `deletePlan` removes only the stale anchors; the food plans (same date) and journal records are kept, and those plans become untimed.
3. `undoDelete` restores only entries that are still missing, in a transaction, so newer records with the same id are never overwritten. On failure the deleted entries are kept so Undo can be retried.
4. `logPlannedMeal` writes the meal entries and the plan's logged state in one transaction, and stays idempotent through the deterministic meal id.

Checks: `vitest src/data` 67 passed; `tsc -b` clean.

Remaining: none of the four listed items. An orphaned plan now shows as untimed on its date; the owner may prefer it to keep the derived time (not changed).


## Audit fixes — Phase A (BUG-01, BUG-04)
- **BUG-01:** `logPlannedMeal` now runs one primary transaction over `plannedFueling`, `journalEntries` and `mealDrafts` only (journal rows plus the plan's logged state). Remembered portions are written after it commits. `saveMeal` is split into `writeMealRows` (transactional part) plus a post-commit `rememberPortions`; meal editing behaviour is unchanged.
- **BUG-04:** the regression test now uses a single undoable three-item meal deletion, re-creates one entry with the same id and newer data, and checks Undo restores only the two missing ones. A failed undo stays retryable (and gets a fresh 10 s window), but never replaces a newer pending undo.
- Tests (`src/data/athletic.test.ts`): primary-failure rollback (no entries, plan not logged), portion-memory failure cannot fail a planned meal log, retryable failed undo, older failed undo vs newer pending undo.
- Changed: `src/data/mealRepository.ts`, `src/data/athleticRepository.ts`, `src/data/undo.ts`, `src/data/athletic.test.ts`.

## 08-competition
Changed:
- `CompetitionPage.tsx` rewritten: landing (`CompetitionsPage`, moved here from `ActivityTabs.tsx`) and day detail, both with Visual and Data layouts.
- New `domain/athletic/competition.ts` (+ tests): phase (upcoming/current/past), grouping, all competition days, day choice, events on a day, intervals between active events, the day's competition plans.
- `athleticRepository.ts`: `deleteCompetition` is one transaction (BUG-08); plan removal shared through `removePlans`.
- `SessionRow.tsx`: −30/−15/+15/+30 shifts (custom time via Move, as before).
- `FuelingPage.tsx`: `DataIntake` (now with optional energy) and `AboutFueling` exported; `#fueling-guide` scrolls to the guide.
- New `lib/returnTo.ts` (+ tests): validated `?from=` so Scan and Meal Review return to the competition day after logging. `ScanPage.tsx`, `MealReviewPage.tsx`, `QuickFuel.tsx` use it.
- `ActivityTabs.tsx` (short list ordered current/upcoming first, link to all), `App.tsx` (import), `ui/icons.tsx` (trophy, calendar), `global.css` (Overhaul 08 section).

What it does:
- **Landing.** Visual: banner with New competition, then Happening now / Upcoming / Past cards (event counts), with empty states. Data: one table (name, sport, dates, days, events, status).
- **Day detail.** Day selector (‹ › plus "Day N of M · date", `?day=` in the address so return navigation keeps the day). Visual: banner, four tiles (next event, day N of M, planned items with logged count, fluids recorded or "Nothing recorded"), competition timeline, events with statuses, intervals, overlap warnings and quick shifts, session context guidance. Data: schedule table (start, est., duration, interval since previous, status), recorded energy/carbohydrate/protein/fluids with per-event phases, timeline, events, guidance, and an all-days record table (actual records only; "Nothing recorded" ≠ nothing eaten).
- Quick log (food, water, favorites, saved meals) only on the day itself; other days say why. Notes shown. Themed delete confirmation that states the journal is kept.
- **14-day limitation confirmed and fixed:** the detail page stopped at 14 days while the editor and backups allow any range. Every day is now reachable.
- **Event-time changes:** anchored plans follow the event (existing association behaviour); plans with their own clock time are never moved. Stated on the page. Verified in the browser (anchored 9:30 → 9:45, own-time 1:00 PM unchanged).
- **BUG-08:** competition, its events, their overrides and manual links, its plans, and stale anchors of other plans are removed in one transaction. Journal entries, other sessions and other plans are kept.

Not implemented from the mocks (out of scope or unsupported): weight/weigh-in, readiness/"Ready" status, fueling-goal percentage and calorie/protein/water targets, performance scores, match results/opponents/scores, checklist, meet prep, travel, food photos and fixed phase slogans.

Checks run:
- `tsc -b`, `npm run lint`, `npm run build`: clean (existing large-chunk warning only).
- `npm test`: 29 files, 460 tests passed (new: competition helpers, return path, BUG-01/04/08 tests).
- Playwright (preview build), seeded with a 3-day competition (estimated, overlapping and cancelled-free events, an anchored and an own-time plan), a 21-day competition and a past one: landing and detail in Floral/Alpine × light/dark × Visual/Data at 390 px, plus Data landing at 1280 px. One overflow (day selector) found and fixed; then no overflow and 0 console errors. Functional: all 21 days selectable; +15 shift moves only the anchored plan; quick water updates the fluids tile; delete via themed sheet keeps the journal entry and the unrelated competitions.
- Not checked: physical devices; detailed visual review (owner).

Audit status: BUG-01, BUG-04, BUG-08 resolved. BUG-06, BUG-07 → Assignment 09. BUG-09 deferred (no measured performance problem).


## 09-settings-supporting
Changed:
- `SettingsPage.tsx` rewritten as a compact landing: profile header (Visual art banner / Data summary list), Appearance, Food logging (entry method, measurements, water shortcuts, training-context preference always visible), Guidance and activity status rows, rows to Recognition / Data & Privacy / Sources, App updates. Shared `SettingsSubpage` frame.
- New routes: `/settings/profile` (`ProfilePage` in `ProfileSettings.tsx`), `/settings/recognition` (`RecognitionPage`), `/settings/data` (new `DataPrivacy.tsx`). Existing `/settings`, `/settings/sources`, `/settings/guidance` unchanged.
- `AppearanceSettings.tsx`: segmented System/Light/Dark; text states theme, appearance and view are independent. Legacy themes still listed only while chosen (unchanged).
- New `ui/useConfirm.tsx`: themed confirmation sheet. Replaces every `window.confirm` (settings, profile, recognition, guidance history, unfinished meal, saved meal delete, Meal Review discard, session delete, plan remove).
- Removed: app version, build id, "Nourish your potential" tagline, creator credit and open-source licence link (About card). `THIRD_PARTY_LICENSES.md` now ships with the build as `third-party-licenses.txt` (previously only linked on GitHub). Recognition no longer prints model licences in the UI. Scientific attribution and source registry version kept.
- `SourcesPage.tsx`: verification vs software testing vs professional review shown as a visible three-item list.
- Data & Privacy: storage limitations stated (browser storage can be cleared; not shared between browsers/devices; backups unencrypted), backup preview lists entries, products, favorites/saved meals, sessions/competitions and plans before Merge/Replace.
- **BUG-06:** `saveProfile` writes the profile and the athlete-mode-linked logging preference in one `settings` transaction (rollback test).
- **BUG-07:** `useLoadedSettings` distinguishes loading from absent; the profile form starts only after load, keeps its own snapshot (no longer keyed on the stored timestamp), and `saveProfile(next, base)` applies only fields changed in the form over the latest stored profile (`applyProfileEdits`, tested). Athlete mode off keeps personal data, exercise context and other preferences (tested).
- Also: `vite.config.ts`, `data/useSettings.ts`, `domain/profile.ts`, `data/savedRepository.ts`, `everyday.test.ts`, `global.css` (Overhaul 09 section), plus the confirm call sites listed above.

Checks run:
- `tsc -b`, `npm run lint`, `npm run build`: clean. `npm test`: 29 files, 463 passed.
- Playwright (preview build): landing, profile, data, recognition, sources in all 8 theme/appearance/view combinations at 390 px: no overflow, 0 console errors. Workflow: set metric/multiple/dark → create profile (teen, athlete, sport, restriction) → athlete off → toggle training context → reload: profile, exercise context, sports, restrictions and all preferences intact; form prefilled after reload; unsaved name edit survives a concurrent stored change, and saving keeps the concurrently pinned nutrient; themed Clear-profile Cancel keeps profile; no branding/version text; licence file served (200).
- Not checked: physical devices; recognition download/repair (models not fetched in this environment); owner visual review.

Not implemented from the mock: "About & Updates" page with version (removed by requirement), a duplicate Athletic Fueling toggle on the landing (status row links to the profile switch instead: no duplicate toggles).

Audit status: BUG-06, BUG-07 resolved. Outstanding: none confirmed. BUG-09 deferred.


## 10-release-readiness
Changed:
- `NutritionTabs.tsx`: trend comparison now marks the previous period's average with "≥" when it is partial (as the current one already did), labels a change computed from partial data "Partial data · approximate", and states partial days for both periods.
- New `src/data/integration.test.ts`: representative data from every feature (profile, preferences, guidance settings, journal, water, favorite, saved meal, meal, recurring and overlapping sessions, override, competition with anchored plan, logged single and meal plans, manual link) → backup → replace on a fresh device gives identical tables; merge adds nothing twice; a failed replace leaves every table unchanged; recorded totals count each entry once (plans and overlapping sessions add nothing).

Full regression (final, this commit): `npm run lint` clean; `npm run typecheck` clean; `npm test` 30 files, 466 passed; `npm run build` clean (existing large-chunk warning for the food catalogue only). CI additionally runs `npm run fetch-model` before build (not run here).

Browser validation (Playwright on the preview build, Chromium, representative backup restored through Data & Privacy → Replace with the themed confirmation):
- 24 routes (Today, Journal ×3, Nutrition ×8 incl. nutrient detail and report, Insights ×4, Activity ×3 incl. a competition day, Settings ×4, Meal Review) in all 8 theme × appearance × view combinations at 390 px, plus 2 combinations each at 820 px and 1280 px: 288 page loads, combinations confirmed applied, no horizontal overflow, 0 console errors.
- Old addresses redirect: `/nutrition/fueling`, `/nutrition/fueling/schedule?…` (query kept), `/nutrition/fueling/competition/:id`; unknown → Today.
- Keyboard: Tab reaches the bottom navigation and Settings rows.
- Offline: after the service worker was ready, offline reloads of Journal (with entries) and Competition rendered from local data.
- Trends: missing days drawn as "not logged" dots and logged-but-unknown as flat markers, with partial (hatched/"≥") values; never zero bars.
- Earlier in this session (08/09): competition shifts and plan anchoring, quick water, competition deletion keeping the journal, profile persistence across athlete-mode changes and reloads, stale-form protection.

Integration workflows — status:
1. Profile persistence — automated (unit + browser). Owner confirmation on device outstanding.
2. Food recognition and logging — NOT verified end to end here: no camera or recognition models in this environment. Duplicate prevention, draft persistence, saved meals and favorites are covered by existing unit tests only. Camera release/resume, barcode, label OCR and plate flows need owner/device testing.
3. Journal and Nutrition — consistency of totals, missing ≠ zero, partial coverage: unit tests plus browser trends check. Insights/Fueling totals share the same analysis code (not separately re-tested in browser).
4. Activity and Competition — recurring edits, anchors, planned logging, undo, deletion: unit tests; competition flows browser-checked.
5. Backup and restore — integration tests (round-trip, v3/1A formats, merge, failed replace) and one UI restore.
6. Navigation — redirects verified; Scan/Meal Review return to the competition day via `?from=` (unit-tested helper; not exercised with a real capture).
7. PWA/offline — offline reload verified in Chromium; update flow across a real deployment and model download/repair not verified.
8. Responsive/accessibility — overflow and keyboard reachability checked; existing contrast tests pass. No screen-reader pass; no physical phone/tablet.

Remaining confirmed bugs: none known. BUG-09 (historical search performance) deferred: no measured problem.

Owner stress-testing checklist:
- On your phone: scan a single food, a barcode, a nutrition label and a whole plate; leave Scan mid-review and return; confirm the camera light turns off during review.
- Log, edit, delete and undo a multi-item meal; re-log it; check Today, Journal and Nutrition totals agree.
- Create a 2-day competition with estimated event times; nudge an event ±15/30 and confirm only "relative" plans move; log a planned snack and a planned saved meal; delete the competition and confirm the journal entries remain.
- Edit the profile, toggle athlete mode off and on, close and reopen the app: details and preferences unchanged.
- Back up, then restore with Merge on another browser/device; try Replace and confirm the preview counts.
- Install as an app, go offline (airplane mode), reopen and log water; check Settings → App updates after the next deployment.
- Try all eight theme/appearance/view combinations on Today, Nutrition and Competition in daylight and at night.


## 11-supplements
Owner decisions and plan: `assignments/11-supplements.md`. `reference/Supplements/` is **not present**: no owner-supplied ODS PDFs or label photos. FDA sources were reachable and were inspected instead (see `docs/NUTRITION_SCIENCE.md` → Supplements); ODS still returns HTTP 403. All parser and label fixtures in tests are synthetic or taken from FDA's worked examples; none is real-label validation.

Release-blocker check from 01–10: PROGRESS lists no open confirmed bugs (BUG-09 deferred, no measured problem). Not re-audited.

### 11A — data model and manual logging
- Data: `EntryKind` gains `'supplement'` (journal schema v4, no migration); `JournalEntry.supplement` holds the label snapshot (rows with name, amount, unit, form, %DV, nutrient, `declared`/`compound` basis, folic acid) and the source. IndexedDB v6: `products` gains a `kind` index (owner decision: one products table; records without `kind` are food), new `supplementRoutines` and `routineSkips` tables. Backup v5 adds those tables and validates supplement entries and products; v1–v4 files restore unchanged.
- Domain (`domain/supplement.ts`): name→nutrient matching (compound names not matched), form classes, `countIngredient` (as printed / FDA-converted / not counted with a reason), `supplementNutrients` (scaled by amount taken ÷ printed serving), validation. Analysis: supplements count only for nutrients their label lists (others are "not on this label": not zero, not missing); tallies and period stats gain `food`/`supplement` parts; the energy split excludes supplements.
- Separation: food search, recent foods, coach candidates, Fueling quick picks and food barcode lookups never return supplements (`isFoodProduct`, `recentDistinct`); a food barcode scan of a saved supplement returns `status: 'supplement'`; a food lookup never overwrites a saved supplement.
- UI: log sheet (Today, Journal) has Food or drink | Supplement; saved supplements log in one tap with Undo / Log another / Adjust; supplement form with per-row "Adds … / why not added" and a live "Adds to your totals" preview, save-to-my-supplements. Journal: Supplements group, edit, delete (undo), log again; Fueling timeline edits supplements with the supplement form. Settings → Supplements: saved list, edit (future logging only), remove (keeps journal), statement on label data.
- Files: `domain/{journal,supplement,supplementRoutine,summary,nutritionAnalysis,recent,entryDraft,manualEntry,measurement}.ts`, `data/{db,backup,supplementRepository}.ts`, `services/nutrition/{localNutritionDb,NutritionDatabaseService}.ts`, `features/supplements/*`, `features/{journal/{JournalParts,DayEntries},today/TodayParts,fueling/Timeline,settings/{SettingsPage,DataPrivacy},coach/{foodDraft,useCoach}}.tsx`, `ui/{EntryList,icons}.tsx`, `app/App.tsx`, `styles/global.css`, `domain/sources/registry.json` (+2 FDA sources), docs.
- Checks: `tsc -b` and `npm run lint` clean; `vitest src/domain src/data src/services` 480 passed (new `domain/supplement.test.ts` 9, `data/supplement.test.ts` 12: FDA examples, unknown forms, compound weights, combined totals by source, no zero-filling, editing/deletion/undo/re-log, history after product edits, search separation, routine idempotency, failed-transaction rollback, backup v5 round-trip, v4 restore, malformed-data rejection; two version-pin assertions in `athletic.test.ts` updated for v5). `npm run build` clean. Playwright (preview, 390 px, Floral light Visual): manual entry with IU conversion and K without form, quick log + undo, Journal group, Settings list — 0 console errors.

### 11B — Supplement Facts scanning, barcode, saved supplements
- Scan → **Supplement** (`/scan/supplement`, capture task: no view toggle; reached from the Scan mode chips, the log sheet's "Scan Supplement Facts", and a food barcode scan of a saved supplement via `?product=`). Modes: Supplement Facts (default) | Barcode; shutter, gallery, Enter by hand, Type a barcode; saved supplements list below.
- Label reading reuses the existing on-device OCR (`useScanner` gains `acceptLabel` and `barcodeOnly`; food scanning unchanged). `domain/supplementFactsParser.ts` reads serving size and unit, servings per container, rows (amount, unit, "(as …)" form, folic-acid parenthetical, %DV) and other ingredients, with OCR clean-up (meg/mcq/ug → mcg, thousands and decimal commas). The result card lists the rows read; nothing is saved until every row is confirmed in the supplement form.
- Barcode: `lookupSupplementBarcode` finds a saved supplement first (by key or stored barcode), reports a barcode saved as food, and otherwise follows the existing product-lookup consent (Look up once / Always / Scan label) to ask Open Food Facts for **name and brand only** (`fields=product_name,brands`); amounts always come from the label; the lookup saves nothing. A barcode already held by a saved food keeps its food record and the supplement gets its own `sup-…` key.
- Files: `domain/supplementFactsParser{,.test}.ts`, `features/supplements/{SupplementScanPage,SupplementLog}.tsx`, `features/scan/{ScanPage.tsx,useScanner.ts}`, `services/nutrition/localNutritionDb{,.test}.ts`, `data/supplementRepository.ts`, `app/{App,AppShell}.tsx`.
- Checks: `tsc -b`, lint clean; `vitest src/domain src/data src/services src/features` 488 passed (parser 4 tests on **synthetic** text; supplement barcode lookup 4 tests: saved first with no request, food barcode kept, consent off/ask/once and name-and-brand field list, not-found/offline/error). `npm run build` clean. Playwright (preview, fake camera, 390 px): a **synthetic** rendered Supplement Facts image chosen from the gallery was read by the real OCR (3 rows, serving, forms), reviewed and logged; the saved supplement appeared in the quick list; typed barcode → consent card → Scan label. Only console message: Tesseract's own "Estimating resolution" log line. Not done: real-label photos, physical-device camera.

### 11C — routines on Today
- Settings → Supplements → **Routines**: create (saved supplement, usual amount, optional time, days), edit, pause/resume, delete (themed confirm; logged entries kept). No reminders, notifications, streaks or adherence scores.
- Today (both views): a **Supplements** card appears only when a routine applies today, listing each with Log (usual amount), Adjust (amount, then Log), Skip / Undo skip; once logged it shows the time and amount with Undo (undoable delete) and Another (a deliberate extra serving with its own amount). Nothing is logged automatically. A routine confirmation uses the deterministic id `routine-<id>-<date>`, so a double tap or a confirm on two screens logs once; Another uses a fresh id.
- Files: `features/supplements/{Routines,SupplementSettings}.tsx`, `features/today/TodayPage.tsx`, `styles/global.css`, `data/supplement.test.ts`.
- Checks: `tsc -b`, lint clean; `vitest src/data src/domain src/features` passed (new routine test: pause/resume keeps id, undo skip, adjusted amount scales label values; existing: double confirm logs once, skip per day, weekdays, delete-then-confirm, failed-transaction rollback). Playwright (preview, 390 px): routine created in Settings; Today Log double-click → one entry; Another (2) → two entries; Undo ×2 → pending; Skip → Undo skip — 0 console errors.

### 11D — breakdowns, upper-limit context, reports and Insights
- **Upper-limit context** (`domain/supplementUL.ts`, `references.ts → upperLimitFor`): per-day comparison with the UL for the person's DRI band, by each UL's verified scope — total ULs use food + drinks + supplements; magnesium supplement-only; vitamin A preformed rows only; vitamin E stated natural forms only (synthetic withheld pending verification); niacin and folic acid from supplements (fortified foods not separable → "at least"). Missing information makes amounts a minimum; "above" only when the minimum exceeds the UL. No age or under 9 → withheld; 9–18 included per owner decision 11-1 (provisional), documented with sources in `NUTRITION_SCIENCE.md`. Wording factual; no safety, medical or dosing statements.
- **Nutrition**: nutrient detail shows food vs supplement parts (Visual: two-part bar; Data: numbers and share), an Upper limit card (day: amount within scope vs UL with what isn't included; week/month: days compared and above), "Top contributors" now includes supplements. Nutrient rows add the source split and, for non-total ULs, an above-UL note.
- **Report CSV**: summary adds food and supplement totals, days with a supplement amount, UL, scope, days compared, days above; new section lists every supplement row as printed (amount, unit, form, folic acid, %DV) with whether and how it was added.
- **Insights**: "Supplements recorded" (Visual card; Data table rows): days with a supplement and, per nutrient, days from supplement / food / both. Descriptive only.
- **Bugs found and fixed**: supplements were counted as foods in Insights' variety ("different foods", "frequently recorded"), meal timing, the four-week "food recorded" calendar and "food recorded after sessions". Now excluded (`observations.ts`, `insights.ts`), with a test.
- Files: `domain/{supplementUL,supplementUL.test,nutritionReport}.ts`, `domain/dri/references.ts`, `domain/coach/{observations,insights}.ts`, `features/nutrition/{SupplementParts,NutrientDetail,NutrientRows}.tsx`, `features/coach/InsightsTabs.tsx`, `styles/global.css`, `docs/NUTRITION_SCIENCE.md`.
- Checks (final regression for Assignment 11): `npm run lint` clean, `npm run typecheck` clean, `npm test` **511 passed (34 files)**, `npm run build` clean (existing large-chunk warning only); `dist/` contains no `reference/` mocks. New `supplementUL.test.ts` (15): ages none/8/9/13/14/18/19, sex not needed, each UL scope, compound weight, mixed/unstated forms, FDA conversions, scaling, period days, report columns and label rows, Insights observation and the variety/timing fix. Playwright (preview, 390 px): age 15 → zinc 40 mg above the 14–18 UL (34 mg), magnesium 400 mg supplement-only above 350 mg, week view counts, Insights card, no age → withheld; all **8 combinations** (Floral/Alpine × light/dark × Visual/Data) for Today routines, nutrient detail, Insights, Settings → Supplements and Scan → Supplement (no view toggle) — 0 console errors.
- **Outstanding verification** (see `NUTRITION_SCIENCE.md`): synthetic vitamin E basis for the UL; niacinamide scope; folate forms other than folic acid; ODS fact sheets (HTTP 403) and real Supplement Facts photos (`reference/Supplements/` absent). Not done: physical-device camera tests, real-label OCR.

### 11E — scientific integrity and recognition corrections (audit of 88fd2e3)
Every finding was reproduced against the code before it was changed. Regression tests in `domain/supplementCorrections.test.ts` (23): **17 fail on 88fd2e3**; the other 6 confirm behaviour that had to be kept.
- **SUP-01 fixed (P0).** For ages 9–18, `upperLimitContext` withholds every UL comparison unless that day has a supplement listing the nutrient (`no-supplement`). With such a supplement, a total-intake UL still includes food. Because the rule lives in the domain, nutrient detail, Nutrition rows, reports and exports all follow it. The 1F food-only above-UL note on Nutrition rows now uses the same calculation, so it no longer appears for under-19s on food-only days. Adult and unknown-age safeguards are unchanged.
- **SUP-02 fixed (P0).** A supplement whose label lists a nutrient on rows that can't be counted (no amount, compound weight, unstated form, unreadable unit, "less than") is now **partial**: counted rows still add, the entry counts as missing data in `tally`/`analyzePeriod`/`summarize`, and totals show "≥ / at least" across Nutrition, Today, reports, Insights and the UL card. A form out of scope (K2) is not unknown. Nothing unknown becomes zero.
- **SUP-03 fixed (P1).** The folate UL amount uses only printed folic acid: the parenthetical, or a row named "Folic acid" in mcg/mg. It is never derived from DFE; compound, no-amount and less-than rows are withheld. "Folate (as folic acid) 400 mcg" with no DFE is no longer converted ×1.7 (its unit is ambiguous).
- **SUP-04 fixed.** Serving sizes read `1/2`, `1/4`, `½`, `1½`, `1 ½`, `1 1/2` and decimals; `11/2` and zero denominators are rejected, not guessed.
- **SUP-05 fixed.** "<1 g" and "Less than 1 g" are kept with `qualifier: 'less-than'`, never added or used as a minimum, and shown as "< 1 g" and "Printed as: less than" in the CSV. It is an optional field, so older entries and backups (v5) load unchanged.
- **SUP-09 fixed.** An unread serving size is left blank and flagged. Saving is blocked until it is entered; manual entry is unchanged.
- **SUP-06 fixed.** "Vitamin A (as beta-carotene)" now matches vitamin A (it counts toward the total, not preformed). A compound named on its own (beta-carotene, vitamin A/retinyl palmitate, magnesium citrate…) is a compound weight and is not counted.
- **SUP-07 fixed.** Label and product amounts read "as reported (not independently verified)" and converted amounts "converted (FDA factor)" in `ValueText`, nutrient detail and the report. Scanned labels are attributed as "Supplement Facts (scanned, confirmed by user)", typed ones as "entered by user".
- **SUP-08 fixed.** UL amounts are compared unrounded and displayed with enough decimals (`amountAgainstLimit`) that "above" never shows a value equal to the limit (tested just below, equal and just above).
- **Related defect fixed:** Today's "meals" summary grouped supplements under Breakfast, Lunch and other occasions. Supplements now get their own row.
- **Related checks:** serving multiplication with fractions and CSV quoting of commas and quotes have new tests, with no defect. Duplicate counting, historical snapshots (stored values are kept; an old entry may now read "at least"), routine confirmation and extra servings, undo and the backup v5 round-trip are covered by the existing tests, which pass; no new defect was seen, but they weren't re-audited line by line.
- **Scientific verification:** no new sources could be inspected (automated access to NIH ODS, NCBI and the National Academies was blocked in this environment and not retried). Synthetic vitamin E and methylfolate/folinic acid stay withheld; niacinamide is compared per the recorded NASEM footnote, nuance unverified. Recorded in `NUTRITION_SCIENCE.md`.
- Files: `domain/{supplement,supplementFactsParser,supplementUL,nutritionAnalysis,summary,nutritionReport}.ts`, `domain/{supplementUL,supplementCorrections}.test.ts`, `features/nutrition/{NutrientRows,SupplementParts,NutrientDetail}.tsx`, `features/supplements/{SupplementForm,SupplementScanPage,draft}.ts(x)`, `features/today/TodayParts.tsx`, `ui/ValueText.tsx`, `docs/NUTRITION_SCIENCE.md`.
- Checks: `npm run lint` clean, `npm run typecheck` clean, `npm test` **534 passed (35 files)**, `npm run build` clean. Playwright (preview, 390 px), synthetic label without a serving size and with "<1 g": result card says the serving size wasn't read and shows "< 1 g"; saving is blocked until it's entered, then saves; Today shows a "Supplements" row, not a meal. No console errors apart from the existing OCR info message. Not done: a theme/view sweep for 11E (no layout changes), real-label OCR, physical-device tests.

### 11F — barcode, supplement lookup and Supplement Facts OCR reliability (targeted)
Owner-reported: barcodes hard to detect, lookups often unsuccessful, Supplement Facts hard to read. Not a redesign of 11; storage, calculations, routines, safety logic, backups and food scanning are unchanged.
- **Camera** (`services/camera/{CameraService,browserCamera}.ts`, `services/image/frames.ts`, `features/scan/{useScanner,ScanPage}.tsx`): requests 1920 px wide (was 1280); continuous autofocus where `focusMode` offers it; torch and 1×/2×/3× zoom buttons in the viewfinder only where the track reports them (no change elsewhere); live barcode frames are the centre 75 % at 1280 px (was full frame at 960).
- **Barcode** (`services/barcode/{ean,browserBarcode,BarcodeService}.ts`): software decoding now runs when the native detector finds nothing valid or throws; on native devices it is throttled to steady frames, at most every 700 ms. Decoder gains a local adaptive threshold, 3-line averaging, column scans (rotated codes, alternated between live frames), a half-resolution pass for stills, and UPC-E decoding (validated by its check digit through `expandUpcE`). GTIN normalisation and check-digit validation unchanged; software reads still need two agreeing frames. A shutter/gallery photo with no barcode now says so ("No barcode found in that photo"); after 7 s without a code the hint suggests moving closer.
- **Lookup** (`services/nutrition/dsld.ts`, `localNutritionDb.ts`): NIH ODS Dietary Supplement Label Database (label API v9) added. Verified from this environment, Dec 2026: free, no key, `access-control-allow-origin: *` (fetched cross-origin from Chromium), barcode search via `search-filter?q=<UPC>` (10/10 sampled labels found by their own UPC), several label versions per barcode are common, no published rate limit (client limit 20/min, 250 ms apart). Data-entry errors exist in DSLD (e.g. vitamin A in "mcg DFE"). Rules: same consent setting as Open Food Facts (only the barcode is sent; name search sends only typed text and is off when lookups are "Never"); a candidate is kept only if its own `upcSku` equals the scanned GTIN; nothing is chosen or saved automatically; units/operators converted only when unambiguous (`=`, `<`; "NP" and ranges stay blank, never zero); folic acid only from its own nested row; unit/nutrient mismatches flagged per row; the form requires ticking "I've checked … against the label on my product" before saving. Brand/product name search offered when the barcode isn't found. Open Food Facts lookup and saved-supplement-first order unchanged; an OFF failure no longer hides DSLD results. Provenance: source `barcode` (barcode match) or `manual` (name search) plus a prefilled note naming the DSLD label id (no schema or backup change).
- **OCR** (`services/ocr/{OcrService,tesseractOcr}.ts`, `services/image/labelImage.ts`): Supplement scanning uses a `label` profile — decode up to 2400 px, crop to the text-dense region, upscale small crops (≤ 2×), 1–99 percentile stretch, mild sharpening; a second pass (adaptive threshold, single block) and third (single column) only when the first scores below 4 (rows + serving) and the capture was deliberate (shutter/gallery). Glare (≥ 5 % clipped pixels) only adds a hint. Food label OCR keeps the original single pass.
- **Multiple captures and uncertain values** (`domain/supplementCapture.ts`, `supplementFactsParser.ts` `rowLines`, `features/supplements/{SupplementScanPage,SupplementForm,draft}.ts(x)`): "Add another photo" merges captures; a row read again with the same amount isn't duplicated; a different amount keeps the first reading and is flagged with both values; different serving sizes become unread (must be entered). Rows from OCR lines with confidence < 70 are flagged; flagged rows must be corrected or marked "Matches label" before saving. Amounts, units, forms and qualifiers kept as read.
- Distinct feedback: detection failure (no barcode in photo / live hint), lookup failure (barcode read; not found / offline / busy / database unreachable, per provider), unreadable label (with glare hint when seen).
- Checks: `npm run lint`, `npm run typecheck` clean; `npm test` **556 passed (38 files)**; `npm run build` clean (existing chunk warning); `dist/` has no `reference/`. New tests: `ean.test.ts` (+5: UPC-E both directions, no false UPC-E, uneven light needs adaptive, rotated, half-resolution), `labelImage.test.ts` (4), `supplementCapture.test.ts` (6), `dsld.test.ts` (7, fixtures trimmed from recorded API responses). Ad-hoc decoder probe: under strong shadow gradients the midpoint threshold read 0–3 of 18 synthetic codes, adaptive 18/18. Playwright (preview build, desktop headless Chromium, fake camera, synthetic images): two partial label photos merged to 4 rows without duplicating Zinc; gallery photo without a barcode → "No barcode found"; shadowed UPC-A photo decoded in software → consent → 4 DSLD label versions → chosen → save blocked until confirmed → saved; typed barcode not in DSLD → "Search by name" → results → chosen label opened with the confirmation box.
- **Not verified:** physical devices (autofocus, torch, zoom, 1920 px capture, native-detector fallback and throttling, CPU/battery, real Supplement Facts photos, real glare); the 70 confidence and 5 % glare thresholds are starting values to tune on real labels; name search and typed-barcode entry only in desktop headless Chromium; DSLD rate limits unpublished; Open Food Facts was blocked in this environment, so OFF + DSLD together weren't seen; theme/view sweep not repeated (small CSS additions only).
- Next: owner physical-device testing.

## DATA-01 (P0) — journal disappears and scanned meal is lost after multi-food logging
Owner: after scanning several foods and logging the meal, existing foods, supplements and entries disappeared while the profile stayed; reopening brought the old records back, but the new meal was lost. Not storage corruption (records returned after reopening). No schema change, no migration, nothing deleted or reset.

**Confirmed defects (reproduced in tests or read directly in code/library source)**
1. **A broken IndexedDB connection is never recovered.** Dexie 4.4.7 reopens only when a transaction can't be *created* with `InvalidStateError`; failures after that (WebKit's "Connection to Indexed Database server lost", `UnknownError`, aborts) leave every later read and write failing until reload. Reproduced: `mealRecovery.test.ts` makes the connection fail and a plain journal read keeps rejecting.
2. **Failed live queries took down the screen or became "nothing".** `dexie-react-hooks` throws query errors into render and the app has no error boundary. Today mapped an unresolved query to `[]`, so it showed an empty day with zero totals (`TodayPage` `entries ?? []`). Data & Privacy showed 0 entries while loading.
3. **The meal draft could be lost.** A failed draft load was shown as "No meal in progress" (`useMealDraft` `.catch(() => setMealState(null))`). The next scan then started a new meal whose write **overwrote** the stored draft. Draft writes were fire-and-forget, so a failed write was silent and the meal existed only in memory, gone on reopen. An item scanned before the stored draft finished loading could also replace it.
4. **A failed save gave no feedback.** `MealReview` awaited `onSave` without catching, so the error went unhandled and nothing told the person what had happened. A throw from `rememberPortions` after the commit could also make a committed meal look failed.

**Suspected trigger (not confirmed on a device):** the connection failing during active scanning (camera, recognition and OCR models in memory) on mobile WebKit/Chromium. Profile staying visible fits Dexie's live-query cache: AppShell keeps the settings query subscribed, so it is served from memory, while journal queries started on the next screen hit the broken connection. Not a backgrounding assumption: the resume check below is an extra safeguard.

**BUG-01 review:** no regression. `saveMeal` is still one transaction over `journalEntries` + `mealDrafts` only (all items or none, draft cleared in the same transaction only if it is the same meal), with portion memory after the commit.

**Fixes**
- `data/dbRecovery.ts` (new): `withRecovery` retries an operation once after closing and reopening the *same* database (single flight). It is used for reads, draft writes and `saveMeal`, which are safe to repeat because entry ids are item keys. Live-query failures reconnect automatically at most every 10 s, then show a discreet "Retry" bar (AppShell). On resume (`visibilitychange`, `pageshow`) a timed probe (4 s) catches a stuck connection, and queries resubscribe when the local date has changed. Diagnostics: up to 40 events (event, error name, timing, hidden flag; no records) in localStorage, shown in Settings → Data & Privacy → Storage diagnostics.
- `data/useLiveQuery.ts` (new): drop-in for all 23 `useLiveQuery` users. A failed query never throws or becomes empty: it stays "loading" or keeps the last result for the same inputs, then triggers recovery. A query unanswered for 6 s while visible triggers a connection check. Everything resubscribes after a reconnect.
- `mealRepository.ts`: `saveMeal` uses `withRecovery`, and a post-commit portion-memory failure is caught. `saveMealDraft` runs in a transaction, **never overwrites a different unfinished meal** (it merges the new items into it) and returns what was stored. `loadMealDraft` uses `withRecovery`.
- `useMealDraft.ts`: draft writes are queued in order and awaited before a save. A failed write shows `problem: 'persist'` with a retry, and the save re-stores the draft first. A failed load shows `problem: 'load'` with a retry, never "no meal". Items added while the draft is loading are merged in. `save()` resolves true only after the commit, and the meal stays in memory until then.
- `MealReviewPage.tsx`: navigates only after a committed save. On failure: "The meal couldn't be logged, so nothing was added to your journal. All N items are kept here — try Log meal again." It also shows the load and persist problems with retries. `ScanPage.tsx` gets one line for the same problems (no scanner changes).
- `TodayPage.tsx`: shows "Loading today's entries…" instead of an empty day or zero totals. `DataPrivacy.tsx`: shows "…" instead of 0 while loading.
- Tests: `data/mealRecovery.test.ts` (6): a failed save logs nothing, keeps existing entries, and the whole 4-item draft survives a restart, then logs once; an interrupted save is retried atomically without duplicates (plus a double save); a broken connection is reopened (not deleted); a post-commit failure isn't reported as failed; a draft write never overwrites a different unfinished meal; data errors aren't treated as connection errors. `data/dbRecovery.test.ts` (2): reconnect and resubscribe, no loop, Retry; stuck probe detected.
- Checks: `npm run lint`, `npm run typecheck` clean; `npm test` **564 passed (40 files)**; `npm run build` clean. Smoke load of the preview build (Today, Journal, Nutrition, Meal review, Data & Privacy): 0 console errors.
- **Uncertain / not verified:** the device-level trigger. Recovery from a real WebKit connection loss is untested here, since fake-indexeddb only simulates it. The 6 s stall and 4 s probe timeouts are starting values. If storage stays unreachable, the meal is kept in memory with an error but can't survive reopening. A plain single-entry `addEntry` failing still surfaces through its existing form errors (not changed). The Floral/Alpine × light/dark × Visual/Data sweep was not repeated (messages reuse existing classes).
- Next: owner device testing of multi-food scan → log; if it recurs, read Settings → Data & Privacy → Storage diagnostics.

## Independent audit (2026-12-24)

Report and roadmap: `docs/AUDIT.md`. Documentation only; no production code changed and nothing deployed. Checks at `48c0061`: lint, typecheck, 564 tests and build pass. Next step: owner decisions (section 10); recommended first assignment is the drink/fluid defects F-01 to F-03, which also corrects the DATA-01 note above about single-entry save errors (see F-05).

## Drink fluid fix (AUDIT F-01 to F-03, owner-approved 2026-12-24)
Fluid means **beverage volume**, matching the NASEM beverage reference in `dri.json`. It is prefilled from a per-100 mL portion, a volume unit or a volume stated in the serving label; weights are never converted. Food/Drink is now always offered. Open Food Facts `en:beverages` products default to Drink (`categories_tags` added to the consented request's field list; products cached earlier need the toggle). Fluid follows portion changes and can be cleared. Totals read as partial when a drink has no fluid. Existing entries are not backfilled: editing keeps them as they are; logging them again derives fluid from the portion.
- Files: `domain/{entryDraft,summary,saved,foodReference}.ts`, `services/nutrition/{openFoodFacts,localNutritionDb}.ts`, `features/journal/{EntryForm,FoodSearch}.tsx`, `features/fueling/FuelingPage.tsx` (one line of copy), `domain/fluid.test.ts` (new, 5 tests).
- Checks: lint, typecheck, 569 tests, build pass; Chromium run of USDA milk, custom drink and mocked barcode drink records all three. Not tested on a phone or across themes (no layout change beyond the toggle now showing for searched and scanned foods).
- Not merged or deployed.

## Error screen and save failures (AUDIT F-04, F-05, owner-approved 2026-12-24)
An error boundary around each screen (navigation stays usable) and one around the app offer Reload and Save a backup, never deletion. Failed saves and deletes in the entry form (including planned "Log as eaten") and failed water buttons now show a message and keep what was typed. A failure to remember a portion after the commit no longer makes a saved entry look failed.
- Files: `ui/{ErrorBoundary.tsx,useSaveError.ts,downloadBackup.ts}` (new), `main.tsx`, `app/AppShell.tsx`, `features/journal/EntryForm.tsx`, `features/today/TodayParts.tsx`, `features/fueling/QuickFuel.tsx`, `features/settings/DataPrivacy.tsx`, `data/{journalRepository,athleticRepository}.ts`, `data/mealRecovery.test.ts` (+1).
- Checks: lint, typecheck, 570 tests, build pass. Chromium: forced write failure shows the message and a retry saves; a damaged record shows the error screen, backup downloads, other screens work. Not tested on a phone.
- Open: a backup that contains a damaged record would be rejected on restore (F-08). Supplement forms already reported errors and were not changed.
- Not merged or deployed.

## Storage protection and backup reminder (AUDIT F-06, owner-approved 2026-12-24)
After the first journal entry the app asks the browser once per device for persistent storage (some browsers show a prompt; the browser may refuse, and Data & Privacy shows the result). Today shows a reminder when nothing has been backed up and the earliest entry is 7 days old, or the last backup is 30 days old and entries changed since. "Not now" hides it for 30 days. The 7 and 30 day values are product choices. No network.
- Files: `data/storageSafety.{ts,test.ts}` (new, 3 tests), `ui/BackupReminder.tsx` (new), `features/today/TodayPage.tsx`, `app/AppShell.tsx`, `data/settingsRepository.ts` (`backupReminderDismissedAt`, device-only), `data/backup.ts`.
- Checks: lint, typecheck, 573 tests, build pass. Chromium (Floral light, Visual): one persistence request, reminder appears for an old entry, backup downloads and clears it. Not checked on a phone or in the other themes.
- Next: F-08 (restore the valid records from a damaged backup) is recommended. Not merged or deployed.

## Restoring a damaged backup (AUDIT F-08, owner-approved 2026-12-25)
A backup with invalid records is still refused by default, but the valid records can now be restored. The preview lists what will be left out (first 20). Replace keeps this device's value for any preference or whole section the file couldn't supply, warns how many records won't be there, and is not offered if no journal entry is readable. Files that aren't readable backups are still rejected outright. A damaged record already on the device no longer blocks a merge.
- Files: `data/backup.ts`, `data/backupSalvage.test.ts` (new, 4 tests), `features/settings/DataPrivacy.tsx`.
- Checks: lint, typecheck, 577 tests, build pass. Chromium: a file with one damaged entry lists it and Replace restores the other. Not tested on a phone or across themes.
- Next: F-07 and F-09 from `docs/AUDIT.md`. Not merged or deployed.

## Faster logging (AUDIT F-09, owner-approved 2026-12-25)
In the log sheet (Today and Journal): the food field has focus, favorites, saved meals and recent foods sit above the form until a food is typed or picked, and Escape, the backdrop or ✕ ask before discarding something typed (Cancel does not ask). In the entry form everywhere, only energy and macros show until "All nutrients" is opened; inside sheets the submit row stays visible.
- Files: `ui/Sheet.tsx`, `features/journal/{EntryForm,JournalParts}.tsx`, `features/today/TodayParts.tsx`, `styles/global.css`.
- Checks: lint, typecheck, 577 tests, build pass. Chromium at 390×844 (Floral light, Visual): focus, discard prompt, pinned submit, shortcuts and quick re-log behave as described.
- Verify on a phone: the on-screen keyboard now opens with the sheet and may cover part of it. Other themes and Data view not checked. Not merged or deployed.

## Mobile follow-up to F-09 (owner-requested 2026-12-25)
Pull request #15 was merged and deployed. Follow-up: the food field is focused automatically only with a mouse or trackpad; a bottom sheet now stays above the on-screen keyboard (`visualViewport`), so the submit row remains reachable; the entry form is hidden while a saved meal is reviewed or edited (it showed a second submit button); a saved meal logged from a past day now takes that day; shortcut lists are shorter on small screens.
- Files: `ui/Sheet.tsx`, `features/today/{QuickLog,TodayParts}.tsx`, `styles/global.css`, `docs/AUDIT.md` (status column).
- Checks: lint, typecheck, 577 tests, build pass. Chromium emulating desktop, iPhone 13, iPhone SE and Pixel 7; the keyboard was **simulated** by shrinking `visualViewport`, not a real one.
- Verify on real iOS Safari and Android Chrome. Not merged or deployed.

## Data protection and recovery (AUDIT F-06, F-08, F-14; 2026-12-25)
Encrypted `.prosper` backups, opt-in partial recovery with dependency checks, rotating local recovery copies (Dexie v7), opt-in folder backups, and a consolidated Data & Privacy page. Vault format and folder approach adapted from `362c120` on branch `work`; differences: the unfinished meal is never replaced on restore, deleted data is cleared from every table, persistence is not re-requested on each launch, folder files are read back and rotate by weekday.
- Files: `data/{vault,vault.test,backup,db,storageSafety,settingsRepository}.ts`, `features/settings/{DataPrivacy,BackupCard,RestoreReview,PasswordForm,MoreBackupOptions}.tsx`, `ui/{downloadBackup,BackupReminder,ErrorBoundary}`, `main.tsx`, README, ARCHITECTURE, AUDIT.
- Checks: lint, typecheck, 596 tests (44 files), build. Chromium 390×844 walkthrough: encrypted export, wrong password, restore, pre-restore copy, damaged-file preview, folder save to the browser's private file system (the folder picker was stubbed), lock; no console errors.
- Not verified: a real folder picker or synced folder, permission revocation on a device, iOS Safari, Android, other themes and Data view. Not merged or deployed.

## Backup simplification and hardening (2026-12-25, after #17 merged)
Standard JSON (now including the unfinished meal) is the default for downloads and folder backups, with no password; encryption is an opt-in under Advanced privacy or per folder. Folder backups keep 30 days, verify each new file before removing any, and resume after a reload. `.prosper` format unchanged. Branch `work` kept.
- Files: `data/{folderBackup,vault,vault.test,backup}.ts`, `features/settings/{BackupCard,MoreBackupOptions,FolderBackups,DataPrivacy,RestoreReview}.tsx`, `ui/{downloadBackup,BackupReminder,ErrorBoundary}`, `main.tsx`, README, ARCHITECTURE, AUDIT.
- Checks: lint, typecheck, 606 tests (44 files), build. Chromium 390×844, synthetic data: upgrade from the v6 app (b91c134), JSON download and restore, folder save and resume after reload, protected mode locks after reload, rollback to the v6 app opens the data. Folder picker stubbed with the browser's private file system.
- Not verified: real or synced folder, permission prompts after a browser restart, iOS Safari, Android, other themes, Data view. Not merged or deployed.

## One-tap logging (owner-requested 2026-12-25)
Owner priority: logging effortless first, food suggestions second. Today now opens with a "What did you have?" box, up to four foods usually had at this time of day, and "Same … as yesterday". **Owner decision:** these log in one tap with Undo; camera, search and saved-meal flows still confirm. Food comes only from the person's own journal (last 30 days); the portion is the latest one at that time of day. Notes, photos and training context are not copied.
- Files: `domain/usuals.ts`, `features/today/{OneTap,TodayPage}.tsx`, `data/{journalRepository,undo,oneTap.test}.ts`, `ui/Sheet.tsx`, `styles/global.css`.
- Checks: lint, typecheck, 610 tests, build. Chromium emulating iPhone 13: tap, undo, repeat yesterday, search focus; Floral light Visual and Alpine dark Data. Not tried on a real phone (whether iOS opens the keyboard is unverified).
- Next: owner uses it for a few days, then the food suggestion card.

## Everyday use (owner-approved 2026-12-25; no home-screen prompt, no notifications)
Skippable first run (usual foods saved as favorites, then the optional recognition download); ½ / 2× beside Undo after a one-tap log; per-barcode "use these details next time" and "forget" (AUDIT F-07, F-10); duplicate "Log food", "Insights" and coach banner removed from Today; Activity guidance and sources collapsed behind "Why?"; "Your week" card (counts only, shown from three logged days).
- Files: `domain/{recap,usuals}.ts`, `data/{barcodeProducts,undo,settingsRepository,everydayUx.test}.ts`, `features/today/{Welcome,WeekRecap,OneTap,TodayPage,TodayParts}.tsx`, `features/journal/EntryForm.tsx`, `features/fueling/FuelingPage.tsx`, `ui/UndoBar.tsx`, `styles/global.css`, AUDIT.
- Checks: lint, typecheck, tests, build; Chromium emulating iPhone 13. Not tried on a real phone; the model download was offered but not run.
- Next: owner uses it for a few days, then the food suggestion card.

## Other sources finder and habits (owner-approved 2026-12-25)
Owner priority: cover a nutrient with foods they like, not more of ones they don't. Each nutrient page (linked from "Find other sources" in Nutrition) lists own foods, small add-ins and other library foods by amount per portion, with share of the reference when one applies (≥5% only). "Not for me" hides a food here and in coach ideas. "Make a habit" saves a pairing that Today logs in one tap with Undo (**owner decision**; other saved meals still confirm). Ordering and the add-in list are product choices in `domain/sources.ts`; no new reference values. Liver, butter and margarine are never listed.
- Data: canned pumpkin added (SR Legacy FDC 168450, plus a 1 tbsp = 1/16 cup portion); regenerating changed no other record.
- Files: `domain/sources.ts`, `features/nutrition/{SourceFinder,NutrientDetail,NutritionPage}.tsx`, `features/today/OneTap.tsx`, `features/coach/useCoach.ts`, `data/{savedRepository,settingsRepository,sources.test,genericFoods.json}`, `tools/{build-generic-foods.mjs,data/generic-catalogue.mjs}`, `styles/global.css`.
- Checks: lint, typecheck, tests, build; Chromium emulating iPhone 13. Not tried on a real phone.

## Portion defaults and follow-ups (owner-requested 2026-12-25)
New picks now start on a likely portion (`domain/portion.ts`; e.g. coffee 1 cup, not 1 fl oz). Label servings and already-saved favorites are unchanged. Today shows "Often below the reference" with a link to the finder, using the coach's existing comparison and thresholds (adults only, complete days only) and listing what can't be judged; the complete-day rule is unchanged. Finder "Other foods" is limited to plain foods up to 250 g. Backup reminder moved to the bottom of Today; reached meters are faded; Today's rings are thinner.
- Files: `domain/{portion,shortfalls,sources,entryDraft,coach/observations}.ts` and tests, `features/today/{ShortOn,TodayPage,Welcome}.tsx`, `features/nutrition/{NutritionPage,shared}.tsx`, `styles/global.css`.
- Checks: lint, typecheck, 624 tests, build; Chromium emulating iPhone 13 (Floral light Visual). Data view, Alpine and dark not checked.

## Smaller audit items (owner-requested 2026-12-25)
F-11 calendar is a labelled group of day buttons (no partial ARIA grid) and report tables can be focused to scroll; F-12 the label reader says it needs a connection the first time; F-15 "one person per device" in the profile; F-16 README status and broken link, historical note on HANDOFF. `README-OVERHAUL.md` and `CLAUDE.overhaul.md` kept: deleting them is the owner's call.
- Files: `features/{journal/JournalCalendar,nutrition/NutritionReport,scan/ScanPage,supplements/SupplementScanPage,settings/ProfileSettings}.tsx`, README, HANDOFF, BACKLOG, AUDIT.
- Checks: lint, typecheck, tests, build; axe on the calendar, report and profile in Chromium. Offline label message not exercised in a browser.

## Portion default regression (2026-12-25)
The #22 rule started 441 foods at a full cup over their first USDA measure, and search previewed a different portion from the form. Now the first measure is kept except for a few clear cases (a "1 medium", eggs' "1 large", a cup for "1 fl oz" drinks and "1 fry", a whole item over a prepared cup), and search shows the same portion. A test stops a piece being swapped for a cup across the catalogue.
- Files: `domain/{portion,portion.test}.ts`, `features/journal/FoodSearch.tsx`.
- Checks: lint, typecheck, 625 tests, build; five foods compared search vs form in Chromium.
- Anything already saved or logged at the wrong cup portion is not changed.

## Less on screen (owner-requested 2026-12-25)
Folded or hid what isn't needed right now. Phone screens before → after (synthetic data, nothing logged today): vitamin A 6.9 → 2.7, micronutrients 4.9 → 1.5, Nutrition 3.8 → 2.2, Activity 3.5 → 2.4, Settings 4.1 → 2.6, Today 2.8 → 2.1.
- Nutrient page: finder rows open on tap, three per group with "Show more"; reference and sources behind one line; upper limit folded unless there is something to compare.
- Micronutrients: filters folded; rows with nothing recorded behind a button. Nutrition and Today: no empty summary cards. Activity: no timeline or drinks cards on an empty day. Settings: Appearance and Food logging folded.
- **Differs from mocks:** the "Your journal" art banner is replaced by the New entry button.
- **Behaviour:** training context in the entry form is now off unless turned on (or set by athlete mode).
- Checks: lint, typecheck, 625 tests, build; folded sections clicked through in Chromium emulating iPhone 13; Data view checked for length and overflow. Alpine and dark not rechecked.

## Search misses and one view of shortfalls (owner-requested 2026-12-25)
- When nothing matches everything typed, search offers the closest foods; saving without any nutrition values then takes a second tap (`src/domain/closestFoods.ts`).
- Insights shows the same "Often below" card as Today and drops "no particular focus" when it lists something. Its links, and the Nutrition source chips, open on the week.
- Owner decided against asking age at first run.
- Checks: lint, typecheck, tests (incl. `closestFoods.test.ts`), build; walked through in Chromium emulating iPhone 13.

## Bug fixes, plain wording and fewer views (owner-requested 2026-12-25, from a UI/UX critique)
- Back gesture closes an open sheet (asks first if typed in). Scan buttons stay above the nav bar on short screens. Folded sections show a caret and are slim rows.
- Rows say "daily amount" instead of RDA/AI (formal types stay in tooltips, reference details and the report). American spelling.
- "Often below" says about how much of the daily amount, any rise on the week before, and what a habit adds; the whole row opens the finder.
- Nutrition tabs: Overview, Nutrients (opens on macros), Trends. Insights tabs: Today, Patterns, Plan; goals by link. Old routes still work.
- **Differs from DESIGN_SYSTEM:** without exercise features the fifth tab is "Ideas", not Activity; Activity is reached from Settings.
- Checks: lint, typecheck, 628 tests, build; walked through in Chromium (iPhone 13 and short Scan viewports); axe sweep in Floral light and Alpine dark. Not tried on a real phone.

## Faster repeat logging, recipes and visual fixes (owner-requested 2026-12-25)
- Today tiles: "Pin" mode (pins are favorites; they stay first). "Copy all of yesterday", and "Log this day again today" on past journal days. "Edit" on the undo bar.
- Recipes (Journal → Saved → New recipe): saved as a favorite, logged by the serving; a nutrient is given only when every ingredient has it. Ingredients can't be edited afterwards (`src/domain/recipe.ts`). No schema or backup format change.
- Footnotes under charts and records fold behind "How this is worked out". Footer art spans the width; link chips aren't underlined; report tables stack on phones.
- Checks: lint, typecheck, tests (incl. `recipe.test.ts`), build; walked through in Chromium emulating iPhone 13. Not tried on a real phone.
