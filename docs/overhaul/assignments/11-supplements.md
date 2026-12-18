# Assignment 11 — Supplements & nutrient tracking: implementation plan

**Status:** owner decisions recorded (see "Owner decisions"); verification materials pending. Nothing is implemented. Start only after owner stress testing and physical-device testing of 01–10 confirm the app is stable.

## Existing infrastructure to reuse (checked in code)
- **Label OCR:** `services/ocr` (Tesseract, offline) and `domain/labelParser.ts` (Nutrition Facts). Barcode lookup and saved products: `services/barcode`, `services/nutrition`, `db.products`.
- **Nutrients:** `domain/nutrients.ts`, including `NUTRIENT_FORMS` (vitamin A as RAE, folate as DFE, vitamin E form).
- **Upper limits:** `domain/dri/dri.json` / `references.ts` already carry ULs with `appliesTo: 'total' | 'supplemental' | 'synthetic' | 'preformed'` and a `comparable` flag (for example, the magnesium UL covers supplemental intake only). Supplement support depends on this.
- **Elsewhere:** journal entries (`EntryKind = 'food' | 'drink'`), meal and saved-meal persistence, transactional saves, undo, backup v4 with validation, and the source registry (NIH ODS is registered but only partly verified: ods.od.nih.gov returned HTTP 403 to automated fetches).

## Data model (one schema step, backward compatible)
1. **Supplement entries.** Add `EntryKind = 'supplement'` to journal entries. Each one is a normal journal entry, so it gets one id and is counted once everywhere.
   - `supplement` block: product name and brand, serving as printed (for example "2 tablets"), servings taken, and ingredients.
   - Each ingredient keeps the label's name, amount and unit, plus the chemical form where it is printed: "folic acid" vs "food folate", "retinyl palmitate" vs "β-carotene", "magnesium oxide".
   - Each ingredient also records how its nutrient amount was obtained: as printed on the label, converted (with the factor and its source), or unknown.
2. **Saved products.** `supplementProducts` table, or the existing `products` table with a `kind` field (decide during design). Holds label data per serving, with provenance: label scan, barcode, or manual.
3. **Routines.** `supplementRoutines`: product, usual servings, optional times and weekdays. A routine only *offers* a pre-filled entry; nothing is logged until the user confirms. Confirming uses a deterministic id per routine and date, so a double tap can't log twice (the same pattern as planned-item logging).
4. **Migrations.** IndexedDB v6 adds tables and indexes only. Backup v5 adds the new tables. v1–v4 backups still restore, and v5 parsing rejects malformed supplement data. Existing entries are untouched.

## Nutrition logic (needs separate justification, sources and tests)
- **Totals.** Recorded totals include supplement amounts. Each tally gains a `bySource` split, `{ food, supplement }`, computed from the same entries, so nothing is counted twice. Missing values stay missing, and partial coverage marks (≥) apply as now.
- **Form-aware conversion, only where an authoritative factor exists.** Examples: folic acid → DFE (1 µg = 1.7 µg DFE), and vitamin A from retinol vs β-carotene (RAE factors), both from the National Academies DRI reports and the ODS fact sheets. With an unknown form, the amount is kept and shown as "form not stated", and it is left out of form-specific comparisons rather than guessed.
- **Upper limits compared like for like.**
  - `supplemental`-only ULs (magnesium) compare against supplement intake only.
  - `synthetic` ULs (folate, niacin, vitamin E) compare against the synthetic forms recorded.
  - `preformed` ULs (vitamin A) compare against preformed vitamin A only.
  - `total` ULs compare against food plus supplements.
  - Where `comparable` is false, or the age group has no UL, nothing numeric is shown.
  - The existing age safeguards apply: under-19 numeric comparisons follow the current rule (adults only unless the owner decides otherwise; this needs an explicit decision).
  - The wording is factual, for example "recorded supplemental magnesium is above the UL for adults (350 mg/day)", with the source, and never "unsafe", "toxic" or any dosing advice.
- **Not included:** dosage or product recommendations, deficiency or adequacy conclusions, interaction warnings, or "take this" ideas in Insights.

## Interface
- **Scan:** a "Supplement Facts" mode that reuses OCR, with a parser for the Supplement Facts layout (amount per serving, %DV, ingredient forms, "Other ingredients" ignored). Then a confirm screen: serving count, edit each ingredient, and save as a product.
- **Manual entry** with ingredient rows and a search of saved supplement products.
- **Journal:** supplements appear as their own group on the day, with edit, delete, undo and re-log.
- **Today:** routines appear as "Not yet logged today" with a one-tap Confirm (opens the pre-filled form) and Skip. There is no reminder pressure and no streaks.
- **Nutrition:** nutrient detail and micros show "from food / from supplements" (Visual: split bar; Data: two columns). Upper-limit context sits in the nutrient detail, linked to sources. The report and CSV gain a source column.
- **Insights:** observations only, for example "Iron was recorded from food and a supplement on 5 of 7 days". No suggestions to take supplements.
- **Settings:** supplement routines and saved products, plus a statement that labels are self-reported and not verified by the FDA.
- **Themes:** Floral/Alpine, light/dark and Visual/Data through the existing components and tokens. Capture and confirmation screens have no view toggle.

## Sources (to add or verify in the registry before release)
NIH ODS fact sheets (per nutrient, health-professional versions), the NASEM DRI reports already registered (with UL tables and their `appliesTo` scope), and the FDA Supplement Facts labelling rules (21 CFR 101.36) for the parser. Because ods.od.nih.gov blocks automated fetches, the owner may need to supply the PDFs for verification, as was done for niacin.

## Tests
- Parser fixtures from real Supplement Facts layouts (owner-supplied photos or transcriptions).
- Combined food plus supplement aggregation, with no double counting across Today, Journal, Nutrition, Insights, Fueling and the report.
- Form conversion only with known factors; an unknown form is never converted.
- UL scope by `appliesTo`, including adolescent and unknown age.
- Routine confirmation is idempotent and never logs automatically.
- Undo and backup round-trips, plus v1–v4 compatibility.
- Browser checks in the 8 combinations.

## Delivery in phases (each reviewed by the owner)
1. **11A:** data model, manual entry, Journal, totals by source, backup v5 and tests.
2. **11B:** Supplement Facts scanning and saved products.
3. **11C:** routines with confirm-to-log on Today.
4. **11D:** upper-limit context, Nutrition, report and Insights observations, and source verification.

## Owner decisions (recorded 2026-12-18)
1. **Under-19 upper-limit comparisons: yes, for now (provisional).** Numeric supplement upper-limit context is shown for ages covered by the DRI tables, which publish ULs for children and adolescents. This is a deliberate exception to the existing rule that numeric comparisons are for adults 19+. The exception covers supplement UL context only; food-intake comparisons and coach ideas keep the adult-only rule. Before release, 11D must document this exception in `docs/NUTRITION_SCIENCE.md` with its sources and test it per age group. The owner may revisit it.
2. **Product storage: one products table with a `kind` field (`'food' | 'supplement'`).** Chosen as the most efficient and user-friendly option:
   - one search, barcode and saved-product path;
   - one backup table (old backups default to `food`);
   - no duplicate code.

   The interface still keeps them apart: supplement products appear only in supplement entry and the Settings supplement list, and food search never shows supplements.
3. **Barcode lookup (Open Food Facts) for supplements: yes.** It follows the existing consent setting (ask / always / never) and sends only the barcode number. When a lookup finds nothing, or finds incomplete data, the app falls back to the label scan or manual entry, and the result is never treated as verified.
4. **Verification and fixture materials: placeholder below; the owner will supply them.**

## Owner-supplied materials (placeholder — to be completed by the owner)
| Material | Purpose | Status |
|---|---|---|
| NIH ODS fact-sheet PDFs (health-professional versions) for the nutrients in scope | Verify RDAs/AIs, ULs, UL scope (`appliesTo`) and form conversion factors in the source registry | _To be added_ |
| Supplement Facts label photos (multivitamin, single nutrient, gummy, mineral with stated form, label with "Other ingredients") | Parser fixtures and OCR testing | _To be added_ |
| Additional references (e.g. NASEM report sections, 21 CFR 101.36) | Parser rules and labelling conventions | _To be added_ |

Location when supplied: `reference/Supplements/` (re-include it in `.gitignore` like the other reference folders). Remove personal information from the photos before committing them.
