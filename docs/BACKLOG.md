# Backlog

Prioritised.

## Done in 1B

- [x] Camera service with permission, unavailable and in-use states; release on leave/hide.
- [x] Barcode service: native detector + TypeScript port of NutriLens EAN/UPC decoder; GTIN validation and normalisation; de-duplication.
- [x] Opt-in on-device food recognition with cached, verified model and progress.
- [x] Scanner: automatic recognition, alternatives, confirm/correct, manual and gallery capture, manual fallback.
- [x] Light / Dark / System appearance.

## Done in 1C

- [x] Open Food Facts barcode lookup (consent, cache, rate limit, attribution, offline fallback) and NutriLens OFF mapping + plausibility checks.
- [x] Generic USDA records for 72 Food-101 labels.
- [x] Label OCR + parser; label scan creates a local product.
- [x] Entry editing, meal occasion, portion selector, recent foods, micronutrients in the form.
- [x] Backup / restore (merge, replace, validation, 1A compatibility).

## Done in 1D-A

- [x] Measurement preference (US customary / metric) for display and input.
- [x] 251 generic USDA foods (SR Legacy + FNDDS), traceable by FDC id.
- [x] Offline food search (history, products, generic; aliases, typos) and manual barcode entry.
- [x] Everyday-foods recognition (SigLIP 2) fused with Food-101; Settings → Recognition (download, status, remove, re-download).

## Next

- [ ] 1D-B: multi-food detection, meal confirmation, portions.
- [ ] USDA records for the 17 vocabulary labels without one (takoyaki, macarons, risotto, sashimi, brownie…), if reliable records exist.
- [ ] Undo delete.
- [ ] Tune label auto-capture (stillness ticks, 4-value threshold) and OCR preprocessing from real packaging.
- [ ] Non-US label formats.

## Recognition follow-ups

- [ ] Tune confidence bands (60 % / 30 % / 15 %) and sampling cadence from owner testing.
- [ ] Tune fusion weight (50/50) and non-food threshold from owner testing.
- [ ] Measure WebGPU vs WASM on Android Chrome; keep WebGPU only if faster and identical in output.
- [ ] Optional cross-origin isolation (e.g. coi-serviceworker) for multi-threaded WASM on GitHub Pages.
- [ ] Torch toggle in low light.
- [ ] Linear probe on SigLIP embeddings if zero-shot confusions are systematic.

## Soon

- [ ] Accessibility audit (contrast of gold on ivory, focus order, screen-reader labels).
- [ ] Component tests for the entry form.
- [ ] Run the Playwright smoke test (barcode, label, edit, backup) in CI.

## Later

- [ ] Adolescent reference values for nutritional awareness views.
- [ ] Activity sessions as first-class records (link entries via `activity.sessionId`).
- [ ] Capacitor shell and native adapters.
- [ ] Optional encrypted backups.

## Won't do (guardrails)

- Chatbot, weight-loss/cutting features, calorie restriction targets, punitive scores, "good/bad" food labels.
