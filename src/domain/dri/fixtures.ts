/**
 * 1F.1 note: these 1F fixtures were written from the same knowledge as the
 * dataset, so they only check transcription consistency. Independent expected
 * values are in `calculator-fixtures.json` (USDA DRI Calculator output),
 * tested in `verification.test.ts`.
 *
 * Expected-value fixtures for the reference engine, transcribed by hand,
 * profile by profile, from the published DRI summary tables (National
 * Academies; NIH ODS fact-sheet tables). They are written independently of
 * `dri.json` (which is organised by nutrient) and are NOT generated from it
 * or from the engine. See docs/NUTRITION_SCIENCE.md for how they were
 * produced and what still needs checking against the USDA DRI calculator.
 *
 * Units: Prosper catalogue units (copper in mg = published µg / 1000;
 * fluids = beverage AI in mL = published L × 1000).
 */
type Row = Record<string, number>

const F_9_13: Row = { protein: 34, carbohydrate: 130, fiber: 26, fluids: 1600, vitaminA: 600, vitaminC: 45, vitaminD: 15, vitaminE: 11, vitaminK: 60, thiamin: 0.9, riboflavin: 0.9, niacin: 12, pantothenicAcid: 4, vitaminB6: 1.0, biotin: 20, folate: 300, vitaminB12: 1.8, choline: 375, calcium: 1300, iron: 8, magnesium: 240, phosphorus: 1250, zinc: 8, selenium: 40, copper: 0.7, manganese: 1.6, iodine: 120, potassium: 2300, sodium: 1200 }
const M_9_13: Row = { ...F_9_13, fiber: 31, fluids: 1800, manganese: 1.9, potassium: 2500 }
const F_14_18: Row = { protein: 46, carbohydrate: 130, fiber: 26, fluids: 1800, vitaminA: 700, vitaminC: 65, vitaminD: 15, vitaminE: 15, vitaminK: 75, thiamin: 1.0, riboflavin: 1.0, niacin: 14, pantothenicAcid: 5, vitaminB6: 1.2, biotin: 25, folate: 400, vitaminB12: 2.4, choline: 400, calcium: 1300, iron: 15, magnesium: 360, phosphorus: 1250, zinc: 9, selenium: 55, copper: 0.89, manganese: 1.6, iodine: 150, potassium: 2300, sodium: 1500 }
const M_14_18: Row = { protein: 52, carbohydrate: 130, fiber: 38, fluids: 2600, vitaminA: 900, vitaminC: 75, vitaminD: 15, vitaminE: 15, vitaminK: 75, thiamin: 1.2, riboflavin: 1.3, niacin: 16, pantothenicAcid: 5, vitaminB6: 1.3, biotin: 25, folate: 400, vitaminB12: 2.4, choline: 550, calcium: 1300, iron: 11, magnesium: 410, phosphorus: 1250, zinc: 11, selenium: 55, copper: 0.89, manganese: 2.2, iodine: 150, potassium: 3000, sodium: 1500 }
const F_19_30: Row = { protein: 46, carbohydrate: 130, fiber: 25, fluids: 2200, vitaminA: 700, vitaminC: 75, vitaminD: 15, vitaminE: 15, vitaminK: 90, thiamin: 1.1, riboflavin: 1.1, niacin: 14, pantothenicAcid: 5, vitaminB6: 1.3, biotin: 30, folate: 400, vitaminB12: 2.4, choline: 425, calcium: 1000, iron: 18, magnesium: 310, phosphorus: 700, zinc: 8, selenium: 55, copper: 0.9, manganese: 1.8, iodine: 150, potassium: 2600, sodium: 1500 }
const M_19_30: Row = { protein: 56, carbohydrate: 130, fiber: 38, fluids: 3000, vitaminA: 900, vitaminC: 90, vitaminD: 15, vitaminE: 15, vitaminK: 120, thiamin: 1.2, riboflavin: 1.3, niacin: 16, pantothenicAcid: 5, vitaminB6: 1.3, biotin: 30, folate: 400, vitaminB12: 2.4, choline: 550, calcium: 1000, iron: 8, magnesium: 400, phosphorus: 700, zinc: 11, selenium: 55, copper: 0.9, manganese: 2.3, iodine: 150, potassium: 3400, sodium: 1500 }
const F_31_50: Row = { ...F_19_30, magnesium: 320 }
const M_31_50: Row = { ...M_19_30, magnesium: 420 }
const F_51_70: Row = { ...F_31_50, fiber: 21, vitaminB6: 1.5, calcium: 1200, iron: 8 }
const M_51_70: Row = { ...M_31_50, fiber: 30, vitaminB6: 1.7 }
const F_71: Row = { ...F_51_70, vitaminD: 20 }
const M_71: Row = { ...M_51_70, vitaminD: 20, calcium: 1200 }

/** Representative ages for each band and sex (adolescent and adult females and males, older adults). */
export const INTAKE_FIXTURES: { age: number; sex: 'female' | 'male'; expected: Row }[] = [
  { age: 11, sex: 'female', expected: F_9_13 },
  { age: 11, sex: 'male', expected: M_9_13 },
  { age: 16, sex: 'female', expected: F_14_18 },
  { age: 16, sex: 'male', expected: M_14_18 },
  { age: 25, sex: 'female', expected: F_19_30 },
  { age: 25, sex: 'male', expected: M_19_30 },
  { age: 40, sex: 'female', expected: F_31_50 },
  { age: 40, sex: 'male', expected: M_31_50 },
  { age: 60, sex: 'female', expected: F_51_70 },
  { age: 60, sex: 'male', expected: M_51_70 },
  { age: 80, sex: 'female', expected: F_71 },
  { age: 80, sex: 'male', expected: M_71 },
]

/** Boundary ages: [age, band rows for female and male]. */
export const BOUNDARIES: [number, Row, Row][] = [
  [9, F_9_13, M_9_13],
  [13, F_9_13, M_9_13],
  [14, F_14_18, M_14_18],
  [18, F_14_18, M_14_18],
  [19, F_19_30, M_19_30],
  [30, F_19_30, M_19_30],
  [31, F_31_50, M_31_50],
  [50, F_31_50, M_31_50],
  [51, F_51_70, M_51_70],
  [70, F_51_70, M_51_70],
  [71, F_71, M_71],
]

/** ULs that apply to total intake (food included), by representative age; same for both sexes. */
export const UL_TOTAL: { age: number; expected: Row }[] = [
  { age: 11, expected: { vitaminC: 1200, vitaminD: 100, vitaminB6: 60, choline: 2000, calcium: 3000, iron: 40, phosphorus: 4000, zinc: 23, selenium: 280, copper: 5, manganese: 6, iodine: 600 } },
  { age: 16, expected: { vitaminC: 1800, vitaminD: 100, vitaminB6: 80, choline: 3000, calcium: 3000, iron: 45, phosphorus: 4000, zinc: 34, selenium: 400, copper: 8, manganese: 9, iodine: 900 } },
  { age: 40, expected: { vitaminC: 2000, vitaminD: 100, vitaminB6: 100, choline: 3500, calcium: 2500, iron: 45, phosphorus: 4000, zinc: 40, selenium: 400, copper: 10, manganese: 11, iodine: 1100 } },
  { age: 60, expected: { calcium: 2000, phosphorus: 4000 } },
  { age: 80, expected: { calcium: 2000, phosphorus: 3000 } },
]

/** ULs that must NOT be compared with food totals (supplemental, synthetic or preformed forms only). */
export const UL_NOT_COMPARABLE: { key: string; adult: number; appliesTo: string }[] = [
  { key: 'vitaminA', adult: 3000, appliesTo: 'preformed' },
  { key: 'vitaminE', adult: 1000, appliesTo: 'supplemental' },
  { key: 'niacin', adult: 35, appliesTo: 'supplemental' },
  { key: 'folate', adult: 1000, appliesTo: 'synthetic' },
  { key: 'magnesium', adult: 350, appliesTo: 'supplemental' },
]

/** RDA vs AI classification from the published tables. */
export const AI_KEYS = ['fiber', 'fluids', 'vitaminK', 'pantothenicAcid', 'biotin', 'choline', 'manganese', 'potassium', 'sodium']
export const RDA_KEYS = ['protein', 'carbohydrate', 'vitaminA', 'vitaminC', 'vitaminD', 'vitaminE', 'thiamin', 'riboflavin', 'niacin', 'vitaminB6', 'folate', 'vitaminB12', 'calcium', 'iron', 'magnesium', 'phosphorus', 'zinc', 'selenium', 'copper', 'iodine']

/** Sodium CDRR (mg/day). */
export const SODIUM_CDRR: [number, number][] = [[11, 1800], [16, 2300], [40, 2300]]
