# Prosper — permanent development instructions

Project conventions already in the repo stay authoritative and are not repeated here: see `docs/HANDOFF.md` (Conventions, Known limitations, Deferred), `docs/ARCHITECTURE.md`, and the science documents in `docs/` (`NUTRITION_SCIENCE.md`, `ATHLETIC_SCIENCE.md`, `COACHING_SCIENCE.md`, `SCIENTIFIC_VALIDATION.md`). Where those conflict with this file, ask before acting.

## Commands

- `npm run dev`: dev server (predev copies OCR assets)
- `npm run lint` (oxlint), `npm run typecheck` (`tsc -b`), `npm test` (vitest run), `npm run build` (`tsc -b && vite build`)
- `npm run fetch-model`: fetch recognition models

## Interface overhaul (merged from `CLAUDE.overhaul.md`)

Plan and specs: `docs/overhaul/` (`MASTER_PLAN.md`, `REQUIREMENTS.md`, `DESIGN_SYSTEM.md`, `ARTWORK_MAP.md`, `DEFERRED.md`, `PROGRESS.md`, `assignments/NN-*.md`).

- **Scope of reading.** Read `docs/overhaul/PROGRESS.md` and only the active assignment, plus the relevant sections of `REQUIREMENTS.md` and `DESIGN_SYSTEM.md`. Use `ARTWORK_MAP.md` to find the owner's existing local mocks, and ask once for their location if they aren't available. Never scan unrelated files or regenerate mocks. Keep the current folder structure and working architecture.
- **Mocks govern presentation only.** All values and guidance come from existing verified food data, confirmed portions, published references, applicability, age safeguards, aggregation and provenance. Never invent values, targets, thresholds, clinical claims or missing data. No weight cutting, calorie budgets, punitive scores, or unsupported recovery or adequacy claims. A scientific change needs independent justification, sources and targeted tests: flag it rather than changing it silently.
- **Preserve.** Local-first IndexedDB, backups, recognition, offline operation, existing routes and services. No paid services, accounts, cloud, unnecessary dependencies or broad refactors. Personal wellness tracking stays deferred.
- **Themes and views.** Implement Floral/Alpine, light/dark and distinct Visual/Data views together. Camera and immediate capture, confirmation and manual entry are task-focused and show no view toggle. Reuse components rather than duplicating theme logic.
- **Process.** One assignment at a time. Inspect the relevant code first, preserve unrelated edits, and use targeted checks (and the build when appropriate); run the full regression at the final milestone. Never claim tests that weren't run. Update `docs/overhaul/PROGRESS.md` with changed files, checks, blockers and the next step. Once an assignment is complete and has passed targeted validation, commit and push its changes to the working branch (standing owner authorisation). Never merge into `main` or deploy without owner approval. Don't rerun tests for documentation-only changes. Stop for owner review. Keep reports concise.
- **Mock files.** Owner-approved mock PNGs are committed under `reference/<archive>/` with their original filenames; `.gitignore` re-includes only those folders' `*.png`. Reference them in place by repository-relative path in `ARTWORK_MAP.md`. Never move, duplicate, resize, modify or reorganise them, and keep them out of the deployed app (outside `public/` and anything Vite or Workbox bundles or precaches). Only optimised runtime assets enter the app.
