# Prosper independent audit

Audited 2026-12-24 at `48c0061` (`main`, the deployed build). No production code was changed.

**Labels.** *Confirmed* = reproduced, or read directly in code. *Risk* = plausible, not reproduced. *Opinion* = a recommendation, not a defect.
**Effort.** S under a day, M a few days, L a week or more.

## 1. Executive summary

Prosper's foundations are good: local-first storage, atomic meal saves, strict backup validation, honest handling of unknown values, age gating, and unusually careful scientific provenance. Lint, typecheck, 564 tests and the build pass. No speed problem was measured.

The main weakness is in daily use, not engineering. **Logged drinks usually add nothing to the fluid total** (F-01), and editing fluid does not behave as expected (F-02). For an app aimed partly at teen athletes, showing low or missing fluids after someone logged drinks is the most serious thing found.

After that: an unhandled render error blanks the app (F-04), a failed single save is silent (F-05), data safety depends on the user remembering to back up (F-06), and the log form makes routine entry slower than it needs to be (F-09).

I would not add significant features until F-01 to F-06 are fixed.

## 2. Scope and method

- Code and documentation review, lint, typecheck, tests, build, `npm audit`, deployment check.
- Chromium at 390×844 against the production build, with synthetic data only: a 16-year-old athlete with 413 entries, and a load set of 5,103 entries at 4× CPU throttle. axe-core WCAG 2 A/AA on 27 routes.
- **Not tested:** physical phones, iOS Safari, real camera accuracy, OCR accuracy, the recognition models, screen readers, themes other than Floral light (visually), real-device storage eviction.
- Personas were walked through by the auditor. This is not user research.

## 3. Scorecard

| Category | Score | Evidence |
|---|---|---|
| Baseline quality | 8 | Clean lint and types, 564 tests, green CI, no console errors in the route sweep |
| UX and design | 6 | Clear navigation and states; long log form, no onboarding, dense Fueling page |
| Food logging and scanning | 5 | Good confirmation and draft recovery; drink handling broken (F-01, F-02); cached barcode data cannot be fixed |
| Nutritional accuracy and athlete safety | 7 | Careful provenance, age gates, no weight or calorie targets; fluid totals mislead |
| Data integrity and recovery | 7 | Atomic writes, DB reconnect, validated restore; no error boundary, manual backups only |
| Privacy and security | 8 | Only one external request seen (the consented barcode lookup); no CSP, plain-text backups |
| Architecture and maintainability | 6 | Sound domain/data split; 4,053-line CSS file, stale docs, overlapping profile concepts |
| Performance | 8 | Cold start about 0.4 s and navigation under 0.75 s under load; 1 MB eager bundle |

## 4. Findings register

**Status (2026-12-25).** "Fixed" items merged in pull request #15 and were deployed that day. None has been verified on a physical phone. Finding text, evidence, the scorecard and the roadmap below describe the audited build.

Severity: Critical, High, Medium, Low. No Critical findings.

| ID | Category | Type | Sev. | Effort | Conf. | Status |
|---|---|---|---|---|---|---|
| F-01 | Accuracy / logging | Confirmed | High | M | High | Fixed (#15) |
| F-02 | Accuracy / editing | Confirmed | High | S | High | Fixed (#15) |
| F-03 | Accuracy / display | Confirmed | High | S | High | Fixed (#15) |
| F-04 | Reliability | Confirmed gap | High | S | High | Fixed (#15) |
| F-05 | Reliability | Confirmed | Medium | S | High | Fixed (#15) |
| F-06 | Data safety | Risk | High | S–M | Medium | Fixed (#15, #17); 30-day folder history in review |
| F-07 | Data correction | Confirmed | Medium | M | High | Fixed for food: per-barcode save or forget |
| F-08 | Restore | Risk | Medium | M | Medium | Fixed (#15, #17) |
| F-09 | UX | Confirmed / opinion | Medium | M | High | Fixed (#15); mobile follow-up in review |
| F-10 | UX first run | Opinion | Medium | M | Medium | Fixed: skippable welcome |
| F-11 | Accessibility | Confirmed | Low | S | High | Fixed: calendar roles, report tables focusable |
| F-12 | Offline | Confirmed | Low | S | High | Fixed: says it needs a connection once |
| F-13 | Security | Confirmed gap | Low | S | High | Open |
| F-14 | Privacy | Confirmed gap | Low | S–M | High | Fixed (#17) as an option; see note |
| F-15 | Shared device | Confirmed limit | Low | S (notice) | High | Fixed: notice in the profile screen |
| F-16 | Docs | Confirmed | Low | S | High | Fixed: README, handoff note; duplicate overhaul files kept |
| F-17 | Maintainability | Confirmed / opinion | Low | M | Medium | Open |
| F-18 | Release process | Confirmed | Low | S | High | Open (owner setting) |
| F-19 | Verification gap | Unverified | Medium | M | n/a | Open |

### F-01 Drinks do not count toward fluids
- **Evidence:** In the browser, a USDA search for "Milk" (1 cup), a custom drink of 12 fl oz, and a barcode sports drink (mocked Open Food Facts reply, 591 ml) all recorded no fluid. Today showed "Fluids: not recorded" with three drinks logged. The barcode form had no Food/Drink toggle and no Fluid field.
- **Cause:** `draftFromReference` never sets `fluidMl`; the toggle shows only without a reference (`EntryForm.tsx`); Open Food Facts results are always `per-100g`, so they become food; `waterPer100` is stored but never read.
- **Impact:** Fluid totals, trends, reports and fueling context understate intake. Users must enter the same amount twice, which they will not do.
- **Fix:** For drinks measured by volume, prefill Fluid from the confirmed volume, editable. Always offer Food/Drink. Carry the drink category and millilitre serving from barcode results.
- **Decision needed first:** whether fluid means beverage volume (what the DRI beverage reference compares against, per `dri.json`) or water content (`waterPer100`). I recommend beverage volume. Do not backfill old entries silently.

### F-02 Edited fluid does not follow the edit
- **Evidence:** Temporary test: doubling a 240 ml drink's quantity left 240 ml. Clearing the Fluid field also left 240 ml. The cause is the `prior?.hydration` fallback in `draftToEntry` (`domain/entryDraft.ts`).
- **Impact:** Wrong totals after edits, repeat logging or scaled saved meals; fluid cannot be removed from an entry.
- **Fix:** Scale fluid with the portion when it was derived from it; treat an emptied field as removal. Add tests for both. Do together with F-01.

### F-03 Partial fluid totals look complete
- **Evidence:** `summarize` (`domain/summary.ts`) totals only entries that have hydration, so one drink with fluid and one without yields `complete: true`. Nutrition analysis marks the same case partial.
- **Impact:** Today and Journal disagree with Nutrition and present an undercount as fact.
- **Fix:** Count a `drink` entry without hydration as unknown, so the existing partial marker appears. Foods stay excluded.

### F-04 No error boundary
- **Evidence:** No `componentDidCatch`, `getDerivedStateFromError` or route `errorElement` in `src`. DATA-01 fixed the database cause of one blank screen, not the general case.
- **Impact:** Any render error, including one bad stored record, blanks the app.
- **Fix:** One boundary per route plus a root one, offering reload and backup export. Never offer deletion as the first action.

### F-05 A failed single-entry save is silent
- **Evidence:** `submit` in `EntryForm.tsx` has `try/finally` and no `catch`. `docs/overhaul/PROGRESS.md` (DATA-01) says it "surfaces through its existing form errors"; I found no such handling on this path. Meal saves do handle failure.
- **Impact:** The button re-enables and the user may believe the entry was saved.
- **Fix:** Catch, keep the form, show the same kind of message as meal review.

### F-06 Data safety depends on the user
- **Evidence:** Persistent storage is requested only by a button in Data & Privacy. No backup reminder exists; Settings shows "last backup never". IndexedDB is the only copy.
- **Impact:** Browser eviction, clearing site data or a lost phone loses everything. Actual eviction likelihood was not measured.
- **Fix:** Request persistence after the first saved entry, and show a dismissible reminder when a backup is old. No cloud needed.

**Follow-up (data protection, #17).** Persistence is requested once after the first entry; Data & Privacy shows protection status and the last backup held outside the browser, saying whether it was read back. Reminders can be dismissed or turned off. Optional hourly folder backups where the browser allows it. Residual: the browser decides whether to grant persistence; a plain download cannot be confirmed.

### F-07 Cached barcode data cannot be corrected
- **Evidence:** A cached product is returned indefinitely; only supplement products can be deleted (`supplementRepository.ts`).
- **Impact:** One wrong crowd-sourced record is reused on every later scan. Users can edit the entry, not the source.
- **Fix:** "Refresh from Open Food Facts" and "Use my corrected values" on the product.

### F-08 One invalid record rejects a whole backup
- **Evidence:** `parseBackup` validates and rejects rather than repairs. I found no way for the current app to write an invalid record, so this is a risk only.
- **Impact:** At the worst moment, one damaged row could block restoring everything.
- **Fix:** Offer "restore the valid records, list the rest", keeping strict rejection as the default.

**Follow-up (data protection, #17).** Strict rejection stays the default; recovery must be chosen. Dependent records are left out or noted, a preview precedes any write, a copy of the current data is taken in the same transaction, and a recovery merge overwrites nothing. Residual: a file that is not valid JSON, or an encrypted file that fails authentication, cannot be partly recovered.

### F-09 The log form is slow for routine entry
- **Evidence:** Focus starts on Close, not the food field. After picking a food, "Add to journal" sits at or below the fold, after 30 or more nutrient rows. Favorites and recents are below the whole form. Tapping outside discards typed input.
- **Impact:** Friction on the most frequent action, mostly for busy adults and teens.
- **Fix:** Focus the food field, put favorites and recents first, collapse the nutrient list, pin the submit button, and confirm before discarding.

### F-10 No first-run guidance
- **Evidence:** A new user lands on Today with an "Add your age" card. There is no statement that data lives only on this device or should be backed up.
- **Fix:** A short, skippable first run: age (and why), units, where data lives. No goals or weight questions.

### F-11 Accessibility violations
- **Evidence:** axe: the calendar grid has invalid ARIA roles (`aria-required-children` and `aria-required-parent`, 38 nodes); the report has a scrollable region that keyboards cannot reach. No other violations on the other routes. Automated checks cover only part of WCAG.

### F-12 Label reader fails offline without saying why
- **Evidence:** Offline, never used before: "couldn't start or read that image". OCR files (about 15 MB) are fetched on first use by design.
- **Fix:** Say it needs one connection first, or offer "download for offline" beside the recognition models.

### F-13 No Content Security Policy
- **Evidence:** `index.html` has none. No injection flaw was found, so this is defence in depth. A meta policy needs a hash for the inline theme script and must allow WASM and the two consented hosts.

### F-14 Backups are plain text
- **Evidence:** Backup v5 is unencrypted JSON holding age, height, weight and history. "Encrypted vault" does not exist; it is a backlog item.
- **Fix:** Warn at export (S); optional passphrase encryption with WebCrypto (M). A forgotten passphrase would be unrecoverable.

**Follow-up (data protection, #17; revised 2026-12-25).** Password-protected `.prosper` files are available (AES-256-GCM, PBKDF2-SHA-256, 600,000 iterations). By owner decision the default backup, manual or to a folder, is readable JSON, with a notice to store it somewhere private. Residual: default backups, the live database and recovery copies are not encrypted; a forgotten password cannot be recovered.

### F-15 One profile per device
- **Evidence:** A single profile row and one journal. A parent logging for a child would mix records and apply the wrong age references.
- **Fix:** Say "one person per device" in the profile screen. Multi-profile is not worth it now.

### F-16 Stale documentation
- **Evidence:** `README.md` says "Assignment 1E… three themes" and links `docs/reference/NUTRILENS_REVIEW.md`, which does not exist. `HANDOFF.md` describes five themes; the app has two. `BACKLOG.md` lists finished work as open. `README-OVERHAUL.md` and `CLAUDE.overhaul.md` duplicate merged content.

### F-17 Complexity
- **Evidence:** `global.css` is 4,053 lines. `lifeStage`/`referenceInputs` are used only by tests, and draw the adult line at 18 where the rest of the app uses 19. The profile has overlapping inputs (activity level, athlete mode, exercise context, athletic level, activity kinds, sports). All routes load eagerly in a 1,032 kB script (311 kB gzipped).
- **Fix:** Delete the dead code. Audit which profile fields change any output and remove the rest. Split code only if a real device shows slow starts.

### F-18 Nothing guards `main`
- **Evidence:** The branch is unprotected, pushes to `main` deploy, and Dependabot alerts are off. `npm audit` shows 4 moderate issues, all in build tooling (`vite-plugin-pwa` chain); the offered fix is a downgrade, so wait.
- **Fix:** Require the CI check and enable alerts. Both are free settings for the owner.

### F-19 Capture paths unverified on real devices
- **Evidence:** Scanning, OCR and recognition accuracy, camera behaviour on iOS, and the DATA-01 connection trigger have not been verified on hardware, here or in the project record.
- **Fix:** A short owner device script: barcode, label, meal of four items, background and resume, offline, restore.

## 5. Accuracy and safety notes

- **Checked this audit:** FDA Daily Values for added sugars (50 g) and sodium (2,300 mg) on fda.gov. NCBI results confirm calcium 1,300 mg and iron 11 mg (boys) and 15 mg (girls) at 14–18, matching `dri.json`.
- **Not independently re-checked:** the other DRI values. NCBI served a bot check and NIH ODS returned 403. The project's `SCIENTIFIC_VALIDATION.md` records an earlier primary-source check.
- **Good:** no weight-loss features, calorie budgets or scores; adult numeric comparisons only from 19; energy drinks handled through an AAP statement; no weigh-ins.
- **Opinion:** the app has no plain route to help for underfueling worries (missed meals, fatigue, preoccupation with food). A neutral "talk to a parent, athletic trainer or dietitian" note would fit the rules. It needs sourced wording and owner approval, and must not detect or diagnose anything.
- **Opinion:** the Fueling page is very long (about 4,900 px) and repeats guidance. Teens are unlikely to read it. Lead with the next session and fold the rest.

## 6. Performance (measured)

Chromium, 5,103 entries, 4× CPU throttle, local assets.

| Action | Time |
|---|---|
| Cold start to Today | 0.37–0.42 s |
| Navigation | 0.12–0.71 s |
| First food search / later | 0.46 s / 0.28 s |
| Restore / export (4.5 MB) | 0.5–1.0 s / 0.76 s |
| First load at about 1.6 Mbps | 2.7 s |

JS heap about 53 MB. Camera ready in 0.17 s with a fake camera, which says little about phones. OCR and recognition time were not measured. No optimisation is justified on this evidence.

## 7. Feature value

| Proposal | User problem | Can existing features solve it? | Verdict |
|---|---|---|---|
| Faster repeat logging (F-09) | Daily friction | Favorites and meals exist but are buried | Do; rearrange, not new |
| Undo delete | Accidental loss | 10 s undo already exists | No; tick the backlog item |
| Backup reminder | Silent loss | No | Do |
| Product correction | Wrong barcode data | Partly, per entry | Do |
| Encrypted backup | Exposure of a shared file | No | Optional |
| Multi-profile | Parents | No | Not now; say the limit |
| Recipes | Home cooking | Saved meals cover most | Not now |
| Wearables, cloud sync | Convenience | No | No; conflicts with local-first |
| Mood and wellness tracking | Unclear | No | Keep deferred |

## 8. Competitive and open-source review

Based on web search on 2026-12-24, mostly secondary sources. Licences and pricing should be checked at source before acting. I did not inspect their code or privacy terms.

| Product | Licence / cost | Note |
|---|---|---|
| [OpenNutriTracker](https://github.com/simonoppowa/OpenNutriTracker) | GPL-3.0, free | Local-first; Open Food Facts, FDC, German BLS. Release recency not confirmed |
| [Food You](https://f-droid.org/en/packages/com.maksimowiczm.foodyou/) | GPL-3.0, free | Android; F-Droid 3.4.9 listed June 2026 |
| [Waistline](https://github.com/davidhealey/waistline) | GPL-3.0, free | Android; listings show 2026 updates; one user review reports data loss |
| [Cronometer](https://useprotrack.com/blog/cronometer-vs-myfitnesspal) | Proprietary, free tier and paid | Reported to include barcode scanning free |
| [MyFitnessPal](https://useprotrack.com/blog/cronometer-vs-myfitnesspal) | Proprietary, free tier and paid | Scanner reported as paid |
| [zxing-wasm](https://www.npmjs.com/package/zxing-wasm) | MIT | Not needed now: Prosper already bundles an EAN/UPC fallback for browsers without `BarcodeDetector`. Revisit only if real iOS scanning (F-19) is poor |

- **Prosper's edge:** web and offline without an account, age-aware references, visible uncertainty, supplement limits.
- **Gap:** repeat-logging speed.
- **Caution:** do not copy GPL code into Prosper unless it is released under a compatible licence. Borrow ideas only.

## 9. Roadmap

Ordered within each group by benefit against risk and effort.

1. **Critical corrections:** F-03 (S), F-02 (S), F-01 (M), F-05 (S), F-04 (S).
2. **Quick wins:** F-06 persistence and reminder; F-09 focus, favorites first, collapsed nutrients; F-11; F-12; F-15 notice; F-16; F-18.
3. **Foundations:** tests for the entry form and a browser smoke test in CI; F-19 device script; F-07; F-08; F-17 cleanup.
4. **UX:** F-09 pinned submit and discard guard; F-10; shorter Fueling page.
5. **Features:** product correction (F-07); sourced "get help" note.
6. **Optional:** encrypted backups; CSP (F-13); route splitting.
7. **Remove:** dead profile helpers; profile inputs that change nothing; duplicate overhaul docs; repeated guidance text.

## 10. Owner decision register

| ID | Decision | Recommendation |
|---|---|---|
| D-1 | Does fluid mean beverage volume or water content? | Beverage volume, matching the reference used |
| D-2 | Backfill fluid on existing drink entries? | No silent change; offer a reviewed one-time fix at most |
| D-3 | Keep separate Visual and Data views? | Challenge it: it doubles layout and test work. Keep only if real users switch |
| D-4 | Keep two themes in light and dark? | Keep, but add no more |
| D-5 | Backup reminder and automatic persistence request | Yes |
| D-6 | Encrypted backups | Optional; accept unrecoverable passphrases or skip |
| D-7 | Sourced underfueling help note | Yes, after wording review |
| D-8 | Protect `main` and enable alerts | Yes |
| D-9 | Keep 42 MB of mocks in a public repository? | Fine if the rights are yours; otherwise move them |
| D-10 | Multi-profile | Not now |

## 11. Five highest-value improvements

1. **Make drinks count, and keep them right through edits (F-01 to F-03).** The only place the app gives materially wrong information today, on a measure athletes care about.
2. **Error boundary and visible save failures (F-04, F-05).** Small work that closes the remaining routes to "blank screen" and "lost entry".
3. **Automatic persistence request and backup reminder (F-06).** Protects the single copy of the data without giving up local-first.
4. **Faster logging (F-09).** Improves the action every user repeats daily, mostly by reordering what exists.
5. **Real-device verification with a form and smoke test in CI (F-19).** Scanning is the headline feature and has not been proven on phones; tests stop the fluid class of bug returning.
