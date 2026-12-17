# Architecture

## Stack

| Concern | Choice | Why |
|---|---|---|
| UI | React 19 + TypeScript | Mainstream, typed, Capacitor-friendly |
| Build | Vite 8 | Fast builds, first-class PWA plugin |
| Routing | React Router (`HashRouter`) | Works on GitHub Pages (no rewrites), in an installed PWA and in a Capacitor WebView |
| Persistence | IndexedDB via Dexie 4 + `dexie-react-hooks` | Local-first, reactive queries, versioned schema migrations |
| PWA | `vite-plugin-pwa` (Workbox `generateSW`, auto-update) | Precached app shell, offline launch, installable manifest |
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

All on-device. Implementations are registered once in `src/main.tsx` via `registerServices()`; the UI reaches them only through `getServices()`.

| Service | Implementation | Notes |
|---|---|---|
| `CameraService` | `camera/browserCamera.ts` | `getUserMedia`, rear camera preferred (`facingMode: environment`), typed `CameraError` (permission-denied / unsupported / in-use), `sampleFrame()` for cheap downscaled frames, `captureFrame()`, `pickPhoto()` (OS gallery/camera picker) |
| `BarcodeService` | `barcode/browserBarcode.ts` + `barcode/ean.ts` | Native `BarcodeDetector` when present (Android Chrome); otherwise the EAN-13/EAN-8/UPC-A scanline decoder ported from NutriLens (MIT). Only check-digit-valid codes; `gtin` normalised to GTIN-13 (UPC-E expanded) |
| `FoodRecognitionService` | `recognition/onnxFoodRecognition.ts` + `recognition.worker.ts` | Swin-Base fine-tuned on Food-101 (int8 ONNX). Opt-in download, status stream, ranked candidates |
| `NutritionDatabaseService` | placeholder | `lookupBarcode()` is already called by the barcode result card — the Assignment 1C integration point |
| `OcrService`, `NutritionLabelParser` | placeholder | Not in scope yet |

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
camera released on leaving the screen and whenever the page is hidden
```

The shutter button and gallery picker run the same barcode → recognition path on a single still. Nothing is logged until the user confirms in the form, and the form only ever pre-fills the food name and identity — never nutrients.

### Recognition pipeline

1. Model files live at `public/models/food101/` (git-ignored), produced by `tools/fetch-model.mjs`: pinned Hugging Face revision, SHA-256 check, split into 10 MB parts plus `manifest.json` (labels from `config.json`, input size/mean/std from `preprocessor_config.json`). CI runs it before `vite build`, so the model is deployed with the site.
2. The worker loads parts cache-first from Cache Storage (`prosper-models-v1`), downloading only missing parts (resumable) and verifying SHA-256 after any download.
3. Runtime: `onnxruntime-web/webgpu` (WebGPU EP, falls back to WASM if session creation fails) when `navigator.gpu` has an adapter; otherwise `onnxruntime-web/wasm`. Threads only when cross-origin isolated (not on GitHub Pages → single thread). Runtime wasm is cached by the service worker on first use.
4. Preprocessing: centre square → 448 px (canvas) → antialiased bicubic 224 px → ImageNet normalisation → logits → softmax (temperature 1).
5. Output: top-5 `RecognitionCandidate`s. `isFood` is false below 15 % top-1. UI wording bands: ≥ 60 % "Looks like", ≥ 30 % "Might be", else "Not sure — maybe". Always labelled "Suggestion".

Confirmed identifications are stored with `identification.method: 'recognition'`, `status: 'confirmed'`, the model's confidence for the chosen label, `externalIds: food-101/<label>` and a `recognition` provenance record (model id). Barcode entries store `gtin` and a `barcode` provenance record.

## Appearance

`styles/tokens.css` defines semantic colour tokens for light (warm ivory, muted olive, soft sage) and dark (deep charcoal-green, muted botanical accents), with soft gold and slate blue accents. Headings use a system serif stack; body text a system sans. Settings → Appearance: System / Light / Dark, stored in IndexedDB and mirrored to `localStorage` so an inline script in `index.html` applies it before first paint. No in-app branding header.

## PWA and deployment

- Manifest: name, icons (192, 512, 512 maskable), `display: standalone`, theme `#2f6b4f`, background `#fbf8ef`, scope/start URL = base path.
- Service worker: Workbox precache of the built shell, auto-update, SPA fallback to `index.html`.
- Base path defaults to `/prosper/` (project Pages site); CI sets it from the repository name; `BASE_PATH` overrides.
- Model parts and runtime `.wasm` files are not precached with the shell; the model is cached by the app after opt-in, the wasm on first use.
- GitHub Pages cannot set COOP/COEP headers, so ONNX Runtime runs single-threaded there.

## Capacitor readiness

Hash routing, no server dependencies, `BASE_PATH=./` builds and service interfaces that hide the platform make a Capacitor shell additive. Expected native adapters: Camera, barcode (ML Kit / VisionKit), and file export via Share. IndexedDB persists inside the WebView; consider a SQLite-backed store later if WebView storage eviction proves a problem.

## Security and privacy

- No credentials, tokens or personal data in the repository; `.gitignore` excludes `.env*`, exports and reference archives.
- No third-party requests at runtime. No analytics.
- Export is user-initiated and produced locally.
