# Vision

## Purpose

Prosper is a camera-first personal wellness application that makes food journaling nearly effortless. Point the camera at a meal, a barcode or a label, confirm, done.

**Tagline:** Nourish your potential.

## Who it is for

The first user is a **busy teenage competitive athlete**: training most days, eating on the move, with little patience for data entry. Prosper must also work for people of other ages, lifestyles and nutritional needs, so nothing in the product assumes a sport, a body goal or an adult reference diet.

## The experience, in order of priority

1. **Food journaling** (now). Fast, forgiving capture of what was eaten and drunk, when, and roughly how much.
2. **Nutritional awareness** (next). Clear, descriptive views of energy, protein, carbohydrate, fluids and key micronutrients, with honest uncertainty.
3. **Passive coaching** (later). Gentle, evidence-based observations about fuelling and recovery around training — never prescriptions or scores.

## Product guardrails

These are non-negotiable and apply to every assignment:

- No chatbot.
- No weight-loss or weight-cutting functionality.
- No calorie restriction targets, "remaining" budgets or deficits.
- No food guilt, punitive scoring, red/green "good/bad" food labels or shaming streaks.
- Prioritise nourishment, growth, strength, performance and recovery.
- Missing nutritional information is **never** represented as zero. Values are verified, estimated or unknown, and totals that include unknowns are shown as lower bounds.
- Private by default: data stays on the device unless the user exports it.
- No paid AI or mandatory subscriptions. No API credentials in the repository.
- **Scientific accuracy (from 1F, permanent):** reference values only from published authoritative sources (NASEM DRIs first; USDA DRI calculator and NIH ODS as checks; FoodData Central and FDA label rules for composition), stored with full provenance and tested against independent fixtures. Deterministic calculations; no AI-generated requirements or multipliers. Recorded intake, estimates, unknowns, population references and individual clinical needs are always distinguished. No diagnosis of deficiency, dehydration, toxicity, disease, impaired recovery or low energy availability from logs. Prosper is not described as clinically validated unless a qualified professional has reviewed it. See [NUTRITION_SCIENCE.md](NUTRITION_SCIENCE.md).
- **Scientific acceptance gate (from 1F.1, permanent):** nothing nutritional ships until it meets every gate condition: authoritative published evidence, traceable provenance, a deterministic calculation, independently verified expected values, stated population applicability, explicit uncertainty (unverified values are not shown), attribution users can see, and no unsupported medical claims. See [SCIENTIFIC_VALIDATION.md](SCIENTIFIC_VALIDATION.md).
- **Source transparency (permanent):** every source Prosper uses is listed once in a central, version-controlled registry and shown in Settings → Science & Data Sources, with its role, version, verification status and limitations; any insight lets the user see where its reference came from and how certain the food data is.

## Tone and look

Confident, contemporary, uplifting and gender-neutral. Visual direction: a fresh summer day in golden-hour sunlight — botanical greens, warm gold, soft ivory and subtle natural accents.

## Success looks like

- Logging a typical meal takes under 10 seconds.
- The athlete keeps using it through a season without feeling judged.
- A parent, coach or dietitian could trust where every number came from.
