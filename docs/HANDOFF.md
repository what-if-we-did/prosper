# Handoff — after Assignment 1B (First Sight)

## State

Everything from 1A still works (Today, Journal, Settings, manual logging, water, export/delete, persistence). 1B adds a live camera scanner on the **Scan** tab.

| Area | Status |
|---|---|
| Live camera | Rear camera preferred; live preview; permission-denied / no camera / in-use messages with retry; camera released when leaving Scan or when the page is hidden |
| Automatic sampling | 250 ms ticks of tiny frames; recognition only when the view is still and has changed since the last inference; paused while a result is shown |
| Barcodes | EAN-13, EAN-8, UPC-A (and UPC-E via the native detector). Check-digit validated, GTIN-13 normalised, de-duplicated (same code ignored while shown and 4 s after dismissal; software reads must agree twice) |
| Product lookup | `NutritionDatabaseService.lookupBarcode(gtin)` is called by the barcode card and currently returns null → "Product details aren't available yet". **1C plugs in here.** |
| Food recognition | Opt-in one-time download (93.3 MB, disclosed with size and Wi-Fi advice), progress bar, cached and SHA-256-verified, Web Worker inference, ranked top-5 suggestions, alternatives as chips |
| Confirm flow | "Use this" / pick an alternative / "Something else" opens the log form pre-filled with the name only. Nothing is logged without "Add to journal"; no nutrients are ever filled in |
| Manual capture | Shutter analyses the current view now; gallery button analyses a chosen photo; pencil opens manual logging |
| Appearance | System / Light / Dark in Settings; approved palette; no in-app brand header |
| Privacy | Frames processed in memory only; never uploaded or saved; model served from the app's own origin |

## Selected model

**Swin-Base fine-tuned on Food-101, int8 ONNX** (`onnx-community/swin-finetuned-food101-ONNX`, revision `e5e50bf…`, Apache-2.0).

- Why: highest documented accuracy among browser-ready food classifiers (92.1 % top-1 reported; NutriLens measured 90.2 % on its validation sample with this exact int8 file), proven in the NutriLens browser pipeline, permissive licence. MobileCLIP (open vocabulary) was rejected on licence grounds; the smaller q4f16 export fails to load in ONNX Runtime (NutriLens finding); q4 (60 MB) is untested and deferred to 1D.
- Download: 93.3 MB model + ONNX Runtime wasm (14.8 MB, ≈3.9 MB gzipped; 28.7 MB / ≈7.3 MB gzipped on WebGPU-capable devices). One time, then offline.
- Capability: one food per photo, 101 dish classes (Food-101: e.g. pizza, hamburger, sushi, ramen, salads, desserts). **Not covered:** raw fruit and vegetables, plain staples (rice, oats, chicken breast), drinks, packaged products (use the barcode), most home-cooked mixed plates.

## Validation performed (headless Chromium, fake camera)

- `npm run lint`, `npm test` (12 tests: 1A regressions + barcode decoder), `npm run build`.
- Camera: start, live stream, release on leaving Scan (tracks `ended`), release on hidden page, permission denied message, no-camera message.
- Barcode: an EAN-13 on the live feed detected in ~0.9 s, one card only, not re-shown within the cooldown after dismissal, re-detected after it; logging stores `gtin`, barcode provenance, empty nutrients.
- Recognition smoke test: consent → download with progress → worker on WASM → a Food-101 hamburger photo on the live feed recognised automatically as "Hamburger, 99 %" in ~7.9 s including download; after reload, loaded from cache with no prompt (~3.8 s to first result). Choosing an alternative stored its true low confidence.
- Layout: 390 px phone viewport, no horizontal overflow on any tab, light and dark.

**Not verified:** real phones (iOS Safari, Android Chrome), the native `BarcodeDetector` path, WebGPU execution, real-world lighting/angles, inference speed on mobile CPUs (NutriLens measured ~1.4 s median per image on desktop CPU; expect several seconds on mid-range phones, single-threaded on GitHub Pages), recognition accuracy beyond the single smoke-test image, the GitHub Actions run itself.

## Owner acceptance test (phone)

1. Enable Pages once (Settings → Pages → Source: GitHub Actions), merge, open the site on your phone, and add it to the Home Screen.
2. Open **Scan** → allow the camera. Expect a live rear-camera view and "Point at food or a barcode".
3. Point at a packaged product's barcode. Expect a gentle vibration (Android) and a card with the 13-digit number. Tap **Scan again**: the same barcode should not pop straight back. **Log this product** → type a name → **Add to journal** → check **Journal**.
4. Tap **Download (93 MB)** on Wi-Fi. Expect a progress bar, then recognition starts by itself.
5. Point at a plated dish (pizza, burger, fries, salad, sushi…) and hold still. Expect "Looks like / Might be …" with alternatives. Tap an alternative or **Use this** → confirm → it appears in the journal with no nutrition values.
6. Point at something that isn't food: expect "No food recognised" or a low-confidence "Not sure — maybe…", never a confident claim.
7. Leave the Scan tab: the phone's camera indicator should turn off. Re-open Scan: no download prompt this time.
8. Settings → Appearance: try Light, Dark and System.
9. Deny camera permission (browser settings) → Scan shows how to re-enable; gallery and pencil still work.

## Where to plug in Assignment 1C

1. Implement `NutritionDatabaseService` in `src/services/nutrition/` and register it in `src/main.tsx`.
2. `BarcodeResult` in `src/features/scan/ScanPage.tsx` already calls `lookupBarcode(gtin)` and uses `product.name`; extend it to offer servings and pass nutrients (with provenance) into the form.
3. For recognition, map Food-101 `labelId` (stored in `externalIds` as `food-101`) to database foods.
4. Add a pure `scaleProfile(record, grams)` in `src/domain` that preserves certainty (database values `verified`, portion-derived amounts `estimated`).

## Conventions

- Never write a nutrient as `0` unless it is knowably zero; recognition never supplies nutrients.
- Automated identification is a *suggestion* until the user confirms; store the model's confidence for the label actually chosen.
- Camera frames: memory only. Do not add image persistence without an explicit, opt-in user setting.
- Model files are never committed: change the pinned revision/hash in `tools/fetch-model.mjs` (CI cache key follows that file).
- Schema changes: new Dexie `version(n)` with `upgrade()`.
- Use `import.meta.env.BASE_URL` for static asset URLs.

## Known limitations

- Food-101 vocabulary only; no non-food class (low confidence stands in for "not food").
- Confidence bands (60 / 30 / 15 %) are provisional and uncalibrated (temperature 1).
- WebGPU path is attempted automatically but unvalidated; if it misbehaves, set `preferGpu: false` in `onnxFoodRecognition.ts`.
- No way to delete the downloaded model from Settings yet (clearing site data removes it).
- iOS Safari may evict the cached model for sites not added to the Home Screen.
- Largest deployed file is the 28.7 MB WebGPU runtime wasm; the site totals ~132 MB (well within the GitHub Pages 1 GB limit).
- Food-101 training data is research-licensed; review before commercial release.
- Earlier 1A limitations (no entry editing, no import) still apply.
