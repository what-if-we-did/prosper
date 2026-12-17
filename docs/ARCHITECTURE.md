# Architecture

## Stack

| Concern | Choice | Why |
|---|---|---|
| UI | React 19 + TypeScript | Mainstream, typed, Capacitor-friendly |
| Build | Vite 8 | Fast builds, first-class PWA plugin |
| Routing | React Router (`HashRouter`) | Works on GitHub Pages (no rewrites), in an installed PWA and in a Capacitor WebView |
| Persistence | IndexedDB via Dexie 4 + `dexie-react-hooks` | Local-first, reactive queries, versioned schema migrations |
| PWA | `vite-plugin-pwa` (Workbox `generateSW`, auto-update) | Precached app shell, offline launch, installable manifest |
| Lint / test | Oxlint, Vitest + fake-indexeddb | Fast, minimal configuration |
| Hosting | GitHub Pages via GitHub Actions | Free, static |

No backend. No runtime network calls other than loading the app itself.

## Directory structure

```
src/
  app/          App root, router, shell and bottom navigation
  features/     One folder per screen (today, scan, journal, settings)
  domain/       Pure TypeScript model and logic — no React, no IndexedDB
  data/         Dexie database, repositories, backup/export, hooks
  services/     Capability contracts (camera, barcode, OCR, recognition, nutrition DB) and registry
  ui/           Shared presentational components
  styles/       Design tokens and global CSS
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

`summary.ts` produces descriptive day totals — deliberately no targets or scores.

## Persistence (`src/data`)

- `db.ts` — `ProsperDatabase` (Dexie) v1 with tables `journalEntries` (indexes: `localDate`, `consumedAt`, `[localDate+consumedAt]`, `kind`, `food.gtin`) and `settings` (key/value).
  **Migrations:** add a new `this.version(n)` block with an `upgrade()`; never edit a shipped version.
- `journalRepository.ts` — add / update / delete / get, list by day and by date range.
- `settingsRepository.ts` — typed app settings with defaults.
- `backup.ts` — JSON export, delete-all, `navigator.storage.persist()` request.

UI reads through `useLiveQuery`, so screens update when data changes.

## Services (`src/services`)

Contracts for Assignment 1B onward, all on-device by design:

| Service | Contract | Planned first implementation |
|---|---|---|
| `CameraService` | `start()` → `CameraSession` (`stream`, `captureFrame()`, `stop()`), `pickPhoto()` fallback | `getUserMedia` + `<input capture>`; Capacitor Camera later |
| `BarcodeService` | `detect(image)` → `BarcodeDetection[]` with validated `gtin` | Native `BarcodeDetector`, fallback JS EAN/UPC decoder (port of NutriLens `@nutrilens/barcode`) |
| `NutritionDatabaseService` | `search`, `getFood`, `lookupBarcode` → `FoodRecord` (per-100 g, with provenance) | Bundled USDA-derived table; optional Open Food Facts table |
| `OcrService` + `NutritionLabelParser` | `recognize(image)` → text lines; `parse()` → `ParsedNutritionLabel` | Evaluate on-device OCR (see roadmap) |
| `FoodRecognitionService` | `prepare()` (opt-in model download), `recognize(image)` → candidates, regions, portions | ONNX Runtime Web models, later phase |

`registry.ts` holds the active implementations. Defaults are "not implemented" placeholders that report `availability()` honestly; 1B calls `registerServices({ barcode: …, camera: … })` at startup. `capabilities.ts` probes the browser without requesting permissions.

## PWA and deployment

- Manifest: name, icons (192, 512, 512 maskable), `display: standalone`, theme `#2f6b4f`, background `#fbf8ef`, scope/start URL = base path.
- Service worker: Workbox precache of the built shell, auto-update, SPA fallback to `index.html`.
- Base path defaults to `/prosper/` (project Pages site); CI sets it from the repository name; `BASE_PATH` overrides.
- GitHub Pages cannot set COOP/COEP headers, so multi-threaded WASM will be unavailable there (relevant to recognition later).

## Capacitor readiness

Hash routing, no server dependencies, `BASE_PATH=./` builds and service interfaces that hide the platform make a Capacitor shell additive. Expected native adapters: Camera, barcode (ML Kit / VisionKit), and file export via Share. IndexedDB persists inside the WebView; consider a SQLite-backed store later if WebView storage eviction proves a problem.

## Security and privacy

- No credentials, tokens or personal data in the repository; `.gitignore` excludes `.env*`, exports and reference archives.
- No third-party requests at runtime. No analytics.
- Export is user-initiated and produced locally.
