# Backlog

Prioritised. "1B" items are recommended for the next assignment.

## Next (1B)

- [ ] Camera service (`getUserMedia`, environment camera, `<input capture>` fallback, permission-denied state).
- [ ] Barcode service: `BarcodeDetector` with TypeScript port of NutriLens EAN-13/EAN-8/UPC-A decoder; GTIN check-digit validation and GTIN-13 normalisation.
- [ ] USDA FoodData Central derived offline table + `NutritionDatabaseService` (search, getFood).
- [ ] Barcode lookup strategy decision (bundled Open Food Facts subset vs. consented online lookup) and implementation.
- [ ] Port NutriLens Open Food Facts → nutrient mapping (unit scaling) and plausibility checks.
- [ ] Scan flow: scan → product → serving → confirm → journal.
- [ ] Edit journal entry; undo delete.
- [ ] Food search in manual entry.

## Soon

- [ ] Import from export file (restore).
- [ ] Saved/recent foods for one-tap re-logging.
- [ ] Meal occasion picker in the form.
- [ ] Micronutrient fields in the manual form (model already supports them).
- [ ] Unit conversion helpers (oz/cup → g/ml) producing `estimated` equivalents.
- [ ] Dark mode tokens.
- [ ] Accessibility audit (contrast of gold on ivory, focus order, screen-reader labels).
- [ ] Component tests for the quick-add form.
- [ ] Offline/installed smoke test in CI (Playwright).

## Later

- [ ] Label OCR and parser.
- [ ] Opt-in on-device photo recognition and portion estimation.
- [ ] Adolescent reference values for nutritional awareness views.
- [ ] Activity sessions as first-class records (link entries via `activity.sessionId`).
- [ ] Capacitor shell and native adapters.
- [ ] Optional encrypted backups.

## Won't do (guardrails)

- Chatbot, weight-loss/cutting features, calorie restriction targets, punitive scores, "good/bad" food labels.
