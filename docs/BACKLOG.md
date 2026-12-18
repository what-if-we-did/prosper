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

## Done in 1D-A.1

- [x] Service-worker update lifecycle: no takeover of a running version; auto-apply on untouched start; update banner; Settings → About build id and Check for updates.
- [x] Recognition: per-model isolation (load, warm-up, run), WebGPU → WASM fallback, crash attribution, remembered failures (no automatic retries), Retry / Repair, manifest sync, conditional dishes inference.

## Done in 1D-B

- [x] Single / multiple-item logging preference (Settings and Scan).
- [x] Continuous meal building from camera, barcode, label, search and custom entries; tray; accidental-duplicate guard.
- [x] Complete Plate: region recognition with existing models, dedup, mixed-dish preservation, manual region selection.
- [x] Meal review with editable portions, totals with completeness, atomic idempotent save, meal groups, edit/delete meal.
- [x] Resumable meal draft (restart/update safe); grouped Today and Journal.

## Done in 1D-C

- [x] Generic food library 251 → 2,488 USDA foods (rule-based selection, traceable FDC ids, earlier records preserved).
- [x] Tablespoon / fluid-ounce servings for liquids (half-and-half, creamers, milks); tbsp/tsp units for per-mL foods.
- [x] Search aliases (half & half, heavy cream, scallions, garbanzo, hamburger meat…), exact-name and everyday-food ranking.
- [x] USDA records for 10 of the 17 unmapped recognition labels.

## Done in 1F

- [x] DRI reference dataset + engine (ages 9+, sex-specific, RDA/AI/UL/CDRR/AMDR, per-kg protein), independent fixtures.
- [x] Pantothenic acid, biotin, manganese (catalogue, USDA, label, OFF); folic acid no longer read as folate.
- [x] Form-aware, completeness-aware aggregation; Nutrition tab (Day/Week/Month), nutrient detail, report (print/PDF, CSV).

## 1F.1 — Scientific verification

- [x] USDA DRI Calculator comparison (36 profiles); UL applicability; manifest; status shown in the app; corrections C1–C7 (SCIENTIFIC_VALIDATION.md).
- [x] NASEM DRI Summary Tables (copies supplied by the owner): every intake, UL, CDRR and AMDR value matches; carbohydrate, fiber and the 9–13 sodium CDRR shown again; D2 and D3 resolved as calculator errors; 21 CFR 101.9 units verified.
- [x] Beverage AI verified (IOM 2005 Table S-2) and labelled as an approximate beverage reference.
- [ ] Optional: the other ODS fact sheets (not material).

## Nutrition follow-ups

- [ ] Professional review by a registered dietitian before describing outputs to others as reviewed.
- [ ] Pregnancy/lactation and ages 4–8 references (needs a profile field and separate DRI rows) — only if requested.
- [ ] Optional vegetarian iron note driven by dietary preference (text only; no ×1.8 value without review).
- [ ] Extend nutrients-of-interest choices to all tracked nutrients and fluids.
- [ ] Week start preference (Sunday/Monday); chart axis month labels.
- [ ] Iodine and biotin coverage: no USDA source; consider label-only.
- [ ] Mark supplements explicitly so supplement-only ULs could be compared correctly (1H prerequisite).

## Food library follow-ups

- [ ] Remaining unmapped labels (beet-salad, croque-madame, macarons, risotto, seaweed-salad, shrimp-and-grits, takoyaki) if USDA adds records.
- [ ] Merge near-duplicates across SR and FNDDS (green onions / scallions, milks); friendlier names for remaining SR rows.
- [ ] Measure first-search parse time on a phone; split the library by category only if it is noticeable.
- [ ] Add specific dishes users miss (per-category cap trims rare FNDDS dishes) by FDC id.

## Complete Plate follow-ups

- [ ] Tune plate regions, the 20 % region threshold and the 45 % mixed-dish rule from owner photos.
- [ ] Measure plate analysis time on phones; consider 3 regions on slow devices.
- [ ] Revisit an optional detector only if side-by-side foods are routinely missed (must be optional, lazy-loaded, commercially licensed).
- [ ] Per-item time within a meal (currently one time per meal).

## Done in 1E

- [x] Favorites, recent foods, saved meal templates (save a journal meal, edit, delete, log with review).
- [x] Remembered portions (per food) and explicit recognition corrections (reorder among the model's own candidates).
- [x] Configurable hydration shortcuts (up to 4).
- [x] Journal: previous/next day, calendar picker, Today, re-log entry or meal, undo delete (10 s).
- [x] Personal profile (optional, local, clearable on its own); athlete mode controls training context.
- [x] Personalised Today (greeting, quick log card, Scan and water shortcuts).
- [x] Theme architecture + Botanical, Golden Hour, Open Air (light and dark); contrast tested; persisted.
- [x] Backup v3 with all new data; v1/v2 backups still restore.

## Everyday journal follow-ups

- [ ] Favorites and saved meals on Scan (Meal mode "add from saved").
- [ ] Reorder / rename favorites; frequent-foods tab (frequency already boosts search).
- [ ] Corrections for plate (region) results and for "Something else" picks (today: only the single-food suggestion card).
- [ ] Week strip or month dots in the journal calendar (native date input today).
- [ ] Future themes: Higher Ground, Vivid, Coastal, Woodland, Midnight, Earth & Clay, seasonal collections.

## Done in 1G

- [x] Optional exercise context, sports and athletic level in the profile.
- [x] Activity schedule with weekly rules and exceptions; competition mode.
- [x] Fueling timeline and associations; per-session guidance with sources.
- [x] Backup v4. Delete the schedule on its own.

## 1G follow-ups

- [ ] Inspect full texts of SDA 2014, IOC REDs 2023 and AAP 2011 (owner-supplied copies) and upgrade them from partial.
- [ ] AAP heat-illness guidance for children (Pediatrics 2011) for heat education.
- [ ] Professional review (RD, CSSD) of the 28 rules, especially before any adolescent amounts (Desbrow 2021 per-kg suggestions) are considered.
- [ ] Daily carbohydrate by training load only with a professionally agreed mapping from schedule to load.
- [ ] Week view of the schedule; copy a competition; start "Log this" from a planned item.
- [ ] Time-zone travel: sessions are local wall-clock times.

## Done in 1H

- [x] Silent nutrition coach: Today ideas, Insights, Settings → Nutrition Guidance; rule-based, no AI, no chat.
- [x] Activity, competition-day, meal, nutrient and pattern suggestions reusing 1F.1/1G evidence.
- [x] Food ideas from favorites, saved meals, recent foods, saved products and the USDA catalogue, with restriction screening.
- [x] Preferences in backups; guidance history device-only.

## 1H follow-ups

- [ ] Inspect NIH ODS fact sheets and the Dietary Guidelines for Americans (owner-supplied copies) before any food-source or food-group guidance.
- [ ] Professional review (RD, CSSD) of coach copy, restriction screening and the adolescent experience.
- [ ] Ingredient and allergen data for generic foods (none in USDA records); until then screening stays name-based and conservative.
- [ ] Owner feedback on the heuristics (windows, thresholds, how many ideas on Today).
- [ ] "Log planned item" from a competition-day card (needs the 1G follow-up).

## Done in 1I-A

- [x] Floral and Alpine themes (light and dark), with typography, radii, shadows and art packs as theme data.
- [x] Visual and Data views: one setting, toggle on every screen and in Settings, persisted, in backups.
- [x] All screens restyled through shared tokens and classes; no duplicate pages.
- [x] Pre-paint of theme, art and view (no Botanical flash, no layout shift from art).

## 1I-A follow-ups

- Owner review of the SVG artwork against the mocks. If painterly raster art is wanted, it can replace a pack's `Top`/`Foot` with optimised WebP/AVIF (≤ 60 KB each, light and dark variants) without touching screens; keep it precached.
- Component-level Data view enhancements where data already exists: e.g. a compact all-nutrients table on Nutrition, a week table beside the daily chart. Deferred to the content assignments.
- Page-level content consolidation (repeated explanatory notes on Nutrition, Fueling and Insights) belongs with the content assignments; 1I-A only restyled disclosures and folded the Science & Data Sources verification note.
- Visual view summary tiles wrap long estimates ("~488 kcal") on 360 px screens; consider shorter labels or a two-row layout after owner testing.
- Theme ideas ready for the art-pack mechanism: pink/blossom (reuse `floral` with a pink palette), minimalist (`art: 'none'`, `CLASSIC_STYLE`), seasonal packs (autumn leaves, winter pines).

## Future visual refinement

- [ ] Optional themes: Botanical (current default), Golden Hour, Open Air, Higher Ground, Vivid, Coastal, Woodland, Midnight, Earth & Clay — accessible, consistent layout, understated.

## Other
- [ ] Undo delete.
- [ ] Tune label auto-capture (stillness ticks, 4-value threshold) and OCR preprocessing from real packaging.
- [ ] Non-US label formats.

## Recognition follow-ups

- [ ] Tune confidence bands (60 % / 30 % / 15 %) and sampling cadence from owner testing.
- [ ] Tune fusion weight (50/50) and non-food threshold from owner testing.
- [ ] Measure WebGPU vs WASM on Android Chrome and iOS Safari; keep WebGPU only if faster and identical in output.
- [ ] Lower worker memory if phones struggle with both models (e.g. `enableCpuMemArena: false`, release the dishes session when idle).
- [ ] Optional cross-origin isolation (e.g. coi-serviceworker) for multi-threaded WASM on GitHub Pages.
- [ ] Torch toggle in low light.
- [ ] Linear probe on SigLIP embeddings if zero-shot confusions are systematic.

## Soon

- [ ] Accessibility audit (contrast of gold on ivory, focus order, screen-reader labels).
- [ ] Component tests for the entry form.
- [ ] Run the Playwright smoke test (barcode, label, edit, backup) in CI.

## Later

- [x] Activity sessions as first-class records (1G: `activityPlans`; links in `entryLinks`, not in the entry).
- [ ] Capacitor shell and native adapters.
- [ ] Optional encrypted backups.

## Won't do (guardrails)

- Chatbot, weight-loss/cutting features, calorie restriction targets, punitive scores, "good/bad" food labels.
