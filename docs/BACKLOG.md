# Backlog

Prioritised. "1B" items are recommended for the next assignment.

## Done in 1B

- [x] Camera service with permission, unavailable and in-use states; release on leave/hide.
- [x] Barcode service: native detector + TypeScript port of NutriLens EAN/UPC decoder; GTIN validation and normalisation; de-duplication.
- [x] Opt-in on-device food recognition with cached, verified model and progress.
- [x] Scanner: automatic recognition, alternatives, confirm/correct, manual and gallery capture, manual fallback.
- [x] Light / Dark / System appearance.

## Next (1C)

- [ ] Barcode product lookup behind `NutritionDatabaseService.lookupBarcode` (decide bundled OFF subset vs. consented online lookup).
- [ ] Port NutriLens Open Food Facts → nutrient mapping (unit scaling) and plausibility checks.
- [ ] USDA FoodData Central offline table + search; `FoodRecord → JournalEntry` scaling.
- [ ] Map Food-101 labels to database foods for serving/nutrient suggestions after confirmation.
- [ ] Edit journal entry; undo delete.
- [ ] Manual barcode number entry (worn labels, no camera).

## Recognition follow-ups

- [ ] Tune confidence bands (60 % / 30 % / 15 %) and sampling cadence from owner testing.
- [ ] Evaluate q4 (60 MB) vs int8 (93 MB) on-device: accuracy and speed.
- [ ] Measure WebGPU vs WASM on Android Chrome; keep WebGPU only if faster and identical in output.
- [ ] Optional cross-origin isolation (e.g. coi-serviceworker) for multi-threaded WASM on GitHub Pages.
- [ ] "Remove downloaded model" control in Settings, with storage size.
- [ ] Torch toggle in low light.
- [ ] Wider vocabulary (fruit, vegetables, staples) — licence review first.

## Soon

- [ ] Import from export file (restore).
- [ ] Saved/recent foods for one-tap re-logging.
- [ ] Meal occasion picker in the form.
- [ ] Micronutrient fields in the manual form (model already supports them).
- [ ] Unit conversion helpers (oz/cup → g/ml) producing `estimated` equivalents.
- [ ] Accessibility audit (contrast of gold on ivory, focus order, screen-reader labels).
- [ ] Component tests for the quick-add form.
- [ ] Offline/installed smoke test in CI (Playwright).

## Later

- [ ] Label OCR and parser.
- [ ] Multi-food segmentation and portion estimation.
- [ ] Adolescent reference values for nutritional awareness views.
- [ ] Activity sessions as first-class records (link entries via `activity.sessionId`).
- [ ] Capacitor shell and native adapters.
- [ ] Optional encrypted backups.

## Won't do (guardrails)

- Chatbot, weight-loss/cutting features, calorie restriction targets, punitive scores, "good/bad" food labels.
