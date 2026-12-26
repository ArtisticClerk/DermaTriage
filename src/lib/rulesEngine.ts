/**
 * Deterministic rules engine.
 *
 * Input:  the 5-question intake, optional visible traits from the vision step,
 *         and a region.
 * Output: triage decision, focus areas, active ingredients, an AM/PM routine,
 *         a weekly night plan, clash notes and brand-neutral product cards.
 *
 * No model call happens here. The same input always gives the same plan, and
 * every recommendation can be traced to a rule in this file.
 */
import formulations from "./catalog/formulations.json";
import globalCatalog from "./catalog/global.json";
import indiaCatalog from "./catalog/india.json";
import kbeautyCatalog from "./catalog/kbeauty.json";
import gccCatalog from "./catalog/gcc.json";
import { checkClashes } from "./clashes";
import { translator, type Lang } from "./i18n";
import { actionFor, findingText, whereText, zonesFor } from "./findings";
import {
  LEVELS,
  type ActiveRec,
  type Concern,
  type FocusArea,
  type IngredientId,
  type Intake,
  type Level,
  type NightPlan,
  type Plan,
  type ProductCard,
  type RedFlag,
  type Region,
  type RoutineStep,
  type TraitKey,
  type Triage,
  type VisibleTraits,
  type VisionResult,
} from "./types";

// ---------------------------------------------------------------- labels --

export const CONCERN_LABELS: Record<Concern, string> = {
  blemishes: "Visible blemishes",
  uneven_tone: "Uneven tone and dark spots",
  oiliness: "Excess oil and shine",
  dryness: "Dryness and tightness",
  texture: "Rough texture and fine lines",
  redness: "Visible redness and sensitivity",
};

export const TRAIT_LABELS: Record<TraitKey, string> = {
  oil_sheen: "Oil sheen",
  visible_redness: "Visible redness",
  uneven_tone_spots: "Uneven tone",
  surface_texture: "Surface texture",
  visible_blemishes: "Visible blemishes",
};

export const RED_FLAG_LABELS: Record<RedFlag, string> = {
  deep_cysts: "Painful, deep lumps or cysts under the skin",
  spreading_rash: "A rash that is spreading",
  itching_flaking: "Persistent itching or flaking",
  burning: "Burning or stinging that does not settle",
  changing_mole: "A mole that is changing, uneven in shape, or new",
};

const TRAIT_TO_CONCERN: Record<TraitKey, Concern> = {
  oil_sheen: "oiliness",
  visible_redness: "redness",
  uneven_tone_spots: "uneven_tone",
  surface_texture: "texture",
  visible_blemishes: "blemishes",
};

export const levelValue = (l: Level): number => LEVELS.indexOf(l);

/** 0-100 summary of visible traits; lower is calmer. */
export function concernIndex(traits: VisibleTraits): number {
  const values = Object.values(traits).map(levelValue);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.round((mean / (LEVELS.length - 1)) * 100);
}

// ---------------------------------------------------------------- triage --

type PhotoFindings = Pick<
  VisionResult,
  "medical_escalation_flag" | "escalation_reason" | "zones" | "medical_findings" | "lang"
>;

export function triage(
  intake: Intake,
  traits: VisibleTraits | null,
  vision?: PhotoFindings,
  lang: Lang = "en",
): Triage {
  const t = translator(lang);
  const reasons = intake.redFlags.map((f) => t(RED_FLAG_LABELS[f]));
  if (vision?.medical_escalation_flag) {
    reasons.push(
      // Free text written in the other language is replaced by the general line.
      ((vision.lang ?? "en") === lang && vision.escalation_reason?.trim()) ||
        t("The photos show something a dermatologist should look at in person."),
    );
  }
  const softNotes: string[] = [];
  let urgent = intake.redFlags.includes("changing_mole");
  for (const f of vision?.medical_findings ?? []) {
    const action = actionFor(f);
    if (action === "advise") {
      softNotes.push(
        t("Worth asking a dermatologist about: {0}. Go sooner if it is new, changing, sore or itchy.", [
          findingText(f, lang).toLowerCase(),
        ]),
      );
    } else {
      reasons.push(findingText(f, lang));
      if (action === "prompt") urgent = true;
    }
  }
  if (traits) {
    if (traits.visible_redness === "high") {
      softNotes.push(
        "The photos show marked redness. Consider consulting a dermatologist to rule out medical causes.",
      );
    }
    if (traits.visible_blemishes === "high") {
      softNotes.push(
        "The photos show many blemishes. Over-the-counter care has limits; a dermatologist can offer stronger options.",
      );
    }
  }
  if (intake.considerations.includes("prescription")) {
    softNotes.push(
      "You are using a prescription skin treatment. Check with your prescriber before adding any new active ingredient.",
    );
  }
  return {
    escalate: reasons.length > 0,
    urgent,
    reasons,
    softNotes: softNotes.map((n) => t(n)),
  };
}

// ----------------------------------------------------------------- focus --

export function scoreConcerns(intake: Intake, traits: VisibleTraits | null): FocusArea[] {
  const scores = new Map<Concern, { score: number; sources: string[] }>();
  const add = (c: Concern, n: number, source: string) => {
    const cur = scores.get(c) ?? { score: 0, sources: [] };
    cur.score += n;
    if (!cur.sources.includes(source)) cur.sources.push(source);
    scores.set(c, cur);
  };

  for (const c of intake.concerns) add(c, 2, "your answers");
  if (traits) {
    for (const [trait, level] of Object.entries(traits) as [TraitKey, Level][]) {
      const v = levelValue(level);
      if (v > 0) add(TRAIT_TO_CONCERN[trait], v, "your photos");
    }
  }
  if (intake.skinType === "oily") add("oiliness", 1, "your skin type");
  if (intake.skinType === "combination") add("oiliness", 0.5, "your skin type");
  if (intake.skinType === "dry") add("dryness", 1, "your skin type");
  if (intake.climate === "hot_humid") add("oiliness", 0.5, "your climate");
  if (intake.climate === "hot_dry" || intake.climate === "cold_dry") {
    add("dryness", 0.5, "your climate");
  }
  if (intake.considerations.includes("sensitive")) add("redness", 0.5, "your answers");

  return [...scores.entries()]
    .filter(([, v]) => v.score >= 2)
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, 3)
    .map(([concern, v]) => ({
      concern,
      label: CONCERN_LABELS[concern],
      score: v.score,
      sources: v.sources,
    }));
}

// --------------------------------------------------------------- actives --

interface ActiveSpec {
  name: string;
  strength: string;
  howTo: string;
  supportive: boolean;
  why: Partial<Record<Concern, string>>;
}

const ACTIVES: Partial<Record<IngredientId, ActiveSpec>> = {
  niacinamide: {
    name: "Niacinamide",
    strength: "4 to 5%",
    howTo: "Once a day after cleansing. Well tolerated by most skin from day one.",
    supportive: false,
    why: {
      oiliness: "Helps regulate visible shine and the look of pores.",
      uneven_tone: "Helps fade the look of dark marks over 8 to 12 weeks.",
      redness: "Supports the skin barrier and calms the look of redness.",
    },
  },
  azelaic_acid: {
    name: "Azelaic acid",
    strength: "10%",
    howTo: "Start every other day; mild tingling in the first two weeks is common and usually settles.",
    supportive: false,
    why: {
      blemishes: "Targets blemishes and the dark marks they leave behind.",
      uneven_tone: "Evens the look of tone, and is a gentle option for medium to deep skin tones.",
      redness: "One of the few actives that suits redness-prone skin.",
    },
  },
  salicylic_acid: {
    name: "Salicylic acid (BHA)",
    strength: "0.5 to 2%",
    howTo: "Two nights a week to start, on nights you are not using a retinoid. Build to three at most.",
    supportive: false,
    why: {
      blemishes: "Oil-soluble, so it clears congestion inside pores.",
      oiliness: "Clears oil build-up inside pores.",
    },
  },
  retinoid: {
    name: "Retinoid",
    strength: "Retinol 0.2 to 0.3%, or adapalene 0.1% where sold without prescription",
    howTo:
      "Pea-sized amount at night, two nights a week for the first month, then every other night. Moisturise after. Daily sunscreen is essential.",
    supportive: false,
    why: {
      texture: "The best-evidenced ingredient for smoothing texture and fine lines.",
      blemishes: "Keeps pores from clogging and improves post-blemish marks over time.",
    },
  },
  vitamin_c: {
    name: "Vitamin C",
    strength: "10 to 15% L-ascorbic acid",
    howTo: "Mornings, under sunscreen. A slight tingle is normal; stinging is not.",
    supportive: false,
    why: {
      uneven_tone: "Antioxidant that brightens the look of dull, uneven tone.",
    },
  },
  aha: {
    name: "Gentle AHA (lactic or mandelic acid)",
    strength: "5 to 10%",
    howTo: "One night a week to start, never on a retinoid night.",
    supportive: false,
    why: {
      texture: "Loosens dull surface cells for smoother-feeling skin.",
    },
  },
  alpha_arbutin: {
    name: "Alpha arbutin",
    strength: "2%",
    howTo: "Once or twice daily; layers well with everything else here.",
    supportive: false,
    why: {
      uneven_tone: "A gentle option for the look of dark spots.",
    },
  },
  hyaluronic_acid: {
    name: "Hyaluronic acid or glycerin",
    strength: "Any hydrating serum",
    howTo: "Apply to damp skin and seal with moisturiser straight away.",
    supportive: true,
    why: { dryness: "Draws water into the upper layers of skin." },
  },
  ceramides: {
    name: "Ceramides",
    strength: "In your moisturiser",
    howTo: "Morning and night as your moisturiser step.",
    supportive: true,
    why: {
      dryness: "Replaces the lipids a dry skin barrier is short of.",
      redness: "A stronger barrier reacts less.",
    },
  },
  centella: {
    name: "Centella asiatica",
    strength: "Serum or cream",
    howTo: "Use daily, or as a recovery-night product.",
    supportive: true,
    why: { redness: "Soothes the look of redness and irritation." },
  },
};

/** Candidates per concern, in priority order. */
const CANDIDATES: Record<Concern, IngredientId[]> = {
  blemishes: ["salicylic_acid", "azelaic_acid", "retinoid"],
  uneven_tone: ["azelaic_acid", "niacinamide", "vitamin_c", "alpha_arbutin"],
  oiliness: ["niacinamide", "salicylic_acid"],
  dryness: ["hyaluronic_acid", "ceramides"],
  texture: ["retinoid", "aha"],
  redness: ["azelaic_acid", "centella", "ceramides"],
};

export function selectActives(
  intake: Intake,
  focus: FocusArea[],
): { actives: ActiveRec[]; cautions: string[] } {
  const cautions: string[] = [];
  const has = (c: string) => intake.considerations.includes(c as never);
  const rednessFocus = focus.some((f) => f.concern === "redness");
  const drynessFocus = focus.some((f) => f.concern === "dryness");

  const excluded = new Set<IngredientId>();
  if (has("pregnancy")) {
    excluded.add("retinoid");
    excluded.add("salicylic_acid");
    cautions.push(
      "Retinoids are left out because you told us you are pregnant, breastfeeding or trying to conceive. Leave-on salicylic acid is left out as a precaution. Confirm any new skincare with your doctor or midwife.",
    );
  }
  if (has("sensitive") || rednessFocus) {
    excluded.add("aha");
    excluded.add("vitamin_c");
    if (rednessFocus) excluded.add("retinoid");
    cautions.push(
      "Stronger acids are left out because your skin is reactive or shows redness. Patch-test anything new on the jawline for three days first.",
    );
  }
  if (drynessFocus && focus[0]?.concern === "dryness") {
    excluded.add("aha");
    excluded.add("salicylic_acid");
  }
  const supportiveOnly = has("prescription");
  if (supportiveOnly) {
    cautions.push(
      "No new treatment actives are suggested while you are on a prescription skin treatment. The routine below is supportive care only.",
    );
  }

  const cap = has("new_to_actives") || has("sensitive") ? 2 : 3;
  const chosen: { id: IngredientId; concern: Concern }[] = [];
  const treatmentCount = () => chosen.filter((c) => !ACTIVES[c.id]!.supportive).length;
  const pointers = new Map<Concern, number>(focus.map((f) => [f.concern, 0]));

  // Round-robin over focus areas (highest score first) so every focus gets a
  // pick before any focus gets a second one.
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const f of focus) {
      const list = CANDIDATES[f.concern];
      let p = pointers.get(f.concern)!;
      while (p < list.length) {
        const id = list[p++];
        const spec = ACTIVES[id]!;
        if (excluded.has(id)) continue;
        if (chosen.some((c) => c.id === id)) continue;
        if (!spec.supportive && (supportiveOnly || treatmentCount() >= cap)) continue;
        chosen.push({ id, concern: f.concern });
        progressed = true;
        break;
      }
      pointers.set(f.concern, p);
    }
    // One pass per focus is enough for supportive picks; stop once treatment cap is hit
    if (treatmentCount() >= cap || supportiveOnly) break;
  }

  if (has("new_to_actives") && treatmentCount() > 1) {
    cautions.push(
      "You are new to actives: introduce one product at a time, four weeks apart, in the order listed.",
    );
  }

  const ids = chosen.map((c) => c.id);
  const pmBusy = ids.includes("retinoid") || ids.includes("salicylic_acid") || ids.includes("aha");
  const slotFor = (id: IngredientId): "am" | "pm" => {
    if (id === "retinoid" || id === "salicylic_acid" || id === "aha") return "pm";
    if (id === "azelaic_acid") return pmBusy ? "am" : "pm";
    return "am";
  };

  const actives = chosen.map(({ id, concern }) => {
    const spec = ACTIVES[id]!;
    return {
      id,
      name: spec.name,
      strength: spec.strength,
      why: spec.why[concern] ?? Object.values(spec.why)[0]!,
      howTo: spec.howTo,
      slot: slotFor(id),
      supportive: spec.supportive,
    };
  });
  return { actives, cautions };
}

// --------------------------------------------------------------- routine --

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function buildWeek(actives: ActiveRec[]): NightPlan[] {
  const ids = actives.map((a) => a.id);
  const retinoid = ids.includes("retinoid");
  const exfoliant = actives.find((a) => a.id === "salicylic_acid" || a.id === "aha");
  const pmDaily = actives.find((a) => a.slot === "pm" && a.id === "azelaic_acid");

  const recovery: NightPlan = { day: "", focus: "Recovery: cleanse and moisturise only", kind: "recovery" };
  const week: NightPlan[] = DAYS.map((day) => ({ ...recovery, day }));
  const set = (i: number, focus: string, kind: NightPlan["kind"], ingredient: IngredientId) => {
    week[i] = { day: DAYS[i], focus, kind, ingredient };
  };

  if (retinoid) {
    set(0, "Retinoid", "treatment", "retinoid");
    set(4, "Retinoid", "treatment", "retinoid");
    if (exfoliant) set(2, exfoliant.name, "exfoliant", exfoliant.id);
  } else if (exfoliant) {
    set(1, exfoliant.name, "exfoliant", exfoliant.id);
    set(4, exfoliant.name, "exfoliant", exfoliant.id);
  }
  if (pmDaily) {
    for (let i = 0; i < 7; i += 2) set(i, pmDaily.name, "treatment", pmDaily.id);
  }
  return week;
}

function moisturiserKey(intake: Intake, focus: FocusArea[]): string {
  const dry =
    intake.skinType === "dry" || focus.some((f) => f.concern === "dryness") || intake.climate === "cold_dry";
  const oily = intake.skinType === "oily" || intake.climate === "hot_humid";
  if (dry && !oily) return "moisturiser_cream";
  if (oily && !dry) return "moisturiser_gel";
  return "moisturiser_lotion";
}

export function buildRoutine(intake: Intake, focus: FocusArea[], actives: ActiveRec[]) {
  const oilyLeaning =
    intake.skinType === "oily" ||
    (intake.skinType === "combination" && intake.climate === "hot_humid") ||
    focus[0]?.concern === "oiliness";
  const cleanserKey =
    oilyLeaning && !intake.considerations.includes("sensitive") ? "cleanser_gel" : "cleanser_gentle";
  const moistKey = moisturiserKey(intake, focus);
  const sunKey = moistKey === "moisturiser_cream" ? "sunscreen_cream" : "sunscreen_fluid";
  const supportive = actives.filter((a) => a.supportive && a.id !== "ceramides");
  const wantsCeramides = actives.some((a) => a.id === "ceramides");

  const am: RoutineStep[] = [];
  const pm: RoutineStep[] = [];
  const push = (list: RoutineStep[], step: Omit<RoutineStep, "order">) =>
    list.push({ order: list.length + 1, ...step });

  push(am, {
    label: "Cleanse",
    detail:
      moistKey === "moisturiser_cream"
        ? "Rinse with lukewarm water, or use a gentle cleanser if skin feels oily."
        : "Wash with lukewarm water and a small amount of cleanser.",
    productKey: cleanserKey,
  });
  for (const a of supportive) {
    push(am, { label: a.name, detail: a.howTo, ingredient: a.id, productKey: a.id });
  }
  for (const a of actives.filter((x) => !x.supportive && x.slot === "am")) {
    push(am, {
      label: a.name,
      detail: `${a.strength}. ${a.howTo}`,
      ingredient: a.id,
      productKey: a.id,
    });
  }
  push(am, {
    label: "Moisturise",
    detail: wantsCeramides ? "Choose one with ceramides." : "A thin, even layer.",
    productKey: moistKey,
  });
  push(am, {
    label: "Sunscreen, SPF 50",
    detail:
      "Two finger-lengths for face and neck, every morning. This step does more for uneven tone than any serum.",
    productKey: sunKey,
  });

  push(pm, {
    label: "Cleanse",
    detail: "Massage for 30 seconds to lift sunscreen. Cleanse twice if you wore make-up.",
    productKey: cleanserKey,
  });
  for (const a of actives.filter((x) => !x.supportive && x.slot === "pm")) {
    const cadence =
      a.id === "retinoid"
        ? "2 nights a week"
        : a.id === "salicylic_acid" || a.id === "aha"
          ? "1 to 2 nights a week"
          : "Every other night";
    push(pm, {
      label: a.name,
      detail: `${a.strength}. ${a.howTo}`,
      ingredient: a.id,
      productKey: a.id,
      cadence,
    });
  }
  push(pm, {
    label: "Moisturise",
    detail: wantsCeramides
      ? "Choose one with ceramides. On recovery nights this is your only step after cleansing."
      : "On recovery nights this is your only step after cleansing.",
    productKey: moistKey,
  });

  return { am, pm, week: buildWeek(actives) };
}

// -------------------------------------------------------------- products --

type RegionCatalog = {
  region: string;
  label: string;
  retailer: string;
  searchUrl: string;
  affiliateParam: string;
  notes: Record<string, string>;
  queryOverrides: Record<string, string>;
};

const CATALOGS: Record<Region, RegionCatalog> = {
  global: globalCatalog,
  india: indiaCatalog,
  kbeauty: kbeautyCatalog,
  gcc: gccCatalog,
};

export const REGION_INFO = Object.fromEntries(
  Object.entries(CATALOGS).map(([k, c]) => [k, { label: c.label, retailer: c.retailer }]),
) as Record<Region, { label: string; retailer: string }>;

type Formulation = { title: string; lookFor: string; skip?: string; query: string };
const FORMULATIONS = formulations.items as Record<string, Formulation>;

export function productsFor(keys: string[], region: Region, lang: Lang = "en"): ProductCard[] {
  const t = translator(lang);
  const cat = CATALOGS[region];
  const cards: ProductCard[] = [];
  for (const key of [...new Set(keys)]) {
    const f = FORMULATIONS[key];
    if (!f) continue;
    const q = encodeURIComponent(cat.queryOverrides[key] ?? f.query);
    let url = cat.searchUrl.replace("{q}", q);
    if (cat.affiliateParam) url += (url.includes("?") ? "&" : "?") + cat.affiliateParam;
    cards.push({
      key,
      title: t(f.title),
      lookFor: t(f.lookFor),
      skip: f.skip && t(f.skip),
      retailer: cat.retailer,
      url,
      regionNote: cat.notes[key] && t(cat.notes[key]),
    });
  }
  return cards;
}

// ------------------------------------------------------------------ plan --

export function buildPlan(
  intake: Intake,
  traits: VisibleTraits | null,
  region: Region,
  vision?: PhotoFindings,
  lang: Lang = "en",
): Plan {
  const tr = translator(lang);
  const t = triage(intake, traits, vision, lang);
  const focus = scoreConcerns(intake, traits).map((f) => ({
    ...f,
    label: tr(f.label),
    sources: f.sources.map((s) => tr(s)),
  }));
  const mode = traits ? "photo+intake" : "intake-only";

  // Medical vs. cosmetic boundary: when a red flag is present, product and
  // active recommendations are paused entirely.
  if (t.escalate) {
    return {
      mode,
      region,
      triage: t,
      focus,
      actives: [],
      routine: null,
      clashNotes: [],
      cautions: [],
      products: [],
    };
  }

  const selected = selectActives(intake, focus);
  const cautions = selected.cautions;
  const actives = selected.actives.map((a) => ({
    ...a,
    name: tr(a.name),
    strength: tr(a.strength),
    why: tr(a.why),
    howTo: tr(a.howTo),
  })) as ActiveRec[];
  const zones = vision?.zones ?? [];
  for (const a of actives) {
    // Spot-use tips only for actives that suit part of the face.
    if (!["salicylic_acid", "azelaic_acid", "alpha_arbutin"].includes(a.id)) continue;
    const areas = [
      ...new Set(focus.filter((f) => CANDIDATES[f.concern].includes(a.id)).flatMap((f) => zonesFor(f.concern, zones))),
    ];
    if (areas.length && areas.length < 5) a.where = whereText(areas, lang);
  }
  const base = buildRoutine(intake, focus, actives);
  const localStep = (s: RoutineStep): RoutineStep => ({
    ...s,
    label: tr(s.label),
    detail: tr(s.detail),
    cadence: s.cadence && tr(s.cadence),
  });
  const routine = {
    am: base.am.map(localStep),
    pm: base.pm.map(localStep),
    week: base.week.map((n) => ({ ...n, day: tr(n.day), focus: tr(n.focus) })),
  };
  const clashNotes = checkClashes(actives.map((a) => a.id))
    .filter((c) => c.severity !== "fine")
    .map((c) => ({ ...c, title: tr(c.title), advice: tr(c.advice) }));
  const keys = [...routine.am, ...routine.pm]
    .map((s) => s.productKey)
    .filter((k): k is string => Boolean(k));

  if (focus.some((f) => f.concern === "uneven_tone")) {
    cautions.push(
      "For medium to deep skin tones, irritation itself can leave dark marks. If a product stings or peels, stop and let skin recover before trying again.",
    );
  }

  return {
    mode,
    region,
    triage: t,
    focus,
    actives,
    routine,
    clashNotes,
    cautions: cautions.map((c) => tr(c)),
    products: productsFor(keys, region, lang),
  };
}
