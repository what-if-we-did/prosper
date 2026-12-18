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

## 1D-A.1 — Stabilization ✅

- Root cause of the 1D-A recognition worker failure fixed: service-worker updates no longer take over (and delete the files of) a running older version; update check and version in Settings.
- Per-model isolation, WebGPU → WASM fallback, no automatic retries after failure, Retry and Repair; deployed manifests kept in step with stored models; Prepared dishes run only when a dish is in view.

## 1D-B — Complete Plate ✅

Delivered (see HANDOFF): logging preference, meal building with tray and review, Complete Plate region recognition with manual region selection, suggested portions, atomic meal saving with meal groups, resumable drafts, grouped Today/Journal. Original requirements:

- Single-item or multiple-item logging preference.
- Continuous scanning of separate foods and beverages.
- Multiple-food recognition from a single plate.
- Editable meal review.
- Combined meal logging.
- Correctable portion estimates.
- (Carried to backlog) Tune fusion weights, thresholds, cadence and plate regions from owner testing.

## 1D-C — Everyday Food Library ✅

Delivered (see HANDOFF): 2,488 USDA generic foods (from 251) across dairy, meat, seafood, eggs, produce, grains, pantry, condiments, beverages, snacks and prepared foods; all earlier records preserved; tbsp/fl-oz servings for liquids; aliases and better ranking in offline search; 10 more recognition labels with nutrients. Same lazy-loaded, offline architecture.

## 1E — Everyday Journal, Profiles & Themes ✅

Delivered (see HANDOFF): favorites, recent foods, saved meal templates (from a journal meal, editable without touching history), quick logging with confirmation, remembered portions and recognition corrections, configurable hydration shortcuts, day-by-day journal navigation with calendar, re-log from history, undo delete; optional local personal profile (adult and adolescent, athlete mode); personalised Today; theme architecture with Botanical, Golden Hour and Open Air, each light and dark. No targets, requirements or analysis (1F).

Future themes (definitions only, not implemented): Higher Ground, Vivid, Coastal, Woodland, Midnight, Earth & Clay, seasonal collections. Each is one entry in `src/styles/themes.ts` (light + dark palettes) that must pass the contrast test.

## 1F — Personalized Nutrition Awareness ✅

Delivered (see HANDOFF, NUTRITION_SCIENCE): versioned DRI reference engine (ages 9+, by sex; RDA/AI/UL/CDRR/AMDR distinct; suppressed when the profile lacks what's needed), 3 more nutrients (B5, biotin, manganese), form-aware aggregation with completeness, Nutrition tab with Day/Week/Month, nutrient detail with sources, print/PDF and CSV report. No energy targets.

## 1F.1 — Independent Scientific Verification ✅

Done:

- 555 of 567 reference values verified against the primary NASEM DRI Summary Tables (the project owner supplied copies) and against the USDA DRI Calculator.
- UL applicability verified from the table footnotes.
- Label units verified against 21 CFR 101.9.
- Both calculator discrepancies resolved as calculator errors.
- A verification manifest tied to the dataset version; verification status shown in the app.
- Seven interpretation and provenance corrections.

- The beverage AI verified against IOM 2005 Table S-2 (ChatGPT-assisted retrieval by the owner) and labelled approximate.

Outstanding, outside the gate: professional clinical review. See [SCIENTIFIC_VALIDATION.md](SCIENTIFIC_VALIDATION.md).

**Acceptance gate (permanent, applies to 1G and 1H):** every nutritional value or interpretation needs:

- authoritative published evidence;
- traceable provenance;
- a deterministic calculation;
- independently verified expected values;
- stated population applicability;
- explicit uncertainty, with unverified values not shown;
- attribution users can see;
- no unsupported medical claims.

The gate is satisfied for 1F and 1F.1.

## Scientific standards (permanent, 1G onward)

Every future nutritional value follows [NUTRITION_SCIENCE.md](NUTRITION_SCIENCE.md): primary published sources (NASEM DRIs; for sport and adolescents AAP, ACSM, Academy of Nutrition and Dietetics, peer-reviewed consensus), a versioned dataset with full provenance, independently transcribed test fixtures, deterministic calculations, no runtime AI, no diagnosis from logs, no weight-cutting or restriction, and no claim of clinical validation without real professional review.

## 1G — Athletic Fueling & Recovery ✅

Delivered (see HANDOFF and [ATHLETIC_SCIENCE.md](ATHLETIC_SCIENCE.md)):

- optional exercise context and sports in the profile;
- a lightweight schedule with weekly rules and exceptions;
- a fueling timeline with time-based and manual associations;
- per-session Before, During and After context;
- competition mode (multi-day, estimated times, quick shifts, planned items);
- a Today card;
- 28 sourced guidance rules: adult ranges from ACSM/AND/DC 2016, hydration from NATA 2017, food-based adolescent guidance from Desbrow 2021 and SDA 2014;
- backup v4.

The gate is satisfied for every shipped rule. Unsupported items are suppressed and listed. Professional review is outstanding.

## 1H — Silent Nutrition Coach ✅

Delivered (see HANDOFF and [COACHING_SCIENCE.md](COACHING_SCIENCE.md)):

- a deterministic coaching domain layer reusing the 1F.1 DRI engine and the 1G rules (no new science);
- quiet "Ideas for today", an Insights page and Settings → Nutrition Guidance;
- activity-aware and competition-day ideas, current-meal ideas from saved meals and favorites, nutrient-of-interest food ideas, adult-only multi-day observations, descriptive journal patterns;
- restriction and allergy screening that never claims safety;
- dismissal, pause, hidden topics and rotation stored on the device.

The gate is satisfied for every shipped suggestion. ODS and DGA guidance is suppressed until inspected. Professional review is outstanding.

## 1I-A — Visual Identity & Theme Overhaul ✅

Delivered (see HANDOFF and ARCHITECTURE → Design system): presentation only, no new screens, data or science.

- Floral and Alpine themes, each with light and dark palettes, typography, shape and original SVG artwork; Botanical, Golden Hour and Open Air kept.
- Application-wide Visual and Data views, independent of theme and appearance, with one toggle on every screen and in Settings; persisted and backed up.
- Shared restyle of every existing screen through tokens: floating navigation, cards, controls, tables, disclosures; logging actions first on Today.
- Flash-free start (pre-paint of theme, art and view).

## Future visual refinement

Optional themes: Botanical (current default), Golden Hour, Open Air, Higher Ground, Vivid, Coastal, Woodland, Midnight, Earth & Clay. Themes must preserve accessibility, layout consistency and understated styling.

## 2 — Broader capture

- Label OCR for non-US formats (EU per-100 g tables, other languages).

## 3 — Nutritional awareness

- (Delivered in 1F) Descriptive day/week/month views with completeness; adolescent DRIs, not adult %DV.
- (Delivered in 1G) Training-context views (fueling around sessions).

## 4 — Passive coaching

- Gentle, rule-based observations about fuelling and recovery. No chatbot, no scores, no restriction.

## Platform track (parallel)

- Capacitor shell (iOS/Android) with native camera and barcode adapters.
- Optional encryption for backup files.
