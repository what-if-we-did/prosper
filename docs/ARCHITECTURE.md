# Architecture

## Stack

| Concern | Choice | Why |
|---|---|---|
| UI | React 19 + TypeScript | Mainstream, typed, Capacitor-friendly |
| Build | Vite 8 | Fast builds, first-class PWA plugin |
| Routing | React Router (`HashRouter`) | Works on GitHub Pages (no rewrites), in an installed PWA and in a Capacitor WebView |
| Persistence | IndexedDB via Dexie 4 + `dexie-react-hooks` | Local-first, reactive queries, versioned schema migrations |
| PWA | `vite-plugin-pwa` (Workbox `generateSW`, prompt-style updates via `src/app/appUpdate.ts`) | Precached app shell, offline launch, installable manifest |
| Inference | ONNX Runtime Web 1.31 in a Web Worker | Free, on-device; WebGPU where available, WASM everywhere |
| Lint / test | Oxlint, Vitest + fake-indexeddb | Fast, minimal configuration |
| Hosting | GitHub Pages via GitHub Actions | Free, static |

No backend. No runtime network calls other than loading the app itself and, after explicit opt-in, the recognition model from the same origin.

## Directory structure

```
src/
  app/          App root, router, shell and bottom navigation
  features/     One folder per screen (today, scan, journal, settings)
  domain/       Pure TypeScript model and logic — no React, no IndexedDB
  data/         Dexie database, repositories, backup/export, hooks
  services/     Capability contracts (camera, barcode, OCR, recognition, nutrition DB) and registry
  ui/           Shared presentational components; ui/art/ holds theme art packs (1I-A)
  styles/       Design tokens, theme registry (themes.ts) and global CSS
  assets/       Bundled fonts (Floral headings) — 1I-A
  lib/          Small utilities (dates, ids)
public/icons/   App icons (SVG source + rendered PNGs)
docs/           Project documentation
```

Dependency direction: `features → ui, data, services → domain → (nothing)`. `domain/` must stay framework-free so it can be reused in workers, tests and a future native shell.

## Data model (`src/domain`)

### Certainty — `values.ts`

Every nutritional quantity is a `QuantifiedValue`:

- `verified` — `amount`, from an authoritative source (a label, a reference database, a measured weight).
- `estimated` — `amount`, optional `range` and `confidence`, from inference (recognition, typical servings, user guesses).
- `unknown` — **no `amount` field at all**, optional `reason`.

Because `unknown` has no amount, the type system prevents it being summed or displayed as a number. `sumValues()` returns a `Total` with `knownAmount` (or `null`), `complete`, `unknownCount` and the weakest `certainty`. The UI shows incomplete totals as "≥ 42 g" and nothing-known as "—". A *known* zero (plain water has 0 kcal) is a `verified` 0 and is distinct from unknown.

### Nutrients — `nutrients.ts`

`NUTRIENTS` is the catalogue of stable keys with a fixed unit per key (energy kcal; macros g; minerals mg; selected vitamins µg/mg). Fixed units prevent the mg/µg 1000× error class. A `NutrientProfile` is a partial map; an absent key means unknown.

### Journal entry — `journal.ts`

| Field | Meaning |
|---|---|
| `id` | UUID generated on device |
| `schemaVersion` | Entry schema version (currently 1) |
| `kind` | `food` or `drink` |
| `food` | `FoodIdentity`: name, brand, GTIN, external ids, category, and `identification` (method, `confirmed`/`suggested`, confidence) |
| `consumedAt` / `localDate` | ISO instant, plus the local calendar day for day views |
| `occasion` | Optional meal occasion |
| `serving` | `quantity` + `unit` (g, ml, cup, piece, serving, …) + optional `grams`/`millilitres` equivalents as `QuantifiedValue`s |
| `nutrients` | Totals for the consumed serving |
| `hydration` | Optional fluid contribution (`fluidMl`) |
| `provenance` | One or more `Provenance` records: method (manual, barcode, label-ocr, recognition, database, recipe, typical-serving), source, reference, version, attribution, licence, time, confidence. Values point at them via `provenanceId` |
| `activity` | Optional training context: timing (pre/during/post training or competition, rest day, recovery), activity, session id, intensity, duration |
| `notes`, `photoId` | Optional; photos will be stored locally only |

| `reference` | Optional per-100 g (or per-100 ml / per-serving) `FoodReference` the nutrients were calculated from: nutrients, `specific`/`generic`, portion options (`label` or `typical`, in grams) and its provenance. Added in schema v2 |

`summary.ts` produces descriptive day totals — deliberately no targets or scores.

### Nutrition awareness (1F) — `dri/`, `nutritionAnalysis.ts`, `nutritionReport.ts`

- `dri/dri.json` — versioned DRI dataset (sources, bands, RDA/AI by sex, per-kg protein, ULs with applicability, sodium CDRR, AMDRs, reasons for "no reference"). `dri/references.ts` — `referenceProfile`, `referenceFor(key, profile)` → available / none / suppressed, `amdrFor`. `dri/nutrientInfo.ts` — short role texts. `dri/fixtures.ts` — independent expected values for tests. Method and sources: [NUTRITION_SCIENCE.md](NUTRITION_SCIENCE.md).
- `nutritionAnalysis.ts` — `entryValue` (known reported/estimated, unknown, other-form, not-applicable), `tally`, `topContributors`, `macroShare`, `analyzeDay`, `analyzePeriod`, `weekOf`/`monthOf`. Pure and recomputed from entries; no stored summaries.
- `nutritionReport.ts` — CSV for a period (summary, daily totals, entries).
- UI: `features/nutrition/` (`NutritionPage`, `NutrientDetail`, `NutritionReport`, components in `shared.tsx`, hooks/helpers in `period.ts`), routes `/nutrition`, `/nutrition/n/:key`, `/nutrition/report`. Meters and SVG charts use `--color-chart-*` tokens and always carry text; print CSS in `global.css`.
- `sources/registry.json` + `registry.ts` — central source registry (categories, role, link, version, last verified, limitations). `dri.json` names sources by id. UI: `features/settings/SourcesPage.tsx` (`/settings/sources`), and the About this reference panel in `NutrientDetail`.
- 1F.1 verification files:
  - `dri/verification.json` is the verification manifest. It must have the same `datasetVersion` as `dri.json`, or `references.ts` throws when it loads. It holds a status (verified / partial / pending / superseded) and evidence for each value.
  - `references.ts` attaches a `verification` to each reference, UL and CDRR. It returns `suppressed: 'pending-verification'` for pending references and leaves out pending CDRR bands.
  - `dri/nasem-fixtures.json` holds the NASEM DRI Summary Table cells, verbatim. `dri/nasem.test.ts` compares the engine with them.
  - `dri/calculator-fixtures.json` holds raw USDA DRI Calculator output for 36 profiles. `dri/verification.test.ts` compares the engine with it.
  - Registry entries carry `status`, `verifiedOn`, `section` and `supports`.
- **Scientific acceptance gate (permanent, 1G/1H onward):** any reference or guidance value goes in a versioned dataset with its source, URL, table or section, date, population, type, unit and limitations, and needs:
  - a manifest status;
  - fixtures taken from the source or an official calculator;
  - a deterministic calculation;
  - attribution users can see.

  A value without verification is not shown. See [SCIENTIFIC_VALIDATION.md](SCIENTIFIC_VALIDATION.md).

### Athletic fueling (1G): `domain/athletic/`, `features/fueling/`

- `schedule.ts` — `ActivityPlan` (one-time or `WeeklyRule`), `OccurrenceOverride` (keyed `planId|originalDate`: status, move, duration, actual minutes), `Competition`.
  - `expandOccurrences(plans, overrides, from, to)` generates only the requested range. It handles cross-midnight sessions and moves of up to 14 days.
  - Also: `upcoming`, `validatePlan`.
- `guidance.json` + `guidance.ts` — the versioned rule dataset (populations, timeline windows, rules with sources and fixture ids, items not implemented).
  - `athleticPopulation`: adult 19+, adolescent 13–18, child, unknown.
  - `athleticEnabled`, `evaluateGuidance`, `dailyGuidance` and `sessionContext` (hours to the next fuel-demanding session).
  - Separate from `dri/`; it never changes reference values.
- `source-fixtures.json` — verbatim excerpts from the inspected publications. `athletic.test.ts` parses the published numbers from them.
- `timeline.ts`:
  - `associate` / `associationMap`: by time, with an `EntryLink` override, `null` meaning no session;
  - `windowIntake`: reuses `nutritionAnalysis.tally`, so missing data, forms and drinks-only fluids behave as in 1F;
  - `PlannedItem` plus `plannedTime`: anchored items move with their session;
  - `buildTimeline` and `uniqueEntries`.
- Data:
  - `data/athleticRepository.ts`: plans, overrides, `changeFrom` (splits a weekly rule and re-keys later overrides and links), competitions, planned items, links, and `deleteAthleticData`;
  - Dexie v5 tables: `activityPlans`, `activityOverrides`, `competitions`, `plannedFueling`, `entryLinks`;
  - backup v4.
- UI (`features/fueling/`):
  - routes `/nutrition/fueling`, `/nutrition/fueling/schedule` and `/nutrition/fueling/competition/:id`;
  - `FuelingTodayCard` on Today;
  - a Fueling button on Nutrition;
  - `QuickFuel` reuses `EntryForm`, `QuickLog` and the water shortcuts.

  No new navigation item.
- Evidence: [ATHLETIC_SCIENCE.md](ATHLETIC_SCIENCE.md).

### Silent nutrition coach (1H): `domain/coach/`, `features/coach/`

Pure, deterministic layers, each in its own module (evidence and science stay separate from ranking and presentation):

- `coaching.json` + `rules.ts` — rule metadata (kind, topics, populations, numeric flag, Insights-only), evidence references (`athletic-rule`, `athletic-phase`, `dri`, `source`, `heuristic`) resolved to labels and statuses by `resolveEvidence`, the heuristics with their values and basis, and the suppressed list. No values of its own: references come from `dri/`, guidance from `athletic/`.
- `applicability.ts` — `coachAudience` (1G population, `numeric` adults-only, unsupported conditions, `minor`) and `ruleApplies`.
- `observations.ts` — `nutrientPattern` (complete days only, via 1F `analyzePeriod`), variety, recording, timing, drink recording and food after sessions (via 1G `windowIntake`), each returning a reason when the data isn't enough.
- `context.ts` — `activityContext`: in progress, next session within the 1G before-window, last session within the after-window, and competition day (events, breaks, planned items), with `evaluateGuidance` items.
- `foods.ts` + `restrictions.ts` — candidates (favorites, saved meals, recent entries, saved products, eligible catalogue foods at a typical portion), `rankFoods` (heuristic, deterministic), `screenFood` (conflict / ingredients unknown / name only / ingredients checked; never "safe").
- `preferences.ts` — `CoachPrefs` (backed up), `CoachHistory` (device-only), interests from profile goals, pause, dismiss, rotation.
- `coach.ts` — builders per rule, `prioritize` (tiers, conflicts, dedupe, rotation) and `buildCoaching`.
- Data: `data/coachRepository.ts` (prefs, history in one transaction, record shown, hide topic, restore, clear history). Settings keys `coach` and `coachHistory`; `coachHistory` is in `DEVICE_ONLY_SETTINGS`.
- UI: `useCoach` (loads 30 days of entries, saved items, schedule; lazily the catalogue), `CoachTodayCard` (below logging on Today), `InsightsPage` (`/nutrition/insights`), `CoachSettings` (`/settings/guidance`), `CoachParts` (suggestion and food idea; Review reuses `EntryForm` / `RelogMeal`, nothing auto-logged). No new navigation item.
- Evidence: [COACHING_SCIENCE.md](COACHING_SCIENCE.md).

### Portions and recalculation — `foodReference.ts`, `entryDraft.ts`, `units.ts`

`scaleReference(ref, grams, portionCertainty)` scales per-100 values. A value is `verified` only if the reference value is verified, the data is `specific` (product or label) and the portion is a label serving or weighed grams; generic records and typical portions give `estimated`. Unknown stays absent. `entryDraft.ts` is the single path for new, scanned, re-logged and edited entries: nutrients come from typed values (which become a new reference when the weight is known), else the reference, else the previous totals rescaled by quantity ratio. `units.ts` converts g/mg/µg exactly and household measures (oz, lb; ml, fl oz, cup, tbsp…).

### Measurement preference — `measurement.ts`

Setting `measurement: 'us' | 'metric'` (default US). Storage is always canonical (grams, millilitres; nutrients in their catalogue units) and never rewritten when the setting changes. `measurement.ts` formats masses and volumes for display (`formatMass`, `formatVolume`, `formatServing`), offers portion units per system, converts typed fluid amounts (`fluidInputToMl`, rounded to 0.1 mL) and supplies water presets. Totals are computed from canonical values, so switching systems cannot change them.

### Search — `search.ts`

`matchScore(query, name, aliases)`: normalisation (case, accents, punctuation, simple plurals), whole-word, prefix and substring matches, and Damerau–Levenshtein typo tolerance scaled to word length. Used by `NutritionDatabaseService.search()`.

### Label parsing — `labelParser.ts`

Deterministic regex parser for US Nutrition Facts OCR text (OCR digit fixes such as `Og`→`0g`, `meg`→`mcg`). Takes only amounts printed with a unit, converts to each nutrient's catalogue unit, and normalises via the printed serving weight. `plausibility.ts` (shared with Open Food Facts) downgrades inconsistent panels to estimates.

## Persistence (`src/data`)

- `db.ts` — `ProsperDatabase` (Dexie) with tables `journalEntries` (indexes: `localDate`, `consumedAt`, `[localDate+consumedAt]`, `kind`, `food.gtin`), `settings` (key/value) and, from v2, `products` (barcode → name, brand, ingredients, `FoodReference`; from Open Food Facts or label scans).
  **Migrations:** add a new `this.version(n)` block with an `upgrade()`; never edit a shipped version.
- `journalRepository.ts` — add / update / delete / get, list by day and by date range.
- `settingsRepository.ts` — typed app settings with defaults.
- `savedRepository.ts` (1E) — favorites, saved meal templates, remembered portions, recognition corrections, profile save/clear. `undo.ts` — in-memory undo of the last delete (10 s).
- Dexie v5 (1G) adds `activityPlans` (`id, competitionId, date, updatedAt`), `activityOverrides` (`key, planId`), `competitions` (`id, startDate`), `plannedFueling` (`id, date, competitionId`) and `entryLinks` (`entryId, occurrenceKey`). These are new tables only.
- Dexie v4 (1E) adds `favorites` (`id, &key, updatedAt`), `mealTemplates` (`id, name, updatedAt`), `portionMemory` (`key`) and `corrections` (`key, from`). Favorites and templates hold copies (`SavedItem`: kind, food, serving, nutrients, hydration, reference, provenance) — never links to journal entries — so templates and history are edited independently. Settings gain `profile` (`domain/profile.ts`, validated by `parseProfile`), `theme` and `hydrationShortcuts` (mL).
- `backup.ts` — versioned backup (v4 (1G) adds `activityPlans`, `activityOverrides`, `competitions`, `plannedFueling`, `entryLinks`; v3: `{format:'prosper-backup', version:3, data:{journalEntries, settings, products, favorites, mealTemplates, portionMemory, corrections}}`; v2 and 1A exports also accepted), dependency-free validation, merge (id and same-food-same-time de-duplication) or replace in one Dexie transaction, delete-all, `navigator.storage.persist()`.
- **Data protection (Dexie v7).** One new table, `recovery` (`slot`, `at`, `payload`): backup payloads, never exported. Decisions:
  - *One inventory.* JSON files, encrypted files and recovery copies all come from the same reader in `backup.ts`, run in one read transaction, and all include `mealDrafts`. No second storage system.
  - *Standard JSON is the default* (owner decision, 2026-12-25), with a notice that it is readable. Password protection is opt-in.
  - *Encrypted file (`vault.ts`).* One JSON header line (format, version, cipher, KDF, iterations, schema, salt, IV), authenticated as GCM additional data, then ciphertext and tag. New salt and IV per file. Changing any parameter needs a new header version. Passwords are never stored; a non-extractable key handle stays in memory only.
  - *Recovery copies.* Three rotating daily slots and one pre-restore slot, at most 15 M characters each and 40 M for the set (the pre-restore copy is not size-limited: if it can't be written, the restore aborts). A state with unreadable records never replaces a good copy. No images are stored in the database, so copies hold none.
  - *Restore.* One transaction over all tables, including the pre-restore copy. An unfinished meal on the device is never replaced.
  - *Folder backups (`folderBackup.ts`).* File System Access API only. Each write is a new timestamped file, read back before success is recorded; a failed one is removed and nothing else is touched. Only after verification are older files of the same day, empty leftovers, days beyond 30 and files over 300 MB (keeping three) removed, and only this device's `prosper-auto-` files. Weekday-named files from the first release are left alone. Nothing is written for an empty or unreadable database. The folder handle and setup are device-only settings; a protected setup never falls back to plain files. One save at a time across tabs (Web Locks). No cloud APIs, service-worker jobs or sync.
  - Origin of the format and folder approach: commit `362c120` (branch `work`), adapted.
- 1H adds no tables: settings `coach` (validated, backed up) and `coachHistory` (device-only, excluded from backups and kept on replace-restore). Backup stays v4.
- `genericFoods.json` — 2,488 generic USDA foods (SR Legacy and FNDDS), lazy-loaded, generated by `tools/build-generic-foods.mjs` from the curated catalogue `tools/data/generic-catalogue.mjs` (FDC ids pinned), the 1C Food-101 records and a rule-based selection (`tools/data/usda-selection.mjs`, ids `usda-<fdcId>`). `genericFoods.baseline.json` pins the earlier 251 ids and values for tests. Each food: id (= recognition vocabulary id where linked), name, aliases, category, dataset + FDC id, optional `f101`, basis per 100 g or per 100 mL (drinks), nutrients (absent = unknown), water, household portions.

UI reads through `useLiveQuery`, so screens update when data changes.

## Services (`src/services`)

All on-device except the consented Open Food Facts lookup. Implementations are registered once in `src/main.tsx` via `registerServices()`; the UI reaches them only through `getServices()`.

| Service | Implementation | Notes |
|---|---|---|
| `CameraService` | `camera/browserCamera.ts` | `getUserMedia`, rear camera preferred (`facingMode: environment`), typed `CameraError` (permission-denied / unsupported / in-use), `sampleFrame()` for cheap downscaled frames, `captureFrame()`, `pickPhoto()` (OS gallery/camera picker) |
| `BarcodeService` | `barcode/browserBarcode.ts` + `barcode/ean.ts` | Native `BarcodeDetector` when present (Android Chrome); otherwise the EAN-13/EAN-8/UPC-A scanline decoder ported from NutriLens (MIT). Only check-digit-valid codes; `gtin` normalised to GTIN-13 (UPC-E expanded) |
| `FoodRecognitionService` | `recognition/onnxFoodRecognition.ts` + `recognition.worker.ts` | Two optional models (`models.ts`): Everyday foods (SigLIP 2 zero-shot) and Prepared dishes (Swin Food-101). Per-model download / remove / status, fused ranked candidates |
| `NutritionDatabaseService` | `nutrition/localNutritionDb.ts` + `nutrition/openFoodFacts.ts` | `lookupBarcode(gtin, {allowNetwork, consentOnce})`: device cache → consent check → offline check → client rate limit (10/min, 1/s) → OFF API v2 → mapping (adapted from NutriLens, MIT) → cache. Typed results: found / not-found / needs-consent / offline / rate-limited / error. `genericForLabel(labelId)` for Food-101 → USDA; `saveProduct()` for label scans; `search(query)` over journal history, saved products and generic foods (offline) |
| `OcrService` | `ocr/tesseractOcr.ts` | Tesseract.js, lazy `import()`, self-hosted assets under `public/ocr/`, LSTM-only English model; `prepare()` / `recognize()` |

### Scanner loop (`features/scan/useScanner.ts`)

```
every 250 ms (only while the Scan screen is visible and not paused):
  64 px sample → 32×32 luma thumbnail → motion vs previous tick, brightness
  960 px sample → barcode detect
      hit → native: accept; software: accept on 2nd identical read
            same code as shown → ignore; dismissed code → ignored 4 s
            → pause sampling, show barcode card
  recognition only when: model ready AND still for ≥2 ticks AND scene changed
  since the last inference AND ≥1.5 s since last inference/barcode AND not dark
      → 448 px centre square → worker → suggestions → pause while shown
label mode instead (no barcode or recognition): still for ≥3 ticks AND scene
  changed since the last read AND ≥2 s gap → 1600 px frame → OCR → parse
      ≥4 values → show; else hint "Fill the frame with the label"
camera released on leaving the screen and whenever the page is hidden
```

The shutter button and gallery picker run the same barcode → recognition path (or OCR in label mode) on a single still. Nothing is logged until the user confirms in the form. Recognition itself never supplies nutrients: after confirmation, a generic USDA record (estimates) is used where one maps reliably.

### Meals and Complete Plate (`domain/meal.ts`, `data/mealRepository.ts`, `features/scan/MealBuilder.tsx`)

- A meal is a set of ordinary journal entries sharing `meal.id`; meals store no totals, so summaries (which sum entries) never double count. `groupEntries` groups them for display (`ui/EntryList.tsx GroupedEntryList`).
- The unfinished meal (`MealDraft`: id, time, occasion, items of `EntryDraft`) lives in the `mealDrafts` table (Dexie v3, device-only) and is written on every change (`features/scan/useMealDraft.ts`).
- `saveMeal` runs one transaction over `journalEntries` and `mealDrafts`: puts each item as an entry whose id is the item key (idempotent), deletes entries removed while editing, clears the draft. `deleteMeal` / `mealForEditing` work only on that meal's entries.
- Logging mode (`settings.loggingMode`) only changes what the entry form's submit does on Scan (`EntryForm onSubmitDraft`): save now, or add to the meal.
- Complete Plate: `features/scan/plateAnalysis.ts` keeps one `ImageBitmap` in memory, crops the whole square and five regions (`services/recognition/plate.ts PLATE_REGIONS`) to 336 px and calls the existing `recognize` sequentially; `mergePlate` turns region answers into distinct items (top answer per region, same-label merge, IoU suppression, mixed-dish rule). No additional model.

### Recognition pipeline

1. Model files live at `public/models/everyday/` and `public/models/food101/` (git-ignored), produced by `tools/fetch-model.mjs`: pinned Hugging Face revisions, SHA-256 check, split into 10 MB parts with per-part SHA-256 in `manifest.json`. The everyday manifest also names `embeddings.bin` (float16 text embeddings for the 262-label vocabulary, built by `tools/recognition/build-embeddings.mjs` and committed) plus SigLIP's `logitScale`/`logitBias`. CI runs it before `vite build`, so models deploy with the site.
2. Download happens on the page (`modelStore.downloadModel`) only when the user asks (Settings → Recognition or Scan's download button): each part is verified and cached in Cache Storage (`prosper-models-v1`), resumable. When a deployment changes a manifest, only files whose size or digest changed are replaced (`staleFiles`); 1B parts without per-part digests are kept while the model is unchanged. Before each start, `syncModel` compares the cached manifest with the deployed one (online only) so labels, embeddings and app code never drift apart. `deleteModel` removes a model's parts and embeddings. Nothing downloads at startup.
3. The worker loads each installed model on its own: bytes → session → one warm-up inference. WebGPU is tried when an adapter exists; any WebGPU failure (runtime import, session, warm-up or a later frame) falls back to WASM for that model. A model that still fails is reported (`failed` / `model-failed`) and skipped; the other keeps working. The worker posts `loading <key>` before each model so a worker crash (typically memory) is attributed to that model, which is then skipped and the rest restarted once. Failures (and WebGPU failure) are remembered on the device (`localStorage` `prosper.recognition.device`, reset per build) so nothing is retried automatically; Retry (Scan, Settings) and Repair (Settings: delete + re-download that model) clear it. Runtime single-threaded on GitHub Pages.
   - Cadence: Everyday foods runs on every analysed frame; Prepared dishes only when Everyday foods' top 5 include a Food-101 dish and the view is food (`seesDish`). Plain foods, drinks and non-food scenes cost one inference.
4. Heads: Food-101 Swin (448 px centre square → 224 px, ImageNet normalisation → softmax over 101 classes) and SigLIP 2 vision tower (256 px, mean/std 0.5 → `pooler_output` → normalised → cosine with label embeddings × scale + bias → softmax over the vocabulary).
5. Fusion (`fusion.ts`): Food-101 classes map onto vocabulary ids; when both models ran on a frame the distributions are mixed 50/50, otherwise the one that ran is used alone. Non-food probes are summed into `nonFood`; `isFood` needs top ≥ 15 % and non-food < 50 %.
6. Output: top-5 `RecognitionCandidate`s with `labelId`, optional `f101` and `foodRef` (generic food id). UI wording bands: ≥ 60 % "Looks like", ≥ 30 % "Might be", else "Not sure — maybe". Always labelled "Suggestion".

Confirmed identifications are stored with `identification.method: 'recognition'`, `status: 'confirmed'`, the confidence for the chosen label, `externalIds` `prosper-recognition/<id>` (and `food-101/<class>` when it is a Food-101 class) and a `recognition` provenance record. Foods picked from search use `method: 'search'` with the source and id. Barcode entries (scanned or typed) store `gtin` and a `barcode` provenance record.

## Appearance

Themes (1E) are data: `styles/themes.ts` defines each theme as two palettes (light, dark) of the same semantic tokens — backgrounds, surfaces, text (primary / muted / faint), borders, primary (buttons, links), accent, navigation, success / warning / error, estimated marker, badges and `chart-1..3` for future indicators. `app/useAppearance.ts` resolves the appearance (System / Light / Dark, independent of the theme), sets `data-theme` (colour-scheme) and writes the theme's `--color-*` properties on `<html>`; both are mirrored to `localStorage` and applied by an inline script in `index.html` before first paint. `styles/tokens.css` holds the shared spacing, radii and type plus Botanical as the static fallback (a test keeps them identical). Components only use `var(--color-*)`; camera-overlay colours (over live video) are fixed by design. Adding a theme = one entry in `THEMES`; `themes.test.ts` checks that every token exists and WCAG AA text contrast. Themes: Botanical (default), Golden Hour, Open Air. Headings use a system serif stack; body text a system sans. No in-app branding header.

### Design system (1I-A)

Three independent settings, all in IndexedDB settings (backed up) and mirrored to localStorage for first paint: **theme** (`theme`), **appearance** (`appearance`: system / light / dark) and **view** (`view`: visual / data). Any combination is valid.

- **Theme = data.** `ThemeDefinition` in `styles/themes.ts` has `light` and `dark` palettes (the semantic `--color-*` tokens, now including `decor-1..5`, the tints used only by artwork) and a `style`: heading font, weight and tracking, radii (`--radius-sm/md/lg`) and card shadow per mode, plus an `art` pack id. `allThemeVariables()` = colours + style. Botanical, Golden Hour and Open Air keep their 1E palettes and share `CLASSIC_STYLE` with no art. Floral bundles Playfair Display (one 23 KB latin woff2, OFL, `src/assets/fonts/`, precached; declared in `global.css`). Alpine uses the system sans.
- **Art packs** (`src/ui/art/`): `floral.tsx` and `alpine.tsx`, original hand-written SVG, each with a header scene (`Top`) and a page-foot scene (`Foot`); `index.tsx` maps ids to packs and renders `ArtTop`, `ArtFoot` and the `ArtThumb` previews in the theme picker. Artwork is coloured only by `var(--color-decor-*)`, so dark mode and future recolourings need no new files; it lives in `aria-hidden`, `pointer-events: none` layers behind content (`.art--top` absolutely positioned under the page header with a fade mask; `.art--foot` at the end of the content column, behind the navigation). Never screenshots or mock images.
- **Views** are CSS-first. `<html data-view>` switches a set of view tokens (`--space-*`, `--card-pad`, `--title-size`, `--card-title-size`, `--meter-h`, `--art-top-h`, `--art-top-opacity`) and view rules on the shared classes: Visual (default) = roomier spacing, larger serif or bold numbers, illustrated summary tiles with icons, entries as individual cards, full art; Data = compact spacing, numbers-first tiles as a bordered grid, entries and nutrients as table rows with tabular figures, art reduced and the foot scene hidden. Both views render the same components and data; no page has two implementations. `ui/ViewToggle.tsx` is the one switch, in the shell's top bar (same place on every screen) and in Settings → Appearance.
- **No flash.** The pre-paint script in `index.html` applies `prosper.themeVars` (colour and style variables), `prosper.themeMeta` (`data-palette`, `data-art`), `prosper.view` (`data-view`) and the appearance before the bundle loads. `AppShell` reads settings with `useLiveQuery` and passes `ready=false` to `useAppearance` until IndexedDB answers, so the defaults never overwrite the pre-painted theme; the art layer uses `data-art` until then.
- **Global CSS** keeps the 1A–1H class vocabulary; the 1I-A layer at the end of `global.css` restyles it through tokens (cards, buttons, inputs, floating navigation with an active pill, disclosure summaries with an info marker, tables, meters, fieldsets, links). Screens were not rewritten; the only markup changes are icons in the day-summary tiles, the Today logging actions moved above the summary, and one disclosure on Science & Data Sources.

**Adding a theme:** add a `ThemeDefinition` (both palettes, all tokens; the contrast test checks text, muted text, primary, accent, badge, tinted surfaces and nav), reuse `CLASSIC_STYLE` or give a style, and either `art: 'none'` or an existing pack. A new pack is one file in `src/ui/art/` exporting `Top` and `Foot` (decor tokens only) plus an entry in `ART`. No screen changes. Keep artwork pale behind the header text (titles reserve 22% on the right in illustrated themes), and test light and dark.

## PWA and deployment

- Manifest: name, icons (192, 512, 512 maskable), `display: standalone`, theme `#2f6b4f`, background `#fbf8ef`, scope/start URL = base path.
- Service worker: Workbox precache of the built shell, SPA fallback to `index.html`. **Updates never take over a running page**: a new version installs in the background and waits (no `skipWaiting`/`clientsClaim`), so the running version keeps its own precached scripts and workers. `src/app/appUpdate.ts` checks at start, on return to the foreground and hourly; a waiting version is applied immediately if the app has not been touched since it opened, otherwise offered (banner outside Scan; Settings → About → Update now). Applying posts `SKIP_WAITING` and reloads; IndexedDB, `localStorage`, model and OCR caches are never cleared. A missing chunk (`vite:preloadError`) or a worker script that fails to load triggers an update check. Settings → About shows the build id (`__APP_BUILD__`, commit SHA in CI) and **Check for updates**.
- Base path defaults to `/prosper/` (project Pages site); CI sets it from the repository name; `BASE_PATH` overrides.
- Model parts, runtime `.wasm` files and OCR assets (`/ocr/`) are not precached with the shell; the model is cached by the app after opt-in, the wasm and OCR files by the service worker on first use.
- GitHub Pages cannot set COOP/COEP headers, so ONNX Runtime runs single-threaded there.

## Capacitor readiness

Hash routing, no server dependencies, `BASE_PATH=./` builds and service interfaces that hide the platform make a Capacitor shell additive. Expected native adapters: Camera, barcode (ML Kit / VisionKit), and file export via Share. IndexedDB persists inside the WebView; consider a SQLite-backed store later if WebView storage eviction proves a problem.

## Security and privacy

- No credentials, tokens or personal data in the repository; `.gitignore` excludes `.env*`, exports and reference archives.
- The only third-party request is the Open Food Facts product lookup: off until the user consents, sends only the barcode number, no cookies or referrer. No analytics.
- Backups are produced locally: readable JSON by default, with a notice, or password-encrypted `.prosper` files if chosen; on request, or hourly to a folder the user chose. Restore validates before writing. The database and recovery copies are not encrypted.
