# Scientific validation (Assignment 1F.1)

Status: **open, not complete.** Most reference values are now independently verified, but some material references are still unverified, and the primary National Academies publications could not be inspected. See [Blockers](#blockers).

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
| USDA NAL, *DRI Calculator for Healthcare Professionals*, nal.usda.gov/human-nutrition-and-food-safety/dri-calculator | **Inspected.** Calculator output was retrieved for 36 profiles. The per-nutrient footnotes were also retrieved (`/dri-calculator/modal-nutrient/<name>`). The calculator cites IOM 2006 (doi 10.17226/11537), IOM 2011 (10.17226/13050), NASEM 2019 (10.17226/25353) and NASEM 2023 (10.17226/26818). |
| USDA ARS, FoodData Central downloads (SR Legacy 2018-04, FNDDS 2024-10-31) | **Inspected.** SHA-256 matched the pinned checksums. Nutrient ids and units were read from `nutrient.csv`. |
| FDA, "Changes to the Nutrition Facts Label" (fda.gov) | **Inspected.** It confirms the 2016 rule and lists the mandatory amounts: vitamin D, calcium, iron and potassium. It does not give units. |
| National Academies Press report pages (nap/www.nationalacademies.org) | **Not inspected.** The site returned "Access Denied" to automated requests. |
| NASEM DRI summary tables (NCBI Bookshelf NBK545442) | **Not inspected.** The site returned a reCAPTCHA challenge. |
| NIH ODS nutrient recommendations and fact sheets | **Not inspected.** The site returned HTTP 403. |
| 21 CFR 101.9 (eCFR) | **Not inspected.** The host was not reachable. |

Network access to these hosts was requested and granted for the build environment. Bot protection was not circumvented. Each source's status is in the source registry, which is shown in Settings → Science & Data Sources.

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
5. **Fixture independence.** The 1F hand fixtures (`fixtures.ts`) were written from the same knowledge as the dataset. They check transcription consistency only and do not count as independent verification. The calculator fixtures are the independent evidence.

## Calculator comparison results

There were 1,872 value comparisons across 36 profiles, and **1,842 agreed**. The 30 differences:

| Difference | Count | Resolution |
|---|---|---|
| Protein with no weight in the profile: the calculator always uses the entered weight | 14 | Expected. With the profile's weight, protein matched in **every** profile; for example, female 13 y at 45 kg gives 43 g, male 9 y at 30 kg gives 29 g, male 40 y at 120 kg gives 96 g, and female 16 y at 80 kg gives 68 g. This confirms 0.95 / 0.85 / 0.80 g/kg. |
| Niacin UL, females 9–50 | 10 | **D2.** The calculator shows 35 mg for ages 9–18, 20 mg for 19–30 and 30 mg for 31–50. The same calculator gives males 20 mg (9–13), 30 mg (14–18) and 35 mg (19+), and females 51+ get 35 mg. The female values are not internally consistent. Prosper keeps the male-consistent values, and the niacin UL is **partially verified**. Resolving this needs the NASEM table. |
| Sodium, ages 9–13 | 6 | **D3.** The calculator shows 2,200 mg in its UL column. That appears to be the superseded 2005 UL, but this could not be confirmed. Prosper's 1,800 mg CDRR could not be verified either, so the **9–13 CDRR is now hidden** (pending). For ages 14 and over, the calculator's 2,300 mg equals Prosper's CDRR (partially verified, because the calculator labels it a UL). |

What the calculator verified:

- the intake references (RDA/AI) for all 25 micronutrients, for both sexes and all six bands;
- the comparable ULs and the "ND" (not determinable) cases;
- AMDRs: protein 10–30% (ages 4–18) and 10–35% (adults); carbohydrate 45–65%; fat 25–35% (ages 4–18) and 20–35% (adults);
- the per-kg protein factors.

## UL applicability (from the calculator footnotes)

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
| C4 | Carbohydrate RDA (130 g), fiber AI and beverage AI were shown. | **Hidden (verification pending)**; intake is still shown. | No inspected source gives these as tabulated values. The calculator shows carbohydrate only as an AMDR, fiber as 14 g/1,000 kcal of its energy estimate, and total water rather than beverages. | Three nutrients lose their reference comparison until they are verified. |
| C5 | Sodium CDRR of 1,800 mg was shown for ages 9–13. | Hidden (pending). The AI is still shown. | D3. | Adolescents aged 9–13 see no CDRR line. |
| C6 | "How to read" did not cover every misreading. | It now also says: recorded intake is not confirmed total consumption; being above an RDA doesn't mean too much; being under a UL doesn't guarantee safety; day-to-day ups and downs are not medical findings. The macro note now excludes alcohol. | Interpretation audit (1F.1 §6). | Wording only. |
| C7 | Registry and detail pages said values were "transcribed from the published tables". | That wording was withdrawn. Each source now shows its real verification status and date, and each reference shows its own verification status. | The primary tables were never accessible to the build. | More honest provenance. |

No value in `dri.json` was found to be wrong by an inspected source, so no number was changed.

## Value counts

| | Audited | Verified | Partial | Pending |
|---|---|---|---|---|
| Intake cells (29 nutrients × 2 sexes × 6 bands) | 348 | 300 (25 micronutrients) | 12 (protein tabulated g/day, consistent at the calculator's per-kg method but the table itself was not inspected) | 36 (carbohydrate, fiber, fluids) |
| UL cells (17 nutrients × 6 bands) | 102 | 96 | 6 (niacin) | 0 |
| Sodium CDRR (6 bands) | 6 | 0 | 5 (14+) | 1 (9–13) |
| AMDR (3 macronutrients × 2 life stages) | 6 | 6 | 0 | 0 |
| Protein g/kg factors | 3 | 3 | 0 | 0 |
| **Total** | **465** | **405** | **23** | **37** |

Units and chemical forms are **partially verified**. The FoodData Central units are verified:

- vitamin A in µg RAE (1106);
- folate in µg DFE (1190);
- vitamin E in mg alpha-tocopherol (1109);
- vitamin D in µg (1114);
- vitamin K, phylloquinone (1185);
- preformed niacin (1167);
- pantothenic acid (1170);
- biotin (1176);
- manganese (1101).

The FDA label units in 21 CFR 101.9 were not inspected.

## Personalised calculation audit

These cases were checked by tests: `references.test.ts` and `verification.test.ts`.

- **All six bands and every boundary age**, for both sexes (calculator). Age 18 gets 14–18 values and age 19 gets 19–30; adolescents never get adult values.
- **Missing age:** every reference is suppressed.
- **Unspecified sex:** a value is shown only where the female and male values are identical.
- **Ages under 9:** unsupported and suppressed.
- **Missing weight:** tabulated protein. This is partially verified and disclosed.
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
- The beverage AI is never compared with total water (C1). The beverage AI is itself now pending (C4).
- Completeness (coverage) is shown separately from the reference comparison.
- Open Food Facts values for vitamin A, folate and vitamin E may be in another form; they are excluded rather than converted.

## Remaining unverified references

- **Carbohydrate RDA, fiber AI and beverage AI:** pending and hidden.
- **Sodium CDRR for ages 9–13:** pending and hidden.
- **Niacin UL for females:** partial (D2).
- **Sodium CDRR for ages 14+:** partial. The calculator calls it a UL.
- **Protein tabulated g/day:** partial.
- **FDA label units:** not inspected.
- **Primary NASEM publications and ODS fact sheets:** none inspected. The 405 verified values rest on the USDA calculator, a government implementation of those reports, not on the reports themselves.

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
4. Run `npm test`. The calculator comparison and the manifest/version check must pass, with any exception documented in this file.
5. Record each correction here (previous behaviour, corrected behaviour, evidence, impact), and update the source registry's verification fields.

## Blockers

1F.1 is **not complete**. The acceptance gate (VISION, ARCHITECTURE, ROADMAP) is not satisfied because:

1. **The primary NASEM publications and summary tables could not be inspected.** NAP returned "Access Denied" and NCBI returned a reCAPTCHA. Someone needs to inspect them, or provide copies of them, for example NASEM DRI summary tables (NBK545442) Tables 1–5 and the macronutrient tables, so the 405 calculator-verified values can be confirmed against the primary source.
2. **ODS fact sheets** could not be inspected (HTTP 403).
3. **Material references are still pending:** the carbohydrate RDA, fiber AI and beverage AI (all from IOM 2005, Macronutrients and Water), and the sodium CDRR for ages 9–13 (NASEM 2019). These are hidden in the app until they are verified.
4. **Niacin UL for females (D2)** needs the NASEM table to resolve.
5. **21 CFR 101.9** label units were not reachable.
