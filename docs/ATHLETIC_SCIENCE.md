# Athletic science (1G): sources, rules and verification

This document records the evidence for every athletic fueling rule in Prosper. It follows the permanent standards in [NUTRITION_SCIENCE.md](NUTRITION_SCIENCE.md) and the acceptance gate in [SCIENTIFIC_VALIDATION.md](SCIENTIFIC_VALIDATION.md).

- Dataset: `src/domain/athletic/guidance.json` (version `athletic-2026-12-17`).
- Verbatim excerpts: `src/domain/athletic/source-fixtures.json`.
- Engine: `src/domain/athletic/guidance.ts`.
- Tests: `src/domain/athletic/athletic.test.ts`.

## Publications inspected

All were inspected on 2026-12-17. Citation metadata (journal, date, volume, pages, DOI) was taken from the PubMed records (NCBI E-utilities), not from memory.

| Id | Publication | Organization | Published | Population | What was inspected | Status | URL |
|---|---|---|---|---|---|---|---|
| `acsm-and-dc-2016` | Nutrition and Athletic Performance (joint position paper). Also in Med Sci Sports Exerc 48(3):543–568 and J Acad Nutr Diet 116(3):501–528 | Academy of Nutrition and Dietetics, Dietitians of Canada, American College of Sports Medicine | Feb 2016; DC edition revised Dec 2016 | "Active adults and competitive athletes" (abstract) | Full text: the official Dietitians of Canada PDF, 48 pp., SHA-256 `fa0dae8a1ad8ca3b302ba895ccb0ed90cdf365d1e2dfe2245a34a7f5a83caae9` | Verified | https://www.dietitians.ca/DietitiansOfCanada/media/Documents/Resources/noap-position-paper.pdf |
| `nata-2017-fluid` | Position Statement: Fluid Replacement for the Physically Active. McDermott BP et al., J Athl Train 52(9):877–895 | National Athletic Trainers' Association | Sep 2017 | Physically active people, including children and adolescents (rec. 30) | Full text on PubMed Central (PMC5634236) | Verified | https://pmc.ncbi.nlm.nih.gov/articles/PMC5634236/ |
| `desbrow-2021` | Youth Athlete Development and Nutrition. Desbrow B, Sports Med 51(Suppl 1):3–12 | Peer-reviewed narrative review | Sep 2021 | Adolescents, ages 13–18 | Full text, open access (PMC8566439), through the NCBI BioC service | Verified | https://pmc.ncbi.nlm.nih.gov/articles/PMC8566439/ |
| `sda-2014-adolescent` | Position statement: sports nutrition for the adolescent athlete. Desbrow B et al., Int J Sport Nutr Exerc Metab 24(5):570–584 | Sports Dietitians Australia | Oct 2014 | Adolescent athletes | Abstract only (the position summary); full text is paywalled | Partial | https://pubmed.ncbi.nlm.nih.gov/24668620/ |
| `ioc-reds-2023` | 2023 IOC consensus statement on REDs. Mountjoy M et al., Br J Sports Med 57(17):1073–1097 | International Olympic Committee | Sep 2023 | Female and male athletes | Abstract only | Partial | https://pubmed.ncbi.nlm.nih.gov/37752011/ |
| `aap-2011-sports-drinks` | Sports Drinks and Energy Drinks for Children and Adolescents: Are They Appropriate? Pediatrics 127(6):1182–1189 | American Academy of Pediatrics | Jun 2011 | Children and adolescents | Abstract only | Partial | https://pubmed.ncbi.nlm.nih.gov/21624882/ |

**Retrieval route.**

- The Dietitians of Canada PDF is the co-publisher's official edition.
- The NATA and Desbrow 2021 full texts came from PubMed Central, and Desbrow 2021 also through the official NCBI BioC API.
- The project owner approved access to `pmc.ncbi.nlm.nih.gov`, `pubmed.ncbi.nlm.nih.gov`, `eutils.ncbi.nlm.nih.gov` and `www.dietitians.ca` for this session.
- No bot protection was bypassed.

**Considered but not used.** The ISSN 2017 nutrient-timing position stand (PMC5596471) was read. It is not used, because it centres on supplements and the ACSM/AND/DC paper covers the same ground with higher authority.

## Populations

`athleticPopulation(profile)` assigns one of four groups:

| Group | Ages | Basis | What is shown |
|---|---|---|---|
| Adult | 19 and older | ACSM/AND/DC scope ("active adults"). Age 19 is the first adult DRI band, so 18-year-olds stay adolescent | Quantitative ranges plus education |
| Adolescent | 13–18 | Desbrow 2021 ("ages 13–18"); SDA 2014 | Food-based education only |
| Child | Under 13 | No sport-fueling amounts in any inspected source | Only rules written for all ages, or for children and adolescents |
| Unknown | No age given | Never assumed to be adult | Only rules written for all physically active people, plus a prompt to add an age |

Weight is used only for adults, and only to multiply a published per-kg range. An adult without a weight sees the per-kg wording instead, such as "1–4 g per kg".

## Implemented rules

For each rule below:

- the verbatim supporting text is in `source-fixtures.json`, under the fixture id shown;
- the limitations shown to users are in `guidance.json`;
- the verification date is 2026-12-17.

### Adults: quantitative ranges

| Rule | Phase | Applies when | Published value | Source and fixture |
|---|---|---|---|---|
| `adult-pre-carbohydrate` | Before | Duration over 60 min | 1–4 g/kg, 1–4 h before | ACSM/AND/DC Table 1, Pre-event fuelling (p. 15). Fixture `pre-cho` |
| `adult-pre-fluid` | Before | Any training session | 5–10 mL/kg in the 2–4 h before | Fluid, Before Exercise (p. 23). Fixture `fluid-pre` |
| `adult-during-endurance` | During | 60–150 min, not Light | 30–60 g/h | Table 1, endurance including stop-and-start sports (p. 15). Fixture `during-endurance` |
| `adult-during-ultra` | During | Over 150 min, not Light | Up to 90 g/h | Table 1, ultra-endurance, ">2.5–3 h" (p. 15). Fixture `during-ultra` |
| `adult-during-fluid` | During | Any training session | Typically 0.4–0.8 L/h, customised | Fluid, During Exercise (p. 23); NATA rec. 1. Fixtures `fluid-during`, `nata-individual` |
| `adult-after-protein` | After | Not Light | 0.25–0.3 g/kg (15–25 g) in the first 0–2 h; 0.3 g/kg every 3–5 h | Protein Timing (p. 16). Fixtures `protein-post`, `protein-spread` |
| `adult-after-speedy-refuel` | After | Next session (not Light, rest or recovery) starts less than 8 h after this one ends | 1–1.2 g/kg/h for the first 4 h | Table 1, Speedy refuelling (p. 14). Fixture `speedy-refuel` |
| `adult-day-protein` | Daily | Always | 1.2–2.0 g/kg/d | Protein Needs (p. 16). Fixture `protein-daily` |

### Adults: education without amounts

| Rule | Phase | Applies when | Guidance | Source and fixture |
|---|---|---|---|---|
| `adult-pre-comfort` | Before | Duration over 60 min | Foods high in fat, protein or fibre may need avoiding | Table 1 comments (p. 15). Fixture `pre-gi` |
| `adult-during-brief` | During | Under 45 min | Carbohydrate not needed | Table 1 (p. 15). Fixture `during-brief` |
| `adult-during-sustained` | During | 45–75 min at Hard intensity | Small amounts, including a mouth rinse | Table 1 (p. 15). Fixture `during-sustained` |
| `adult-during-sodium` | During | Over 120 min | Sodium appropriate in long sessions and for high or salty sweat losses; no amount given | Fluid (p. 24); NATA rec. 18. Fixtures `sodium-during`, `nata-sodium` |
| `adult-after-sodium` | After | Any training session | Don't restrict sodium after exercise | Fluid, After Exercise (p. 24). Fixture `sodium-after` |

### Adolescents (13–18): food-based education only

| Rule | Phase | Applies when | Guidance | Source and fixture |
|---|---|---|---|---|
| `teen-spread` | After | Any training session | A regular spread of carbohydrate and protein, especially after training | SDA abstract; Desbrow conclusion |
| `teen-day-spread` | Daily | Always | The same spread, with long-term health first | SDA abstract; Desbrow Key Points |
| `teen-during-short` | During | Under 60 min | A small amount of carbohydrate may help if not eaten beforehand | Desbrow, Carbohydrate. Fixture `desbrow-short` |
| `teen-during-long` | During | Over 90 min | Adult endurance strategies only where truly relevant | Desbrow, Carbohydrate. Fixture `desbrow-long` |
| `teen-fluid-access` | Before | Any training session | Clean, cool fluids before, during and after; guidance similar to adults' | SDA abstract; Desbrow, Fluid |
| `teen-heat` | During | Heat marked | Young athletes may miss heat stress and forget to drink | Desbrow, Fluid. Fixture `desbrow-heat` |
| `teen-day-nutrients` | Daily | Always | Calcium, vitamin D and iron, with no inference from the journal | SDA abstract. Fixture `sda-nutrients` |

### Under 18 (adolescents and children)

| Rule | Phase | Guidance | Source and fixture |
|---|---|---|---|
| `young-supplements` | Daily | Food first; supplements are not needed | SDA abstract; ACSM/AND/DC p. 28. Fixtures `sda-core-foods`, `supplements-young` |
| `young-energy-drinks` | Daily | Stimulant energy drinks have no place for children and adolescents | AAP abstract. Fixture `aap-energy-drinks` |
| `young-hydration-plans` | Daily | Children need different rehydration plans | NATA rec. 30. Fixture `nata-children` |

### All ages, including unknown age

| Rule | Phase | Applies when | Guidance | Source and fixture |
|---|---|---|---|---|
| `all-fluid-access` | Before | Any training session | Drinks easy to reach | NATA rec. 14 |
| `all-no-overdrinking` | During | Any training session | More isn't better | NATA recs. 5 and 6 |
| `all-heat` | During | Heat marked | Heat changes fluid and electrolyte needs | NATA recs. 13 and 1 |
| `all-refuel` | After | Any training session | Eat and drink within about 2 hours; an ordinary meal counts | NATA rec. 15 |
| `all-energy-availability` | Daily | Always | Neutral explanation of low energy availability; never inferred from a journal | IOC 2023 abstract. Fixture `ioc-lea` |

**Conditions that come from Prosper, not from a source.**

- The "not Light" exclusions use the user's own intensity rating.
- The rule for adolescent long events applies the source's 90-minute threshold to session length.
- Rest days and recovery sessions get no session guidance.

Each of these narrows when guidance is shown; none adds a value.

**Timeline windows.**

- 4 hours before a session: the longest pre-exercise timing in ACSM/AND/DC.
- 2 hours after a session: NATA rec. 15 and the 0–2 h early-recovery phase in ACSM/AND/DC.

These windows only organise the timeline. They are not deadlines.

## Independent validation

`athletic.test.ts` checks the dataset against the publications in six ways:

1. **Published ranges.** For every quantitative rule, the test parses the numbers out of the verbatim excerpt with a regular expression and checks that `guidance.json` holds the same range. The expected values are never typed in by hand.
2. **Duration thresholds.** The test checks them against the excerpts (> 60, < 45, 45–75, 1–2.5 h, > 2.5 h, > 2 h, < 8 h).
3. **Windows and populations.** The test checks them against the excerpts: "within 2 hours", "1-4 h before", "active adults and competitive athletes" and "ages 13–18".
4. **Source records.** Every rule cites a registered guidance source with an inspection date and an existing fixture from that same source.
5. **Verified sources for numbers.** Every quantitative rule relies only on full-text sources with status `verified`. The three abstract-only sources are `partial` and support education only.
6. **Adults only.** No quantitative rule applies to adolescents, children or people of unknown age.

**Worked examples, adult, 70 kg:**

| Guidance | Calculation | Result |
|---|---|---|
| Carbohydrate before | 1–4 g/kg × 70 kg | 70–280 g |
| Fluid before | 5–10 mL/kg × 70 kg | 350–700 mL |
| Protein after | 0.25–0.3 g/kg × 70 kg | 17.5–21 g, rounded to 18–21 g |
| Speedy refuelling | 1–1.2 g/kg/h × 70 kg | 70–84 g/h |

## Not implemented, and why

These are also shown in the app under Fueling, "Not included, and why".

- **Daily carbohydrate by training load** (3–5, 5–7, 6–10 or 8–12 g/kg/d). The load categories can't be matched to a schedule without professional judgement.
- **Carbohydrate loading.** This is event-specific.
- **Rehydrating 125–150 % of a fluid deficit.** It needs a weighed body-mass change, and Prosper does not encourage weighing.
- **Desbrow's adolescent per-kg suggestions** (about 0.3 g/kg protein per meal and about 13 mL/kg per hour of fluid). They come from a narrative review, so they are kept out pending professional review.
- **Caffeine.**

## Remaining scientific blockers

- **SDA 2014, IOC 2023 and AAP 2011: abstracts only.** Their full texts are paywalled, so only abstract statements are used. If the owner supplies copies, the statuses can move to verified.
- **AAP heat-illness guidance for children (Pediatrics 2011).** It was not retrieved. Heat education relies on NATA and Desbrow.
- **Journal page numbers for ACSM/AND/DC.** Page numbers refer to the Dietitians of Canada edition.
- **Professional clinical review.** None has taken place. Prosper is not clinically validated.
