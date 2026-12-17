# Roadmap

Each assignment ends with a buildable, deployable app. Guardrails in [VISION.md](VISION.md) apply throughout.

## 1A — Foundation ✅

React + TypeScript + Vite PWA, GitHub Pages deployment, bottom navigation (Today, Scan, Journal, Settings), journal data model with certainty and provenance, Dexie persistence, manual logging, quick water, export/delete, service contracts, documentation, NutriLens reference review.

## 1B — First Sight ✅

- Live camera scanner (rear camera, permission/unavailable handling, release on leave/hide, gallery and manual capture).
- Continuous retail barcode reading (native `BarcodeDetector` + ported JS EAN/UPC decoder), de-duplicated.
- Opt-in on-device food recognition: Swin-Food101 int8 via ONNX Runtime Web in a worker, cached, with progress; ranked suggestions, confirm or correct, never auto-logged.
- Light / Dark / System appearance with the approved palette.

## 1C — Intelligent Capture ✅

- Barcode → Open Food Facts product data (consented, rate-limited, attributed, cached on device); offline fallback.
- On-device label OCR (Tesseract.js) with a deterministic US Nutrition Facts parser, auto-capture and correction.
- Food-101 suggestions linked to generic USDA records (estimates, typical portions).
- Entry editing with recalculation, recent foods, versioned backup/restore.

## 1D — Recognition validation and breadth

- Owner real-world testing feedback; tune thresholds and sampling cadence.
- Measured evaluation of int8 vs smaller variants (q4 60 MB) on device; temperature calibration.
- Broaden beyond Food-101 (fruit, vegetables, plain staples): needs a permissively licensed open-vocabulary or larger-vocabulary model; review licences first.
- Then multi-food segmentation and portion estimation.

## 2 — Food search and broader capture

- Name search over saved products and generic foods; manual barcode entry.
- Label OCR for non-US formats (EU per-100 g tables, other languages).

## 3 — Nutritional awareness

- Descriptive day/week views of energy, protein, carbohydrate, fluids and selected micronutrients, with completeness shown.
- Age-appropriate reference values (adolescent DRIs, not adult %DV).
- Training-context views (fuelling around sessions).

## 4 — Passive coaching

- Gentle, rule-based observations about fuelling and recovery. No chatbot, no scores, no restriction.

## Platform track (parallel)

- Capacitor shell (iOS/Android) with native camera and barcode adapters.
- Optional encryption for backup files.
