# Progress
All design audits approved; no implementation performed by this kit.

| Phase | Status |
|---|---|
| 00-preparation | Approved |
| 01-design-foundation | Not started |
| 02-today | Not started |
| 03-scan-meal-review | Not started |
| 04-journal | Not started |
| 05-nutrition | Not started |
| 06-insights | Not started |
| 07-activity-fueling | Not started |
| 08-competition | Not started |
| 09-settings-supporting | Not started |
| 10-release-readiness | Not started |

Next: 01-design-foundation (not started).

For each phase record commit (if authorized), changed files, checks actually run/results, blockers, owner review and next phase. Do not mark approved until owner confirms.

## 00-preparation

- **Baseline:** branch `claude/peaceful-keller-2wsuad`, fast-forwarded to `main` @ `54889ac` (overhaul kit added on top of `f08fd3c`, the 1I-A visual overhaul merge, PR #14). The working tree was clean before the changes.
- **Instructions:** there was no `CLAUDE.md`, so one was created with the permanent rules from `CLAUDE.overhaul.md` and links to the existing conventions in `docs/HANDOFF.md`, `docs/ARCHITECTURE.md` and the science docs, which were left as they are. `CLAUDE.overhaul.md` was kept unchanged; `CLAUDE.md` supersedes it.
- **Test commands:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Last recorded baseline (HANDOFF 1I-A): 422 tests passed; lint, typecheck and build clean, apart from the existing large-chunk warning for the food catalogue. Not re-run in this phase.
- **Design system paths (all exist):** `src/styles/themes.ts`, `src/styles/tokens.css`, `src/styles/global.css`, `src/app/useAppearance.ts`, `src/ui/art/` (`floral.tsx`, `alpine.tsx`, `index.tsx`).
- **Local reference location:** `reference/` at the repo root. It is git-ignored and not deployed; per-image paths are in `ARTWORK_MAP.md`. Journal, Fueling, Competition and Supporting are extracted there. Today, Meal Review, Nutrition and Insights have not been provided yet.
- **Known issues carried in (from HANDOFF 1I-A and REQUIREMENTS):**
  - Meal Review and Competition were not browser-checked in 1I-A.
  - Legacy Botanical, Golden Hour and Open Air are still in the theme selector. The design system says to hide them, with the mapping Botanical/Golden Hour → Floral and Open Air → Alpine.
  - The shell has a global 560 px width cap.
  - The Activity tab doesn't exist yet.
  - The Competition 14-day selector inconsistency needs to be verified.
  - Artwork is vector, not raster.
- **Changed files:** `CLAUDE.md` (new), `docs/overhaul/PROGRESS.md`.
- **Checks run:** none. These are documentation-only changes; no code was touched.
- **Blockers:** the Today, Meal Review, Nutrition and Insights archives are still missing. The mock images exist only in this session's working copy, because `reference/` is git-ignored.
- **Owner review:** approved. Owner will add the original mock references to the repository; `ARTWORK_MAP.md` gets their repository-relative paths once they're available.
