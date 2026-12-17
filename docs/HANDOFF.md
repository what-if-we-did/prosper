# Handoff — after Assignment 1C (Intelligent Capture)

## State

Everything from 1A/1B still works: camera, barcode reading, on-device Food-101 recognition (model unchanged), journal, appearance and offline use. 1C turns scans into nutrition.

| Area | Status |
|---|---|
| Barcode → product | `NutritionDatabaseService` (`services/nutrition/localNutritionDb.ts`): device cache first, then Open Food Facts **only with consent** ("Look up" once / "Always" / Settings: Ask, Always, Never). Card shows name, brand, pack size, key nutrients per label serving, ingredients and ODbL attribution. Successful lookups are cached on the device (`products` table) and work offline afterwards |
| No product data | Not found / offline / rate-limited / error each say so and offer **Scan label** (creates a local product for that barcode) or **Log manually** |
| Label OCR | Tesseract.js 7 on device, lazy-loaded on first use of **Label** mode. Auto-captures when the view is still and at least 4 values parse; the shutter or gallery reads on demand. Shows the values read, then an editable review. Images stay in memory and are never uploaded or kept |
| Label parser | `domain/labelParser.ts`: serving size, servings per container, energy, fat (total/saturated/trans), cholesterol, sodium, carbohydrate, fibre, total and added sugars, protein, vitamins and minerals with g/mg/mcg. Per-100 g/ml normalisation from the printed weight, else per serving. %DV-only lines stay unknown; "<1g" is an estimate; implausible panels are downgraded to estimates with a warning |
| Food-101 → nutrition | 72 labels map to generic USDA FNDDS records (`src/data/genericFoods.json`); confirming a suggestion opens the form with typical portions. Values and typical portions are always **estimates**; the 29 labels without a reliable record leave nutrients unknown |
| Entry form | `features/journal/EntryForm.tsx` replaces QuickAddForm for new, scanned, re-logged and edited entries: name, amount × portion (label serving / typical portions / grams) with ½–2 quick chips, time, meal, nutrients that follow the portion, "Adjust values" for corrections, fluid, training context |
| Editing | Tap any entry on Today or Journal: change name, amount, portion, meal, time or nutrients; nutrients recalculate from the stored per-100 g reference (or by ratio for older entries); provenance and certainty are kept; Delete is there too |
| Re-logging | Today shows recent distinct foods as chips; one tap opens the form pre-filled for "now" |
| Backup / restore | Settings → **Data & Privacy**: Back Up Data (versioned JSON; journal incl. hydration, preferences, saved products; no models/caches), last backup date, Restore Data with Merge (skips duplicates) or Replace (confirmed). Fully validated before writing, one transaction, 1A exports accepted |

## Data sources and limits

- **Open Food Facts** API v2 `GET /api/v2/product/{gtin}` with a field list. Free, no key; ODbL with attribution shown on every product card and stored in provenance. Published limit for product reads is 100/min per IP; Prosper limits itself to 10/min and 1/s per device. Browsers cannot set the `User-Agent` OFF asks for, so requests are anonymous (`credentials: omit`, no referrer). Only the barcode number is sent.
- **USDA FNDDS** (public domain) via NutriLens's compiled table (MIT). Only entries NutriLens marked USDA-verified or kept on review were taken; every entry its AI-assisted overlay modified was excluded. Regenerate with `node tools/build-generic-foods.mjs <nutrilens-checkout>` (the checkout is never committed).
- No paid services, credentials or servers.

## OCR implementation and size

`services/ocr/tesseractOcr.ts`: `tesseract.js` loaded with dynamic `import()`, LSTM-only engine, English `4.0.0_best_int` model, grey + contrast-stretched frames up to 1600 px. Assets are self-hosted under `public/ocr/` (copied from `node_modules` by `tools/copy-ocr-assets.mjs` on `predev`/`prebuild`; git-ignored) and cached by the service worker (`prosper-ocr-v1`) on first use. Per device: worker 0.1 MB + one 3.9 MB core (SIMD / relaxed-SIMD / plain chosen automatically) + 3.0 MB language data ≈ **7 MB**, downloaded only when Label mode is first used. App shell grew by ~13 KB gzipped.

## Validation performed

- `npm run lint` clean, `npm test` 33 tests (1A/1B regressions; label parsing on 2016+, classic and drink labels; unit conversion; product/generic scaling and certainty; quantity edits; manual corrections; OFF mapping, consent, caching, not-found/offline/rate limit; backup round trip, merge de-duplication, 1A format, invalid rejection, failed restore writes nothing), `npm run build`.
- One headless Chromium smoke test (fake camera, OFF mocked): barcode → consent prompt (no request before it) → product card → log → edit to 2 servings → 162 kcal (doubled) → recent chip → label photo read on device (15 values, ~1 s) → review → log → backup → delete all → restore (replace) → newer-version backup rejected; no page errors.

**Not verified:** real phones and real packaging (OCR accuracy on curved, glossy or small labels), live Open Food Facts responses (blocked in this environment; mapping tested with fixtures), the auto-capture threshold in practice, iOS storage behaviour for the OCR cache.

## Owner acceptance test (phone)

1. Merge, open the site, add to Home Screen.
2. **Scan** a packaged product's barcode → "Look up online?" → **Look up**. Expect product name, brand, nutrients per serving and "© Open Food Facts contributors (ODbL)". **Log** → check amount ×½/1/2 changes the nutrients → **Add to journal**.
3. Scan the same barcode in airplane mode: it opens instantly from the device.
4. Scan an unknown or local product → **Scan label** → point at the Nutrition Facts and hold still (first time: ~7 MB download). Expect "Nutrition label · N values". **Review & log**: name it, fix any value via **Adjust values**, save. Scan the barcode again: it now shows your product.
5. Switch to **Label** mode directly and use the shutter or gallery on a label photo.
6. Recognise a dish (e.g. pizza) → **Use this**. Expect "~" estimated values, typical portions and "Typical values · estimate". Try a dish without a record (e.g. takoyaki): values show "—".
7. **Today** → tap an entry → change amount, meal and time → Save: totals update. Tap a recent-food chip to log it again.
8. **Settings → Data & Privacy** → **Back Up Data** (file downloads; "Last backup" updates). **Restore Data** with that file → **Merge**: "skipped N already here". Try Replace (asks to confirm).
9. Light / Dark / System still look right on every new card.

## Conventions

- Never write a nutrient as `0` unless it is knowably zero; recognition never supplies nutrients itself.
- Entries keep a per-100 g `reference` when one exists; edit through `domain/entryDraft.ts` so certainty rules stay in one place (generic data and typical portions → estimated; label/product values with a label serving or weighed grams → verified).
- External requests: consent-gated, barcode number only, rate-limited, attributed.
- Camera frames and label images: memory only.
- Schema changes: new Dexie `version(n)`; journal `schemaVersion` 2 adds optional `reference` (v1 entries remain valid). Backup format version 2.

## Known limitations

- OCR is English and US-format only; dual-column and horizontal labels may parse partially (the review step catches it). %DV-only vitamins and IU amounts are left unknown.
- No product search by name and no manual barcode entry yet; the local `search()` only covers saved products and generic foods.
- Generic USDA records are single representative dishes (e.g. "hamburger" → fast-food cheeseburger).
- Open Food Facts data quality varies; implausible records are shown as estimates with a warning in provenance.
- Backups are unencrypted JSON. Restore does not import the recognition model or caches (by design).
- Earlier 1B limitations (Food-101 vocabulary, uncalibrated confidence, no "remove model" control) still apply.
