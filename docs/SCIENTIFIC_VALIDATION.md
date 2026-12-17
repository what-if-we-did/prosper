# Scientific validation (Assignment 1F.1)

Status: **nearly complete; one material reference is still pending.** Every value Prosper shows has now been verified against the primary NASEM DRI Summary Tables, and also against the USDA DRI Calculator. The one exception is the beverage fluid AI, which is hidden until it is verified. See [Blockers](#blockers).

Dataset: `src/domain/dri/dri.json` version **1F.1**. Machine-readable manifest: `src/domain/dri/verification.json`, which must have the same version as the dataset; the engine refuses to load if they differ. Verification date: **2026-12-17** (the date the sources below were actually retrieved).

## Scope

Assignment 1F.1 audits every reference value Prosper shows. It checks:

- age bands and boundaries, sex and life stage;
- RDA, AI, UL, CDRR and AMDR values;
- units and chemical forms;
- weight-based protein;
- which intake sources each UL applies to;
- revisions and superseded values.

It also audits how logged intake is compared with those references.

1F.1 added no new nutritional features.

## Sources inspected

| Source | Result |
|---|---|
| NASEM, *Dietary Reference Intakes for Sodium and Potassium* (2019), Appendix J **DRI Summary Tables**, NCBI Bookshelf NBK545442 | **Inspected on 2026-12-17.** The project owner supplied a saved copy of the page, because the site refused automated access. Seven tables were read: RDA/AI (Vitamins; Elements; Total Water and Macronutrients), AMDR, CDRR, and UL (Vitamins; Elements), with their footnotes. The cells are stored verbatim in `nasem-fixtures.json`. |
| NASEM, "Recommended Dietary Allowances and Adequate Intakes, Total Water and Macronutrients" and AMDR tables (prepublication PDF) | **Inspected.** Supplied by the project owner. Its values match the NCBI tables. Bold type marks RDAs and an asterisk marks AIs. |
| NASEM, *Dietary Reference Intakes for Sodium and Potassium* (2019) full report PDF, doi:10.17226/25353 | **Inspected.** Supplied by the project owner. Table S-2 (sodium AI, UL ND, CDRR), Table S-1 (potassium) and Appendix J. |
| NIH ODS, *Niacin: Health Professional Fact Sheet* (updated 2022-11-18) | **Inspected.** Supplied by the project owner. Table 1 (RDAs) and Table 3 (ULs, both sexes). |
| 21 CFR 101.9, edition 2025-04-01 | **Inspected.** A saved copy supplied by the project owner: paragraph (c)(8)(iv) and footnotes 2–7, which set label units and forms. |
| USDA NAL, *DRI Calculator for Healthcare Professionals*, nal.usda.gov/human-nutrition-and-food-safety/dri-calculator | **Inspected live.** Output for 36 profiles, plus the per-nutrient footnotes. It cites IOM 2006 (doi 10.17226/11537), IOM 2011 (10.17226/13050), NASEM 2019 (10.17226/25353) and NASEM 2023 (10.17226/26818). |
| USDA ARS, FoodData Central downloads (SR Legacy 2018-04, FNDDS 2024-10-31) | **Inspected.** SHA-256 matched; nutrient ids and units were read from `nutrient.csv`. |
| FDA, "Changes to the Nutrition Facts Label" | **Inspected.** Covers the 2016 rule and which amounts are mandatory. |
| Individual NASEM reports other than 2019 (nationalacademies.org) | **Not inspected** (Access Denied). Their values are covered by the Summary Tables, which reproduce them. |
| 2005 Water report: the beverage portion of the total water AI | **Not inspected.** This is the remaining blocker. |
| Other NIH ODS fact sheets | **Not inspected** (HTTP 403). Not material: the primary NASEM tables were inspected instead. |

Bot protection was not circumvented. Where automated access was refused, the copies came from the project owner, and the registry says so. Each source's status is shown in Settings → Science & Data Sources.

## Methodology

1. **Calculator fixtures.** `src/domain/dri/calculator-fixtures.json` holds 36 profiles. Each profile records its inputs (sex, age, height, weight, activity) and the calculator's own output strings, such as `"900 mcg"`, `"3,000 mcg"`, `"56 grams"` and `"ND"`. The profiles cover:
   - both sexes at ages 9, 11, 13, 14, 16, 18, 19, 25, 30, 31, 40, 50, 51, 60, 70, 71 and 80, which includes every band boundary;
   - a range of body weights, including 120 kg and 80 kg.

   Height was 135–177 cm and activity was "low active". The pregnancy field was left out because the calculator rejects it for males and for ages outside 14–50. These values were produced by the USDA calculator, not by Prosper.
2. **Automated comparison.** `src/domain/dri/verification.test.ts` runs the Prosper engine on every fixture profile. It converts units (mcg, mg and g) and compares every RDA, AI, UL and CDRR, plus protein, with the calculator. The only exceptions are the documented discrepancies below; the test lists them explicitly.
3. **UL applicability.** The calculator footnotes were read for every UL that Prosper does not compare with food totals.
4. **Manifest.** Every value carries one of four statuses in `verification.json`:
   - **Independently source-verified:** the source was inspected and every implemented value was compared with it.
   - **Partially verified:** some values or aspects were verified; the evidence entry says which.
   - **Verification pending:** the value has not been compared with an inspected source.
   - **Superseded:** replaced by a later revision and kept only for history.

   The engine reads this manifest. A reference whose verification is **pending is not shown**: the app shows recorded intake with the message "has not yet been verified".
5. **Fixture independence.** The 1F hand fixtures (`fixtures.ts`) were written from the same knowledge as the dataset. They check transcription consistency only and do not count as independent verification. The independent evidence is the calculator fixtures and the NASEM fixtures.
6. **Primary-table fixtures.** A script extracted every cell for ages 9 and over from the NCBI tables, verbatim (`nasem-fixtures.json`), using no Prosper code or data. `src/domain/dri/nasem.test.ts` checks each nutrient at every band start and end, for both sexes. It checks:
   - the value, after unit conversion (µg, mg, g);
   - RDA vs AI (from the asterisk);
   - the UL (ND means no UL);
   - the sodium CDRR;
   - the AMDRs.

## NASEM table comparison results

All **336 intake cells** (28 nutrients × 2 sexes × 6 bands), all **204 UL cells** (17 nutrients × 2 × 6, including ND), the RDA/AI classification of all 28 nutrients, the 6 CDRR bands and the 6 AMDR ranges **match `dri.json` exactly**. No value changed.

## Calculator comparison results

There were 1,872 value comparisons across 36 profiles, and **1,842 agreed**. The 30 differences:

| Difference | Count | Resolution |
|---|---|---|
| Protein with no weight in the profile: the calculator always uses the entered weight | 14 | Expected. With the profile's weight, protein matched in **every** profile; for example, female 13 y at 45 kg gives 43 g, male 9 y at 30 kg gives 29 g, male 40 y at 120 kg gives 96 g, and female 16 y at 80 kg gives 68 g. This confirms 0.95 / 0.85 / 0.80 g/kg. |
| Niacin UL, females 9–50 | 10 | **D2.** The calculator shows 35 mg for ages 9–18, 20 mg for 19–30 and 30 mg for 31–50. The same calculator gives males 20 mg (9–13), 30 mg (14–18) and 35 mg (19+), and females 51+ get 35 mg. The female values are not internally consistent. **Resolved:** the NASEM UL table and the ODS niacin fact sheet (Table 3) give 20 / 30 / 35 mg for both sexes, which is what Prosper uses. This is a **calculator error**; Prosper is correct. |
| Sodium, ages 9–13 | 6 | **D3.** The calculator shows 2,200 mg in its UL column. **Resolved:** the NASEM CDRR table and the 2019 report's Table S-2 give a CDRR of 1,800 mg for ages 9–13 and list the sodium UL as ND. This is a **calculator error**; Prosper is correct. For ages 14 and over, the calculator's 2,300 mg equals the CDRR. |

What the calculator verified:

- the intake references (RDA/AI) for all 25 micronutrients, for both sexes and all six bands;
- the comparable ULs and the "ND" (not determinable) cases;
- AMDRs: protein 10–30% (ages 4–18) and 10–35% (adults); carbohydrate 45–65%; fat 25–35% (ages 4–18) and 20–35% (adults);
- the per-kg protein factors.

## UL applicability (NASEM UL table footnotes; the calculator footnotes agree)

| Nutrient | Footnote finding | Prosper |
|---|---|---|
| Vitamin A | The UL applies to preformed vitamin A only. | Not compared with food totals (which are RAE). Verified. |
| Vitamin E | The UL applies to any form of supplemental alpha-tocopherol. | Not compared. Verified. |
| Niacin | The UL applies to synthetic forms from supplements, fortified foods or both. | Not compared. Applicability verified; the female values are D2. |
| Folate | The UL applies to synthetic forms from supplements, fortified foods or both. | Not compared. Verified. |
| Magnesium | The UL covers pharmacological agents only and excludes food and water. | Not compared. Verified. |

## Discrepancies corrected in 1F.1

| # | Previous behaviour | Corrected behaviour | Evidence | User impact |
|---|---|---|---|---|
| C1 | Fluids added the `hydration.fluidMl` of every entry, including foods such as soup, and compared the total with the beverage AI. | Only drink entries count. | The calculator's total-water footnote states that total water includes water from food. A beverage-only comparison must therefore exclude food water. | Fluid totals may be lower and no longer mix food water into a beverage comparison. |
| C2 | The macro energy split was calculated from only the entries that had all three macronutrients, and shown even when other entries lacked them. | The split is shown only when **every** entry has protein, carbohydrate and fat; otherwise an explanation is shown. | Interpretation audit: an AMDR comparison needs complete macro data. | Fewer days show a split, but those that do are no longer misleading. |
| C3 | Protein with a weight used the actual weight without saying so. | The detail page states that actual weight is used (the same method as the USDA calculator), that the RDA assumes a healthy body weight, and that growth or a much higher or lower weight may need a different reference weight. Athlete mode still adds no multiplier. | Calculator protein footnote; the calculator multiplies by entered weight. | Clearer limits on how to read protein. |
| C4 | Carbohydrate RDA (130 g), fiber AI and beverage AI were shown. | Hidden until verified. **After the NASEM tables were inspected, carbohydrate and fiber were verified and shown again.** The beverage AI is still hidden; intake is still shown. | No inspected source gives these as tabulated values. The calculator shows carbohydrate only as an AMDR, fiber as 14 g/1,000 kcal of its energy estimate, and total water rather than beverages. | Fluids has no reference comparison until it is verified. |
| C5 | Sodium CDRR of 1,800 mg was shown for ages 9–13. | It was hidden while D3 was open. **It is shown again: verified against the NASEM CDRR table and the 2019 report's Table S-2.** | D3. | No net change. |
| C6 | "How to read" did not cover every misreading. | It now also says: recorded intake is not confirmed total consumption; being above an RDA doesn't mean too much; being under a UL doesn't guarantee safety; day-to-day ups and downs are not medical findings. The macro note now excludes alcohol. | Interpretation audit (1F.1 §6). | Wording only. |
| C7 | Registry and detail pages said values were "transcribed from the published tables". | That wording was withdrawn. Each source now shows its real verification status and date, and each reference shows its own verification status. | The primary tables were not accessible to the build at the time. | More honest provenance. |

No inspected source found any value in `dri.json` to be wrong, so no number changed. Both calculator discrepancies turned out to be calculator errors.

## Value counts

| | Audited | Verified | Pending |
|---|---|---|---|
| Intake cells (29 nutrients × 2 sexes × 6 bands) | 348 | 336 (NASEM tables; the 25 micronutrients also matched the calculator) | 12 (beverage fluids) |
| UL cells (17 nutrients × 2 sexes × 6 bands) | 204 | 204 | 0 |
| Sodium CDRR (6 bands) | 6 | 6 | 0 |
| AMDR (3 macronutrients × 2 life stages) | 6 | 6 | 0 |
| Protein g/kg factors (0.95 / 0.85 / 0.80) | 3 | 3 (calculator: g/kg × weight in every profile; the NASEM footnote confirms 0.8 g/kg for adults) | 0 |
| **Total** | **567** | **555** | **12** |

The earlier interim count (465) counted UL cells once per band rather than per sex.

**Units and chemical forms: verified.**

- 21 CFR 101.9(c)(8)(iv) sets these label units:
  - vitamin A in mcg RAE;
  - vitamin E in mg α-tocopherol;
  - vitamin D in mcg;
  - folate in mcg DFE, with folic acid declared separately in mcg (so Prosper never reads folic acid as folate);
  - niacin in mg NE (1 mg NE = 1 mg niacin);
  - copper and manganese in mg.
- The NASEM table footnotes give vitamin A as RAE, vitamin E as α-tocopherol and folate as DFE.
- FoodData Central:
  - vitamin A in µg RAE (1106);
  - folate in µg DFE (1190);
  - vitamin E in mg α-tocopherol (1109);
  - vitamin D in µg (1114);
  - vitamin K, phylloquinone (1185);
  - preformed niacin (1167);
  - pantothenic acid (1170);
  - biotin (1176);
  - manganese (1101).

## Personalised calculation audit

These cases were checked by tests: `references.test.ts` and `verification.test.ts`.

- **All six bands and every boundary age**, for both sexes (NASEM tables and the calculator). Age 18 gets 14–18 values and age 19 gets 19–30; adolescents never get adult values.
- **Missing age:** every reference is suppressed.
- **Unspecified sex:** a value is shown only where the female and male values are identical.
- **Ages under 9:** unsupported and suppressed.
- **Missing weight:** tabulated protein at the reference body weight. This is verified against the NASEM table, footnote b.
- **Entered weight:** g/kg × weight, which matches the calculator.
- **Height and activity:** never change a value.
- **Athlete mode:** adds no multiplier.
- **Pregnancy, lactation and medical conditions:** not supported. The detail page says the references do not apply.

## Interpretation audit

These rules are enforced in code and tests:

- Missing values are unknown, never zero.
- Unlogged days are excluded from averages.
- Totals are labelled as recorded intake ("≥" when incomplete) and are not presented as confirmed consumption.
- No wording implies deficiency below an RDA/AI, excess above an RDA, or safety below a UL.
- A day above a comparable UL is shown as "not a medical finding".
- AMDR comparison is suppressed when macro data is incomplete (C2).
- The beverage AI is never compared with total water (C1). The beverage AI is still pending and hidden.
- Completeness (coverage) is shown separately from the reference comparison.
- Open Food Facts values for vitamin A, folate and vitamin E may be in another form; they are excluded rather than converted.

## Remaining unverified references

- **Beverage AI (fluids):** pending and hidden. The summary tables give only total water (food plus beverages), which is verified, but Prosper logs beverages only and must not compare them with total water.
- **Individual NASEM reports and the other ODS fact sheets** were not inspected. Not material: the summary tables are NASEM's own consolidation of those reports.

## Unsupported populations

These are unsupported:

- ages under 9;
- pregnancy and lactation;
- medical conditions;
- vegetarian iron needs (×1.8);
- the vitamin C adjustment for smokers;
- athletes' sport-specific needs;
- anyone outside "healthy" population references.

## Professional review requirement

There are three separate layers, and they must not be confused:

1. **Source verification** is this document.
2. **Software testing** shows that the engine and the aggregation apply the dataset consistently. It is automated (`npm test`).
3. **Professional review** has **not happened**. Prosper must not be described as clinically validated, medically approved or professionally reviewed until a qualified professional, for example a registered dietitian, has reviewed it.

## Repeatable process for future reference changes

1. Change `dri.json`, bump its `version`, and record the source id in the registry.
2. Retrieve the value from the **primary** publication (NASEM table, with its number) and, if available, from the USDA calculator. Save the raw output as a fixture with its inputs, URL and retrieval date. Never write expected values from memory or from Prosper's output.
3. Update `verification.json` to the new version: give each changed value a status and evidence (publication, table or section, URL). Anything not compared with an inspected source is `pending`, and pending values are not shown.
4. Add the published cells, verbatim, to `nasem-fixtures.json` (or a new fixture file for a new source). Run `npm test`: the NASEM comparison, the calculator comparison and the manifest/version check must all pass, with any exception documented in this file.
5. Record each correction here (previous behaviour, corrected behaviour, evidence, impact), and update the source registry's verification fields.

## Blockers

1F.1 is **not yet complete** because one material reference is still unverified:

1. **Beverage AI.** Prosper's fluid reference is the beverage part of the total water AI, in the 2005 report *Dietary Reference Intakes for Water, Potassium, Sodium, Chloride, and Sulfate*. To verify it, the report's table or summary text that gives total beverages (including drinking water) by life stage is needed. The alternative is an owner decision to stop showing a fluid reference at all, which would leave fluids as recorded intake only, like energy. Until then fluids has no reference value, and the gate is satisfied for every reference that is shown.
