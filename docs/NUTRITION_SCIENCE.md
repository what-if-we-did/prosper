# Nutrition science — sources, methods and validation

This document is a permanent project standard. It governs 1F (Nutrition Awareness) and must also govern 1G (Athletic Fueling) and 1H (Silent Nutrition Coach).

## Principles

- Reference values come only from published, independently verifiable sources. No AI-generated requirements, no unsupported multipliers, no speculative medical conclusions.
- Calculations are deterministic and local. The same journal and profile always give the same numbers.
- Recorded intake, estimated food composition, unknown values, dietary reference values and individual clinical requirements are different things and are always presented as such.
- Missing nutrient data is never zero. Intake below an RDA or AI is not evidence of inadequacy. Logs alone never establish a deficiency, dehydration, toxicity, disease, impaired recovery or low energy availability.
- Prosper is **not** clinically validated, medically approved or professionally reviewed. No qualified professional has reviewed it yet; say so wherever it matters.

## Source hierarchy

1. **National Academies of Sciences, Engineering, and Medicine (formerly IOM) Dietary Reference Intakes** — primary standard.
   | Id in dataset | Report | Published | URL |
   |---|---|---|---|
   | `nasem-1997` | Calcium, Phosphorus, Magnesium, Vitamin D, and Fluoride | 1997 (calcium & vitamin D superseded 2011) | https://nap.nationalacademies.org/catalog/5776 |
   | `nasem-1998` | Thiamin, Riboflavin, Niacin, B6, Folate, B12, Pantothenic Acid, Biotin, Choline | 1998 | https://nap.nationalacademies.org/catalog/6015 |
   | `nasem-2000` | Vitamin C, Vitamin E, Selenium, Carotenoids | 2000 | https://nap.nationalacademies.org/catalog/9810 |
   | `nasem-2001` | Vitamin A, Vitamin K, Copper, Iodine, Iron, Manganese, Zinc (and others) | 2001 | https://nap.nationalacademies.org/catalog/10026 |
   | `nasem-2005-macro` | Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, Amino Acids | 2002/2005 | https://nap.nationalacademies.org/catalog/10490 |
   | `nasem-2005-water` | Water, Potassium, Sodium, Chloride, Sulfate | 2005 (sodium & potassium superseded 2019) | https://nap.nationalacademies.org/catalog/10925 |
   | `nasem-2011` | Calcium and Vitamin D | 2011 | https://nap.nationalacademies.org/catalog/13050 |
   | `nasem-2019` | Sodium and Potassium | 2019 | https://nap.nationalacademies.org/catalog/25353 |
   | `nasem-tables` | DRI Summary Tables (appendix of the 2019 report) | 2019 | https://www.ncbi.nlm.nih.gov/books/NBK545442/ |
2. **USDA DRI Calculator for Healthcare Professionals** (`usda-dri-calculator`) — independent calculation benchmark: https://www.nal.usda.gov/human-nutrition-and-food-safety/dri-calculator
3. **NIH Office of Dietary Supplements** (`ods`) nutrient recommendations and health-professional fact sheets: https://ods.od.nih.gov/HealthInformation/nutrientrecommendations/ — each nutrient links its own fact sheet (`factSheet` in the dataset).
4. **USDA FoodData Central** — food composition (SR Legacy 2018-04, FNDDS 2021–2023; see HANDOFF 1D-C).
5. **FDA Nutrition Facts label standards** — interpretation of label units (2016/2020 rule: vitamin A µg RAE, folate µg DFE, vitamin E mg alpha-tocopherol, vitamin D µg).

FDA Daily Values are **not** used as personal references and are never substituted for DRIs. Dietary Guidelines for Americans limits (e.g. < 10 % of energy from added sugars or saturated fat) are not DRIs and are not shown as targets.

For 1G/1H, adolescent and athletic guidance must come from AAP, ACSM, the Academy of Nutrition and Dietetics (and Dietitians of Canada / ACSM joint position on nutrition and athletic performance) and peer-reviewed consensus statements (e.g. IOC consensus on REDs), with publication date, population and superseded status recorded the same way.

### Athletic guidance (1G)

Sports-nutrition guidance is kept apart from the DRIs, in `domain/athletic/guidance.json`, and never changes a reference value.

- **Sources:** ACSM/AND/DC 2016 (full text), NATA 2017 (full text), Desbrow 2021 (full text), and SDA 2014, IOC REDs 2023 and AAP 2011 (abstracts).
- **Who gets numbers:** quantitative ranges are applied only to adults (19+). Adolescents (13–18) get food-based guidance; children and people of unknown age get only all-ages guidance.
- **Details:** rules, populations, verbatim evidence, validation and blockers are in [ATHLETIC_SCIENCE.md](ATHLETIC_SCIENCE.md).

### Nutrition guidance (1H)

The coach adds no reference values, thresholds or sources. Adult-only observations compare complete days with verified, non-approximate references from `referenceFor`; everything else is food ideas from composition data or the 1G rules. Its own windows and thresholds are product heuristics, labelled in the app. ODS food-source lists and DGA food-group guidance are suppressed (not inspected: HTTP 403 / host not reachable). Details: [COACHING_SCIENCE.md](COACHING_SCIENCE.md).

## Scientific acceptance gate (permanent, from 1F.1)

No nutritional value, reference or interpretation ships in 1G, 1H or later until it meets all eight conditions:

1. **Authoritative published evidence.** It comes from a primary authoritative publication.
2. **Traceable provenance.** The source, table or section, URL and version are recorded in the registry.
3. **Deterministic calculation.**
4. **Independently verified expected values.** The test fixtures come from the source or an official calculator, never from the implementation or from memory.
5. **Stated population applicability.**
6. **Explicit uncertainty.** A value that is not verified has the status "pending" and is not shown.
7. **User-accessible attribution.** Users can see the source in Settings → Science & Data Sources and on the detail page.
8. **No unsupported medical claims.**

The process is described in [SCIENTIFIC_VALIDATION.md](SCIENTIFIC_VALIDATION.md).

## Source registry and transparency (permanent requirement)

- **One registry:** `src/domain/sources/registry.json` (+ `registry.ts`) lists every source Prosper uses — reference standards, food composition, recognition technology, and (empty until used) athletic and wellness guidance. Each entry: organisation, publication, kind, role, official link, version, date last verified (stated honestly), limitations. Since 1F.1 the registry also records a verification status (Independently source-verified / Partially verified / Verification pending / Superseded), the actual inspection date (`verifiedOn`, null if the source could not be inspected), the table or section inspected, and the calculations it supports. Datasets refer to sources by id (`dri.json` keeps only ids), so metadata is never duplicated.
- **Descriptors are factual:** "authoritative consensus report" (NASEM), "government-published" (ODS, USDA), "government regulation" (FDA), "crowd-sourced open database" (Open Food Facts), "open-source machine-learning model" / "open-source software". Nothing is called peer-reviewed or professionally endorsed unless that is true.
- **Users can inspect it:** Settings → Science & Data Sources shows the registry; each nutrient detail has **About this reference** (origin of the value, why it applies to the profile, how recorded intake was calculated, label-reported vs estimated vs missing, and whether foods were identified with AI-assisted recognition). Reference values, food composition and AI identification are always described separately.
- **Rule for 1G/1H and later:** a source is added to the registry in the same change that first uses it, never before; guidance categories stay empty until then.

## Reference dataset

`src/domain/dri/dri.json` (version-controlled, machine-readable, separate from UI), read only by `src/domain/dri/references.ts`.

- **Scope:** healthy people aged 9 and older, female and male, life-stage bands 9–13, 14–18, 19–30, 31–50, 51–70, 71+. Pregnancy and lactation are **not** included.
- **Per nutrient:** chemical form (where it matters), unit (Prosper catalogue unit), intake reference type (`RDA` or `AI`) with female and male values per band, optional per-kg RDA with its equation, optional UL with `appliesTo` (`total`, `supplemental`, `synthetic`, `preformed`) and `comparable`, optional sodium CDRR, source ids, fact sheet URL, limitations.
- **Applicable age range / sex / life stage:** by band index and sex arrays. **Source organisation, URL and publication date:** in `sources`, referenced by id. EARs are deliberately not used (they are for assessing groups).
- **Also:** AMDRs by life stage (`adolescent` = ages 4–18 table, `adult` = 19+), and `noReference` explanations for energy, fat, saturated fat, trans fat, total and added sugars and cholesterol.

### Supported references

| Nutrient (form) | Type | UL compared with food totals? |
|---|---|---|
| Protein (g) | RDA (tabulated g/day, or 0.95 / 0.85 / 0.80 g/kg × weight) | no UL |
| Carbohydrate (g) | RDA 130 | no UL |
| Fiber (g) | AI | no UL |
| Fluids — beverages incl. drinking water (mL) | Approximate reference ("≈ AI"): beverage portion of the total water AI, IOM 2005 Table S-2 | no UL |
| Vitamin A (µg RAE) | RDA | **No** — UL is for preformed retinol only |
| Vitamin C (mg) | RDA | Yes |
| Vitamin D (µg, D2 + D3) | RDA | Yes |
| Vitamin E (mg alpha-tocopherol) | RDA | **No** — supplemental alpha-tocopherol only |
| Vitamin K (µg phylloquinone) | AI | no UL |
| Thiamin, riboflavin (mg) | RDA | no UL |
| Niacin (reference mg NE; foods report preformed mg) | RDA | **No** — synthetic forms only |
| Pantothenic acid (mg), biotin (µg) | AI | no UL |
| Vitamin B6 (mg) | RDA | Yes |
| Folate (µg DFE) | RDA | **No** — synthetic folic acid only |
| Vitamin B12 (µg) | RDA | no UL |
| Choline (mg) | AI | Yes |
| Calcium, phosphorus, iron, zinc (mg); selenium, iodine (µg); copper (mg); manganese (mg) | RDA (manganese AI) | Yes |
| Magnesium (mg) | RDA | **No** — supplements/medicines only |
| Potassium (mg) | AI (2019) | no UL |
| Sodium (mg) | AI (2019) plus CDRR (1,800 / 2,300 mg) | no UL (removed in 2019) |
| AMDR protein / carbohydrate / fat (% energy) | AMDR | — |

Energy, total fat, saturated fat, trans fat, total sugars, added sugars and cholesterol: recorded intake only, with the reason no DRI target is shown. **No Estimated Energy Requirement is calculated**: Prosper has no calorie targets, budgets or deficits.

### Selection rules (`references.ts`)

- Band from age alone; adolescents never receive adult values (age 18 → 14–18; 19 → 19–30). Note: `domain/profile.ts lifeStage()` (1E) calls < 18 "adolescent"; the DRI engine uses the DRI bands, where 18 is still in 14–18.
- No age → every reference suppressed ("add your age"); ages 5–8 → unsupported life stage, suppressed. Intake is still shown.
- Sex unspecified → a reference is shown only if the published female and male values are identical for that band; otherwise suppressed ("needs sex").
- Protein: with a weight in the profile, RDA = per-kg RDA × weight, rounded to the gram (same method as the USDA calculator; sex not needed). Otherwise the tabulated value (reference body weights).
- Height and activity never change a value. Athlete mode, or exercise context, only adds a note pointing to Fueling (1G), which holds separate sports guidance.
- ULs are flagged only when `comparable` (UL applies to total intake) and recorded intake for that day exceeds it, worded as "ULs describe usual intake over time; a single day is not a medical finding".

## Food data and chemical forms

- USDA ingestion (`tools/build-generic-foods.mjs`) now also maps FDC 1170 pantothenic acid, 1176 biotin and 1101 manganese. Rebuilt from the same pinned downloads (SHA-256 verified): **no existing value changed**, 897 foods gained pantothenic acid and 906 manganese (SR Legacy only; FNDDS reports neither). Biotin is in neither dataset.
- Forms: USDA nutrient 1106 is vitamin A **RAE**, 1190 folate **DFE**, 1109 vitamin E **alpha-tocopherol**, 1114 vitamin D (D2 + D3) µg, 1185 vitamin K **phylloquinone**, 1167 **preformed niacin**. US labels (2016/2020 rule) use the same forms for A, folate and E. The label parser no longer maps a bare "folic acid" amount to folate (µg folic acid ≠ µg DFE); IU values are never parsed.
- Open Food Facts vitamin A, folate and vitamin E values may be in other forms (retinol equivalents, IU conversions, folic acid). They are kept on the entry but counted as **"another form"** in analysis — out of totals, shown in coverage — never converted.
- Niacin: references are niacin equivalents (NE, includes tryptophan conversion); foods list preformed niacin. Compared with a stated caveat; no conversion invented.
- Copper: DRIs are published in µg; Prosper records copper in mg, so the dataset stores 0.7 / 0.89 / 0.9 mg (exact ÷ 1000).

## Aggregation and completeness (`domain/nutritionAnalysis.ts`)

- Computed from journal entries on demand; nothing is persisted, so edits, deletions, re-logs, undo and restore are always reflected. Meals have no totals (1D-B), so items count once.
- Per nutrient and period: sum of known values, split into **label/product-reported** (`verified`) and **estimated** (generic/typical); entries with the value missing; entries with a value in another form; foods missing it.
- Coverage = entries with data ÷ entries expected to have it. Plain water and other zero-energy drinks that report nothing are not counted as missing micronutrient data; foods are not expected to report fluids; drinks without a fluid amount are missing fluid data.
- Fluids = sum of `hydration.fluidMl` over **drink entries only** (1F.1). Water in foods such as soup is not counted, because the reference is the beverage portion of the total water AI. The comparison is labelled approximate: the formal AI is for total water, and beverage volume isn't the same as water content. Each entry is counted once, with no double counting.
- Day: recorded total ("≥" when some entries lack it). Week (Sunday–Saturday) and month: average across **logged days with data**; unlogged days are excluded, never zero; min/max, days with incomplete data, logged vs unlogged days.
- Energy split: protein 4, carbohydrate 4, fat 9 kcal/g, with alcohol excluded. It is shown against the AMDR **only when every entry has all three macronutrients** (1F.1); otherwise it is suppressed with an explanation.

## Independent validation fixtures

**1F.1:** the independent evidence is now two fixture sets:

- `nasem-fixtures.json`: the NASEM DRI Summary Tables, extracted cell by cell and compared in `nasem.test.ts`;
- `calculator-fixtures.json`: USDA DRI Calculator output for 36 profiles, compared in `verification.test.ts`.

 Statuses are in `verification.json`. See [SCIENTIFIC_VALIDATION.md](SCIENTIFIC_VALIDATION.md). The 1F fixtures below share their author with the dataset, so they count as consistency checks only.

`src/domain/dri/fixtures.ts` holds expected values organised **by profile** (12 profiles: female and male at ages 11, 16, 25, 40, 60, 80), plus all 11 band boundaries (9, 13, 14, 18, 19, 30, 31, 50, 51, 70, 71), food-comparable ULs at 5 ages, the five non-comparable ULs, RDA/AI classification and sodium CDRR. They were transcribed by hand from the published summary tables, separately from `dri.json` (organised by nutrient), and are **not** produced by the implementation. Every supported nutrient is checked for every fixture profile (`references.test.ts`).

### Validation results

- All fixture checks pass (42 reference tests): 29 references × 12 profiles, every boundary, ULs, types, missing-profile handling, per-kg protein (0.8 × 70 = 56 g; 0.85 × 60 = 51 g; 0.95 × 40 = 38 g).
- Aggregation, completeness, form exclusion, portion scaling, period averaging, unlogged-day exclusion, meal/hydration double counting, edit/delete/undo/re-log recalculation and CSV totals: `nutritionAnalysis.test.ts`, `data/nutrition.test.ts`.

### Discrepancies and open verification

> Superseded by 1F.1. Every value now matches the NASEM Summary Tables. The two differences from the calculator are calculator errors. The beverage values are verified against IOM 2005 Table S-2. See SCIENTIFIC_VALIDATION.md for the current state; the notes below are kept for history.

- **The USDA DRI calculator and the NASEM/ODS web pages could not be opened from the build environment (network restricted).** Dataset and fixtures were transcribed from the published tables as known to the implementer; the two were written separately and agree, but they share one transcriber. **Before relying on these values, a reviewer should spot-check the 12 fixture profiles in the USDA calculator and the ODS tables** (owner acceptance step 7). Any difference must be resolved to the current primary NASEM table and recorded here.
- Protein: the DRI tables list g/day at reference weights; the calculator uses weight × g/kg. Prosper uses the per-kg method when weight is known, otherwise the table — both are NASEM methods.
- Fiber AI is derived from 14 g/1,000 kcal; Prosper uses the tabulated AI and does not rescale to logged energy (which would turn an energy log into a target).
- Fluids: compared with the beverage AI, not total water AI (Prosper does not estimate water in food).
- Sodium: the 2019 report replaced the UL with the CDRR; older sources still show a 2,300 mg UL. The current value is used.

## Supplements (Assignment 11)

Sources: FDA *Dietary Supplement Labeling Guide*, Chapter IV (`fda-supplement-labeling`, 21 CFR 101.36) and FDA *Converting Units of Measure for Folate, Niacin, and Vitamins A, D, and E* (2019; `fda-unit-conversion-2019`). Both inspected 2026-12-18 (fda.gov was reachable; ods.od.nih.gov still returns HTTP 403). Code: `domain/supplement.ts`; tests: `domain/supplement.test.ts` (expected values are the FDA guidance's own worked examples), `data/supplement.test.ts`.

- **Kept as printed.** Each label row keeps its name, amount, unit, chemical form and %DV. %DV is display-only and never a personal target. "Other ingredients" are stored as text and never counted.
- **Counted only in Prosper's recorded form.** A row adds to a nutrient total only when its amount is in the catalogue form (`NUTRIENT_FORMS`), as printed or through an FDA factor for the stated form:
  | Printed | Counted as | Basis |
  |---|---|---|
  | Folate mcg DFE (current label; folic acid in parentheses) | DFE as printed | FDA 2019 §III.A |
  | Folic acid mcg, row named “Folic acid” (pre-2016 label, no DFE given) | × 1.7 → DFE (converted) | FDA 2019 §III.A |
  | “Folate (as folic acid)” in plain mcg with no DFE and no folic-acid parenthetical | not counted (could be a DFE amount whose unit was lost; 11E) | — |
  | Vitamin A mcg (RAE on current labels) | as printed | FDA 2019 Table 1 fn 5 |
  | Vitamin A IU, single preformed form (retinol / retinyl ester) | × 0.30 → mcg RAE (estimated) | FDA 2019 Table 3 |
  | Vitamin D mcg / IU | as printed / × 0.025 (D2 and D3 alike) | FDA 2019 Table 4 |
  | Vitamin E mg (α-tocopherol label claim) / IU natural / IU synthetic | as printed / × 0.67 / × 0.45 | FDA 2019 Tables 5–6 |
  | Vitamin K with K1 (phylloquinone, phytonadione) stated | as printed | catalogue form is phylloquinone |
  | Minerals | as printed (declared as the element) | 21 CFR 101.36(b)(2)(ii) |
  | Other vitamins and macronutrients | as printed; g/mg/µg rescaled exactly | — |
- **Not counted (kept and labelled, never guessed, never zero):** an amount printed as an upper bound (“<1 g”, “Less than 1 g”: kept with its qualifier, 11E); no amount (e.g. proprietary blends); a weight the user marks as the whole compound (e.g. "magnesium citrate 500 mg" — no molecular-weight conversion); IU of a mixed or unstated form (vitamin A, E); vitamin K without a stated K1 form or as K2 ("other form"); a plain-mcg folate amount whose form is not stated (pre- and post-2016 labels differ); IU for any other nutrient; ingredients Prosper doesn't track (chromium, omega-3, botanicals).
- **Combined totals without double counting.** A supplement taken is one journal entry (`kind: 'supplement'`) whose nutrients are computed once at logging from the label snapshot, so every view counts it once. Tallies and period stats carry `food` and `supplement` parts of the same sum.
- **Partly known supplement values (11E).** When a label lists a nutrient on several rows and some can't be counted (no amount, compound weight, unstated form, unreadable unit, “less than”), the counted rows still add up, but the entry counts as missing data for that nutrient, so every total, Today summary, report and UL comparison shows a minimum (“≥”, “at least”). Rows in a form outside the total (vitamin K2 for the phylloquinone total) are not unknown contributions and don't make totals partial.
- **Name matching (11E).** A declared nutrient with its source (“Vitamin A (as beta-carotene)”, “Magnesium (as magnesium citrate)”) is that nutrient; a compound named on its own (“Beta-carotene 3 mg”, “Vitamin A palmitate 1 mg”, “Magnesium citrate 500 mg”) is a compound weight and isn't matched. A carotenoid-source vitamin A row in mcg (RAE on current labels) counts toward total vitamin A, adds nothing to preformed vitamin A, and IU of carotenoid forms is never converted.
- **Serving sizes (11E).** Fractions are read (“1/2”, “½”, “1½”, “1 ½”, “1 1/2”, decimals); ambiguous OCR (“11/2”, zero denominators) is not guessed. If no serving size is read, the scan leaves it blank and it must be entered from the label before saving.
- **Provenance wording (11E).** Label amounts — scanned, typed or confirmed by the user — are “as reported on a label”, never “verified”; converted amounts are “converted (FDA factor)”; barcode lookups supply only name and brand. “Independently source-verified” is used only for reference values in the DRI dataset.
- **Not on the label ≠ zero ≠ missing.** A nutrient a supplement label doesn't list is excluded for that entry (not zero and not counted as missing coverage), because Supplement Facts may not declare zero amounts. A listed nutrient that can't be counted is missing (or "other form") for that entry.
- **Energy split** (AMDR) describes food and drinks only; supplements are left out of it.
- **History.** Entries keep the label they were logged with; editing or deleting a saved product never changes past entries.
- **No recommendations.** Prosper does not recommend supplements, products, doses or combinations, and makes no safety, effectiveness or athletic-eligibility claims. Labels are manufacturer statements that Prosper does not verify.

### Upper-limit context with supplements (11D)

Code: `domain/supplementUL.ts` (`upperLimitContext`, `upperLimitDays`), `domain/dri/references.ts` (`upperLimitFor`); tests: `domain/supplementUL.test.ts`. UL values and their scope (`appliesTo`) are the NASEM DRI summary-table values and footnotes already verified in 1F.1 (`verification.json`); for this assignment each stored scope was checked against the footnote text quoted in that verification evidence (not re-fetched: NCBI returns a captcha to automated requests) rather than assumed, and each was consistent. A UL is compared only when its verification record is `verified` for the person's band.

| UL | NASEM scope (summary-table footnote) | What Prosper compares |
|---|---|---|
| Vitamin C, D, B6, choline, calcium, iron, phosphorus, zinc, selenium, copper, manganese, iodine | Total intake from food, water and supplements | Recorded food + drinks + supplements for the day |
| Magnesium | Pharmacological agents only, not food and water | Supplement magnesium (elemental, as declared); food never included |
| Vitamin A | Preformed vitamin A only | Supplement rows in a stated preformed form (retinol, retinyl esters); carotenoid rows add nothing; mixed or unstated forms are not counted. Preformed vitamin A in food can't be separated from RAE, so any food with vitamin A makes the amount a minimum |
| Vitamin E | Any form of supplemental α-tocopherol; synthetic forms from supplements and fortified foods | Stated natural forms (d-/RRR-α-tocopherol and esters): mg as printed or IU × 0.67. Synthetic (dl-/all-rac) and unstated forms are **not compared** (see outstanding verification) |
| Niacin | Synthetic forms from supplements, fortified foods or both | All supplement niacin; fortified-food niacin can't be separated, so food with niacin makes the amount a minimum |
| Folate | Synthetic forms (folic acid) from supplements, fortified foods or both | Folic acid only where printed as such: the parenthetical on current labels, or a row named “Folic acid” in mcg/mg. Never derived from DFE (11E). Rows with a compound weight, no amount or “less than” are not compared. Methylfolate and other forms are not compared (a mixed row keeps its printed folic acid as a minimum); fortified-food folic acid can't be separated |

Rules:
- **Never zero for missing.** A row that can't be placed in scope makes the amount "at least"; "above the UL" is said only when that minimum exceeds the UL. With nothing countable the comparison is withheld with the reason.
- **Precision (11E).** Comparisons use unrounded amounts; displayed amounts get as many decimals as needed so an amount above the UL never shows as equal to it.
- **Per day.** ULs are daily values: each day is compared on its own; weeks and months show how many logged days were compared and how many were above.
- **Wording is factual**: "recorded … is above the UL for ages X–Y (value)", the UL's scope and verification, and "ULs describe usual intake over time … not a medical finding; no dosing advice". Never "unsafe", "toxic", "too much" or any suggestion to change a dose.
- **Ages.** No age or an age under 9 → no comparison (never assumed adult). The DRI band comes from age alone (18 → 14–18, 19 → 19–30). Sex isn't needed: ULs are the same for females and males.
- **Under-19 exception (owner decision 11-1, 2026-12-18, provisional).** NASEM publishes ULs for ages 9–13 and 14–18 (same summary tables, source `nasem-tables`), and Prosper shows upper-limit context for those bands **only on days with a supplement that lists the nutrient** — enforced in the domain calculation (`upperLimitContext`), so nutrient details, Nutrition rows, reports and exports all follow it (11E, SUP-01). A food-only day is never compared for ages 9–18; on a day with such a supplement, a total-intake UL includes that day's food. This exception covers upper-limit context only: the adult-only rule for numeric intake guidance in Fueling and coach ideas (ATHLETIC_SCIENCE.md, COACHING_SCIENCE.md) is unchanged, and no adolescent receives adult values. Tested per age group (8, 9, 13, 14, 18, 19).
- **Reports and Insights.** The CSV adds food and supplement totals, days with a supplement amount, the UL, its scope, days compared and days above, and a section listing every supplement row as printed with whether and how it was added. Insights' "Supplements recorded" card states on how many recorded days each nutrient came from a supplement, from food and both; supplements are excluded from food variety, meal timing, "food recorded after sessions" and calendar food counts.

**Outstanding verification (owner)** — re-reviewed in 11E (2026-12-18). No new source could be inspected this session (automated fetches of the NIH ODS, NCBI and National Academies pages were blocked in this session's environment and were not retried by other means), so nothing below is newly verified; comparisons that depend on an unverified basis stay withheld:
1. **Vitamin E, synthetic forms — withheld.** FDA 2019 states 1 mg of label claim = 2 mg all-rac-α-tocopherol, while NASEM's UL is in mg of any form of supplemental α-tocopherol. Whether a dl-α label amount should be doubled for the comparison needs the NASEM vitamin E report or the ODS fact sheet. Stated natural forms are compared (label mg; IU × 0.67).
2. **Niacinamide — compared, nuance unverified.** The summary-table footnote recorded in 1F.1 applies the niacin UL to synthetic forms from supplements and fortified foods, which includes nicotinamide; the ODS discussion of nicotinamide (the UL is based on flushing from nicotinic acid) has not been inspected.
3. **Methylfolate and folinic acid — withheld.** No inspected source states whether the folate UL covers them.
4. **Folic acid conversion context — narrowed.** The FDA factor (1 mcg folic acid = 1.7 mcg DFE) is used only to express a printed folic acid amount as DFE for totals; folic acid is no longer derived from a DFE amount for the UL.
5. **Source- and form-specific UL scopes** rely on the footnote text quoted in 1F.1's `verification.json` evidence (NASEM DRI summary tables, NCBI NBK545442); re-inspection of the tables was not possible this session.
6. **ODS fact sheets** and **real Supplement Facts photos** for parser fixtures: not supplied (`reference/Supplements/` absent). All parser fixtures are synthetic; none is real-label validation.

## Known scientific limitations

- DRIs are population planning references for healthy people; individual needs vary. Short-term intake below an RDA/AI is not inadequacy; a single day above a UL is not toxicity.
- Not supported: pregnancy, lactation, ages under 9, medical conditions, vegetarian iron adjustment (×1.8), smoker vitamin C (+35 mg), sport-specific needs beyond the 1G rules in ATHLETIC_SCIENCE.md, sweat losses, sun-derived vitamin D. Supplements are logged since Assignment 11 (see above).
- Food data gaps: biotin and iodine are rarely known; manganese and pantothenic acid only from SR Legacy records; vitamin D and added sugars missing for many SR records; table salt usually unrecorded. Coverage indicators show this.
- Logged portions and generic records are estimates; recorded totals describe the record, not absorption.

## Separation of verification layers

1. **Scientific source verification (1F.1):** complete. All 567 values are verified against primary NASEM/IOM publications (beverage values via ChatGPT-assisted verification arranged by the owner), and also against the USDA DRI Calculator. The status of each value is shown in the app.
2. **Software testing** — the engine returns the dataset faithfully and aggregation is correct (done; automated).
3. **Professional clinical review** — not done. Prosper must not be described as clinically validated, medically approved or professionally vetted until a qualified professional (e.g. a registered dietitian) has reviewed it.
