import type { ReferenceKey } from './references'

/**
 * One- or two-sentence descriptions of what each nutrient does in the body,
 * summarised from the NIH Office of Dietary Supplements health professional
 * fact sheets and the National Academies DRI reports. Educational only: no
 * diagnosis, supplement dosing or treatment advice.
 */
export const NUTRIENT_ROLES: Record<ReferenceKey, string> = {
  energy: 'Energy from food fuels everything the body does, from growth and repair to training and thinking. Needs vary widely with age, body size, growth and activity.',
  protein: 'Protein supplies amino acids for building and repairing muscle, bone, skin, enzymes and hormones. Growing and training bodies use it continuously.',
  carbohydrate: "Carbohydrate is the body's main fuel for the brain and for higher-intensity activity, stored as glycogen in muscle and liver.",
  fat: 'Dietary fat provides energy, essential fatty acids and helps absorb vitamins A, D, E and K.',
  fiber: 'Fiber from plant foods supports digestion and regularity, and helps you feel full; diets higher in fiber are linked with lower heart disease risk.',
  sugars: 'Total sugars include those naturally present in fruit and milk as well as sugars added during processing or preparation.',
  addedSugars: 'Added sugars are sugars and syrups added to foods and drinks during processing or preparation; they provide energy without other nutrients.',
  saturatedFat: 'Saturated fat is found mostly in animal foods and tropical oils. It provides energy; the DRIs set no requirement for it.',
  transFat: 'Trans fat occurs naturally in small amounts in some animal foods and was formerly produced industrially; the body has no requirement for it.',
  cholesterol: 'The body makes all the cholesterol it needs; dietary cholesterol comes from animal foods.',
  sodium: 'Sodium helps regulate fluid balance, nerve signals and muscle contraction. It is also lost in sweat.',
  potassium: 'Potassium helps maintain fluid balance, nerve transmission and muscle contraction, including the heartbeat.',
  calcium: 'Calcium builds and maintains bones and teeth and is needed for muscle contraction and nerve signalling. Adolescence is the peak time for building bone.',
  iron: 'Iron is part of hemoglobin, which carries oxygen in the blood, and of myoglobin in muscle. Needs rise during growth and with menstrual losses.',
  magnesium: 'Magnesium takes part in hundreds of enzyme reactions, including energy production, muscle and nerve function and bone structure.',
  zinc: 'Zinc supports growth, immune function, wound healing and the sense of taste and smell.',
  phosphorus: 'Phosphorus works with calcium in bones and teeth and is part of the molecules cells use to store and use energy.',
  copper: 'Copper helps form red blood cells, connective tissue and supports iron metabolism and the immune system.',
  selenium: 'Selenium is part of enzymes that protect cells from oxidative damage and supports thyroid hormone metabolism.',
  iodine: 'Iodine is needed to make thyroid hormones, which regulate metabolism and are essential for growth and development.',
  manganese: 'Manganese is part of enzymes involved in metabolism, bone formation and antioxidant defence.',
  vitaminA: 'Vitamin A supports vision, immune function, growth and healthy skin. It comes preformed from animal foods and as carotenoids from colourful plants.',
  vitaminC: 'Vitamin C helps make collagen for skin, tendons and blood vessels, acts as an antioxidant and improves absorption of iron from plant foods.',
  vitaminD: 'Vitamin D helps the body absorb calcium and build bone, and supports muscle function. The skin also makes it in sunlight.',
  vitaminE: 'Vitamin E is an antioxidant that helps protect cell membranes from damage.',
  vitaminK: 'Vitamin K is needed for normal blood clotting and for proteins involved in bone.',
  thiamin: 'Thiamin (vitamin B1) helps turn carbohydrate into energy and supports nerve function.',
  riboflavin: 'Riboflavin (vitamin B2) helps release energy from food and supports cell growth.',
  niacin: 'Niacin (vitamin B3) is part of coenzymes used in energy metabolism throughout the body. The body also makes some from the amino acid tryptophan.',
  pantothenicAcid: 'Pantothenic acid (vitamin B5) is part of coenzyme A, used to make and break down fats, carbohydrates and proteins.',
  vitaminB6: 'Vitamin B6 is involved in protein metabolism, red blood cell formation and brain chemistry.',
  biotin: 'Biotin (vitamin B7) helps enzymes break down fats, carbohydrates and proteins.',
  folate: 'Folate (vitamin B9) is needed to make DNA and new cells, including red blood cells; it matters especially during growth.',
  vitaminB12: 'Vitamin B12 is needed for red blood cell formation, nerve function and DNA. It is found naturally only in animal foods and in fortified foods.',
  choline: 'Choline is used to build cell membranes and the neurotransmitter acetylcholine, and helps transport fat from the liver.',
  fluids: 'Water carries nutrients, regulates body temperature through sweat and keeps joints and tissues working. Needs rise with heat and exercise.',
}
