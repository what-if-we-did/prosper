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
- **Reference location:** `reference/<archive>/` at the repo root; per-image paths are in `ARTWORK_MAP.md`. The 11 original PNGs from Journal, Fueling, Alpine Competition Fueling Plan and Supporting are committed unmodified, with owner approval. `.gitignore` was narrowed to re-include only those folders' `*.png`; ZIPs, secrets, exports and other reference material stay ignored. Not deployed: the folder is outside `public/` and the build.
- **Privacy check:** all 11 images were viewed. They show placeholder data only (for example, opponents "R. Carter" and "M. Hayes", and invented weights and records), with no real personal information. Each embedded C2PA manifest holds only generator, signing-certificate and timestamp data.
- **Known issues carried in (from HANDOFF 1I-A and REQUIREMENTS):**
  - Meal Review and Competition were not browser-checked in 1I-A.
  - Legacy Botanical, Golden Hour and Open Air are still in the theme selector. The design system says to hide them, with the mapping Botanical/Golden Hour → Floral and Open Air → Alpine.
  - The shell has a global 560 px width cap.
  - The Activity tab doesn't exist yet.
  - The Competition 14-day selector inconsistency needs to be verified.
  - Artwork is vector, not raster.
- **Changed files:** `CLAUDE.md` (new), `docs/overhaul/PROGRESS.md`.
- **Checks run:** none. These are documentation-only changes; no code was touched.
- **Remaining archives (received later, same procedure):** the nested `Prosper_Remaining_Mocks.zip` matched the four separate uploads byte for byte. Meal Review, Nutrition and Insights were committed: 6 original PNGs, with placeholder data only and the same C2PA generator and signing record. The 2 Today PNGs stay local and git-ignored because both show the greeting "Good Morning, Jessica". The owner must confirm the name is a placeholder before they are committed; they are used locally as the reference for 01.
- **Owner review:** approved. Owner will add the original mock references to the repository; `ARTWORK_MAP.md` gets their repository-relative paths once they're available.
