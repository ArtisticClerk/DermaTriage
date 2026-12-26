import type { ClashFinding, ClashSeverity, IngredientId } from "./types";

export const INGREDIENT_LABELS: Record<IngredientId, string> = {
  niacinamide: "Niacinamide",
  azelaic_acid: "Azelaic acid",
  salicylic_acid: "Salicylic acid (BHA)",
  retinoid: "Retinoid (retinol, retinal, adapalene)",
  vitamin_c: "Vitamin C (L-ascorbic acid)",
  aha: "AHA (glycolic, lactic, mandelic)",
  alpha_arbutin: "Alpha arbutin",
  benzoyl_peroxide: "Benzoyl peroxide",
  copper_peptides: "Copper peptides",
  physical_scrub: "Physical scrub or cleansing brush",
  hyaluronic_acid: "Hyaluronic acid",
  ceramides: "Ceramides",
  centella: "Centella asiatica",
};

interface ClashRule {
  pair: [IngredientId, IngredientId];
  severity: ClashSeverity;
  title: string;
  advice: string;
}

/**
 * Pairwise interaction table. "avoid" means do not layer in the same routine;
 * "caution" means workable with spacing; "fine" debunks a common worry.
 * Anything not listed is treated as having no known interaction.
 */
const RULES: ClashRule[] = [
  {
    pair: ["retinoid", "aha"],
    severity: "avoid",
    title: "Retinoid + AHA in the same routine",
    advice:
      "Both speed up cell turnover, so layering them is a common cause of stinging and peeling. Use them on different nights with a plain moisturiser night in between.",
  },
  {
    pair: ["retinoid", "salicylic_acid"],
    severity: "avoid",
    title: "Retinoid + salicylic acid in the same routine",
    advice:
      "Stacking a leave-on BHA with a retinoid raises the risk of irritation. Alternate nights, or keep the BHA to a rinse-off cleanser.",
  },
  {
    pair: ["retinoid", "benzoyl_peroxide"],
    severity: "avoid",
    title: "Retinoid + benzoyl peroxide layered together",
    advice:
      "Benzoyl peroxide can break down some retinoids and the pair is drying. Use benzoyl peroxide in the morning and the retinoid at night.",
  },
  {
    pair: ["retinoid", "vitamin_c"],
    severity: "caution",
    title: "Retinoid + vitamin C",
    advice:
      "Fine in the same day, less comfortable in the same routine. Vitamin C in the morning, retinoid at night.",
  },
  {
    pair: ["retinoid", "physical_scrub"],
    severity: "avoid",
    title: "Retinoid + physical scrub",
    advice:
      "Skin on a retinoid is easier to over-exfoliate. Drop the scrub while you are building retinoid tolerance.",
  },
  {
    pair: ["retinoid", "copper_peptides"],
    severity: "caution",
    title: "Retinoid + copper peptides",
    advice: "Use them in separate routines to keep both comfortable and effective.",
  },
  {
    pair: ["aha", "salicylic_acid"],
    severity: "avoid",
    title: "AHA + BHA on the same night",
    advice:
      "Two leave-on exfoliating acids together is the classic over-exfoliation mistake. Pick one per night, and no more than three exfoliant nights a week in total.",
  },
  {
    pair: ["aha", "vitamin_c"],
    severity: "caution",
    title: "AHA + vitamin C",
    advice:
      "Two low-pH products back to back can sting. Vitamin C in the morning, AHA at night.",
  },
  {
    pair: ["salicylic_acid", "vitamin_c"],
    severity: "caution",
    title: "Salicylic acid + vitamin C",
    advice: "Split them between morning and evening if you notice stinging.",
  },
  {
    pair: ["aha", "physical_scrub"],
    severity: "avoid",
    title: "AHA + physical scrub",
    advice: "Chemical and physical exfoliation together strips the skin barrier. Choose one.",
  },
  {
    pair: ["salicylic_acid", "physical_scrub"],
    severity: "avoid",
    title: "Salicylic acid + physical scrub",
    advice: "Chemical and physical exfoliation together strips the skin barrier. Choose one.",
  },
  {
    pair: ["aha", "benzoyl_peroxide"],
    severity: "caution",
    title: "AHA + benzoyl peroxide",
    advice: "A drying combination. Use on different days and moisturise well.",
  },
  {
    pair: ["salicylic_acid", "benzoyl_peroxide"],
    severity: "caution",
    title: "Salicylic acid + benzoyl peroxide",
    advice:
      "Often used together for blemishes, but drying. Keep one as a rinse-off and watch for tightness.",
  },
  {
    pair: ["benzoyl_peroxide", "vitamin_c"],
    severity: "avoid",
    title: "Benzoyl peroxide + vitamin C layered together",
    advice:
      "Benzoyl peroxide oxidises L-ascorbic acid, so the vitamin C stops doing its job. Use them at different times of day.",
  },
  {
    pair: ["azelaic_acid", "aha"],
    severity: "caution",
    title: "Azelaic acid + AHA",
    advice: "Tolerated by many, but space them out if your skin is reactive.",
  },
  {
    pair: ["azelaic_acid", "salicylic_acid"],
    severity: "caution",
    title: "Azelaic acid + salicylic acid",
    advice: "Tolerated by many, but space them out if your skin is reactive.",
  },
  {
    pair: ["azelaic_acid", "retinoid"],
    severity: "caution",
    title: "Azelaic acid + retinoid",
    advice:
      "A well-regarded pairing once skin is used to both. Start with azelaic acid in the morning and the retinoid at night.",
  },
  {
    pair: ["copper_peptides", "vitamin_c"],
    severity: "caution",
    title: "Copper peptides + vitamin C",
    advice: "Use in separate routines; they may reduce each other's effect when layered.",
  },
  {
    pair: ["copper_peptides", "aha"],
    severity: "caution",
    title: "Copper peptides + AHA",
    advice: "Low-pH acids can destabilise copper peptides. Use on different nights.",
  },
  {
    pair: ["copper_peptides", "salicylic_acid"],
    severity: "caution",
    title: "Copper peptides + salicylic acid",
    advice: "Low-pH acids can destabilise copper peptides. Use on different nights.",
  },
  {
    pair: ["niacinamide", "vitamin_c"],
    severity: "fine",
    title: "Niacinamide + vitamin C",
    advice:
      "The old advice to separate these comes from outdated lab conditions. Modern formulas layer without a problem.",
  },
  {
    pair: ["niacinamide", "retinoid"],
    severity: "fine",
    title: "Niacinamide + retinoid",
    advice: "A helpful pairing: niacinamide can make a retinoid easier to tolerate.",
  },
];

const key = (a: IngredientId, b: IngredientId) => [a, b].sort().join("|");
const TABLE = new Map(RULES.map((r) => [key(r.pair[0], r.pair[1]), r]));

const ORDER: Record<ClashSeverity, number> = { avoid: 0, caution: 1, fine: 2 };

/** Every known pairwise interaction among the given ingredients, worst first. */
export function checkClashes(ingredients: IngredientId[]): ClashFinding[] {
  const unique = [...new Set(ingredients)];
  const findings: ClashFinding[] = [];
  for (let i = 0; i < unique.length; i++) {
    for (let j = i + 1; j < unique.length; j++) {
      const rule = TABLE.get(key(unique[i], unique[j]));
      if (rule) {
        findings.push({
          a: rule.pair[0],
          b: rule.pair[1],
          severity: rule.severity,
          title: rule.title,
          advice: rule.advice,
        });
      }
    }
  }
  return findings.sort((x, y) => ORDER[x.severity] - ORDER[y.severity]);
}

/** Exfoliant load check: more than two exfoliating families is flagged on its own. */
export function exfoliantOverload(ingredients: IngredientId[]): boolean {
  const exfoliants: IngredientId[] = ["aha", "salicylic_acid", "retinoid", "physical_scrub", "benzoyl_peroxide"];
  return new Set(ingredients.filter((i) => exfoliants.includes(i))).size >= 3;
}
