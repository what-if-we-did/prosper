# Handoff — after Assignment 1A

## State

The foundation builds, lints and tests cleanly. A browser smoke test (Chromium, 390 px viewport) confirmed navigation across all four tabs, logging food and water, persistence across reload, service-worker registration and no horizontal overflow at 360 px.

What works today:

- **Today:** greeting, descriptive day totals (energy, protein, carbohydrate, fat, fluids) with "≥" for incomplete totals and "—" for unknown, quick water button, manual log form, today's entries with delete.
- **Scan:** device capability readout, service availability (all "Not yet"), manual logging fallback.
- **Journal:** last 14 days grouped by day with per-day energy and fluid totals.
- **Settings:** quick-water amount, training-context toggle, entry count, persistent-storage request, JSON export, delete all data, about/licences.

## Where to plug in Assignment 1B

1. Implement `CameraService` in `src/services/camera/` and `BarcodeService` in `src/services/barcode/`.
2. Implement `NutritionDatabaseService` in `src/services/nutrition/` (USDA table; barcode lookup).
3. Register implementations once at startup (e.g. in `src/main.tsx`):
   ```ts
   registerServices({ camera: browserCamera, barcode: barcodeService, nutritionDb: usdaDb })
   ```
   `ScanPage` already reads `availability()` from the registry and will show "Ready".
4. Build the scan flow in `src/features/scan/` and convert a `FoodRecord` + chosen serving into a `NewJournalEntry` (scale per-100 g values; keep certainty; add a `barcode`/`database` provenance record with attribution).
5. Keep `src/domain` framework-free; add pure helpers there (e.g. `scaleProfile(profile, grams)`) with unit tests.

## Conventions

- Never write a nutrient as `0` unless it is genuinely, knowably zero. Absent = unknown.
- Every automated identification starts as `identification.status: 'suggested'`.
- Schema changes: new Dexie `version(n)` with `upgrade()`; bump `JOURNAL_SCHEMA_VERSION` if the entry shape changes.
- Use `import.meta.env.BASE_URL` for any static asset URL (base path differs between Pages and Capacitor).
- No network calls at runtime without explicit user consent; nothing that requires credentials.

## Known limitations

- Camera, barcode, OCR, recognition and food database are interfaces with placeholders only.
- No editing of entries yet (delete and re-add); no import/restore from export.
- Manual form covers energy and three macros; the model supports more nutrients than the UI exposes.
- `localDate` is computed from the device time zone at save time; travelling across zones keeps the original day (intended, but undocumented to users).
- Light theme only; colour contrast of gold accents not yet audited.
- No component/UI tests; CI runs lint, domain and persistence tests, and build.
- iOS Safari may evict storage for non-installed sites; export is the only backup.
- Project licence not yet chosen (`UNLICENSED`).
- GitHub Pages must be enabled once: Settings → Pages → Source: GitHub Actions. Deployment runs on pushes to `main`; this work is on a feature branch until merged.

## Reference material

NutriLens was reviewed from the supplied ZIP in a temporary directory outside the repository. Findings and reuse plan: [reference/NUTRILENS_REVIEW.md](reference/NUTRILENS_REVIEW.md). To port components in 1B you will need the ZIP again; do not commit it.
