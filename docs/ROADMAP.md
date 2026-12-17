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

## 1D-A — Expanded Intelligence ✅

- US customary / metric display and input (canonical storage unchanged).
- 251 generic USDA foods (SR Legacy + FNDDS): produce, meats, grains, dairy, nuts, legumes, drinks, snacks, cooked ingredients, 87 Food-101 dishes.
- Offline food search (history, saved products, generic) with aliases and typo tolerance; manual barcode entry.
- Everyday-foods recognition (SigLIP 2, Apache-2.0) alongside Food-101, fused; model management in Settings.

## 1D-B — Complete Plate (next)

- Multi-food detection, meal confirmation, portion estimation.
- Tune fusion weights, thresholds and cadence from owner testing.

## 2 — Broader capture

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
