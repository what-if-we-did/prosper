# Roadmap

Each assignment ends with a buildable, deployable app. Guardrails in [VISION.md](VISION.md) apply throughout.

## 1A — Foundation ✅

React + TypeScript + Vite PWA, GitHub Pages deployment, bottom navigation (Today, Scan, Journal, Settings), journal data model with certainty and provenance, Dexie persistence, manual logging, quick water, export/delete, service contracts, documentation, NutriLens reference review.

## 1B — Barcode capture and food data

- `CameraService` over `getUserMedia` with `<input capture>` fallback.
- `BarcodeService`: native `BarcodeDetector` → TypeScript port of NutriLens's EAN/UPC decoder (MIT, attributed).
- `NutritionDatabaseService` with an offline food table derived from USDA FoodData Central (public domain), keeping FDC ids as provenance.
- Barcode product lookup: decide between an Open Food Facts bundled subset (ODbL obligations) and online lookup with user consent (see [NUTRILENS_REVIEW.md](reference/NUTRILENS_REVIEW.md)).
- Port NutriLens Open Food Facts unit mapping and plausibility checks.
- Scan → confirm → serving picker → journal flow; "create this food" when a code is unknown.
- Food search in manual logging; edit entry screen.

## 2 — Nutrition label reading

- Evaluate on-device OCR options (licence, size, iOS performance).
- `NutritionLabelParser` (pure TS) with verified values from the label and explicit warnings.

## 3 — Photo recognition (opt-in)

- On-device recognition via ONNX Runtime Web, models downloaded only after explicit opt-in and cached.
- Suggestions are `suggested` until confirmed; portions are `estimated` with ranges.
- Resolve model licensing first (see review).

## 4 — Nutritional awareness

- Descriptive day/week views of energy, protein, carbohydrate, fluids and selected micronutrients, with completeness shown.
- Age-appropriate reference values (adolescent DRIs, not adult %DV).
- Training-context views (fuelling around sessions).

## 5 — Passive coaching

- Gentle, rule-based observations about fuelling and recovery. No chatbot, no scores, no restriction.

## Platform track (parallel)

- Capacitor shell (iOS/Android) with native camera and barcode adapters.
- Optional encrypted backup/restore file.
