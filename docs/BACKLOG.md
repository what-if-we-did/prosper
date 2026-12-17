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

## Next

- [ ] Food search by name (saved products, generic foods; later a bundled USDA subset).
- [ ] Manual barcode number entry (worn labels, no camera).
- [ ] Undo delete.
- [ ] Tune label auto-capture (stillness ticks, 4-value threshold) and OCR preprocessing from real packaging.
- [ ] Non-US label formats.

## Recognition follow-ups

- [ ] Tune confidence bands (60 % / 30 % / 15 %) and sampling cadence from owner testing.
- [ ] Evaluate q4 (60 MB) vs int8 (93 MB) on-device: accuracy and speed.
- [ ] Measure WebGPU vs WASM on Android Chrome; keep WebGPU only if faster and identical in output.
- [ ] Optional cross-origin isolation (e.g. coi-serviceworker) for multi-threaded WASM on GitHub Pages.
- [ ] "Remove downloaded model" control in Settings, with storage size.
- [ ] Torch toggle in low light.
- [ ] Wider vocabulary (fruit, vegetables, staples) — licence review first.

## Soon

- [ ] Accessibility audit (contrast of gold on ivory, focus order, screen-reader labels).
- [ ] Component tests for the entry form.
- [ ] Run the Playwright smoke test (barcode, label, edit, backup) in CI.

## Later

- [ ] Multi-food segmentation and portion estimation.
- [ ] Adolescent reference values for nutritional awareness views.
- [ ] Activity sessions as first-class records (link entries via `activity.sessionId`).
- [ ] Capacitor shell and native adapters.
- [ ] Optional encrypted backups.

## Won't do (guardrails)

- Chatbot, weight-loss/cutting features, calorie restriction targets, punitive scores, "good/bad" food labels.
