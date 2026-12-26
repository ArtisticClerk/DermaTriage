/**
 * Face areas and the medical check.
 *
 * The model reports which visible warning signs it sees and where. This file,
 * not the model, decides what each sign means for the user. Wording describes
 * what is visible and never names a condition.
 */
import { joinList, translator, type Lang } from "./i18n";
import type { Concern, MedicalFinding, MedicalSign, TraitKey, Zone, ZoneReading } from "./types";
import { TRAIT_KEYS, ZONES } from "./types";

export const ZONE_LABELS: Record<Zone, string> = {
  forehead: "Forehead",
  eye_area: "Around the eyes",
  nose: "Nose",
  left_cheek: "Left cheek",
  right_cheek: "Right cheek",
  mouth_chin: "Mouth and chin",
};

/** prompt: see a doctor this week. refer: see one, pause products. advise: mention it, keep the routine. */
export type Action = "prompt" | "refer" | "advise";

export const SIGNS: Record<MedicalSign, { label: string; action: Action; prompt: string }> = {
  irregular_dark_spot: {
    label: "A dark spot that looks uneven in shape or colour",
    action: "prompt",
    prompt: "a dark spot or mole with uneven shape, border or colour",
  },
  non_healing_sore: {
    label: "A sore, or a pearly or crusted bump",
    action: "prompt",
    prompt: "an open sore, or a pearly, scaly or crusted bump that stands apart from its surroundings",
  },
  spreading_swelling: {
    label: "A swollen, red area",
    action: "prompt",
    prompt: "a clearly swollen, deep red or shiny area",
  },
  blister_cluster: {
    label: "A group of small blisters",
    action: "prompt",
    prompt: "grouped small blisters",
  },
  crusted_or_weeping: {
    label: "Crusted or weeping skin",
    action: "refer",
    prompt: "yellow crusting, or broken or weeping skin",
  },
  deep_lumps: {
    label: "Large or deep lumps",
    action: "refer",
    prompt: "large, deep or swollen lumps, as opposed to small surface spots",
  },
  widespread_inflamed_spots: {
    label: "Many inflamed spots",
    action: "refer",
    prompt: "many inflamed spots across more than one area, or spots with scarring",
  },
  scaly_red_patches: {
    label: "Dry, scaly or red patches",
    action: "refer",
    prompt: "defined dry, scaly, flaky or thickened patches, including around the brows, nose or mouth",
  },
  ring_shaped_patch: {
    label: "A ring-shaped patch",
    action: "refer",
    prompt: "a ring-shaped patch with a raised or scaly edge",
  },
  raised_welts: {
    label: "Raised welts",
    action: "refer",
    prompt: "raised, smooth welts",
  },
  lasting_central_redness: {
    label: "Marked redness across the centre of the face",
    action: "refer",
    prompt: "marked redness across the nose and cheeks, with or without visible vessels or bumps; not mild flushing",
  },
  patchy_colour_change: {
    label: "Large patches of darker or paler skin",
    action: "advise",
    prompt: "large, defined patches of darker or paler skin; not small marks left by spots",
  },
};

/** A possible sign is enough for the urgent group; the rest need to be fairly clear. */
export function actionFor(f: MedicalFinding): Action {
  const { action } = SIGNS[f.sign];
  if (action === "prompt" || f.certainty === "clear") return action;
  return "advise";
}

export const whereText = (zones: Zone[], lang: Lang = "en"): string => {
  const names = ZONES.filter((z) => zones.includes(z)).map((z) => translator(lang)(ZONE_LABELS[z]).toLowerCase());
  return joinList(names, lang);
};

export function findingText(f: MedicalFinding, lang: Lang = "en"): string {
  const where = whereText(f.zones, lang);
  const label = translator(lang)(SIGNS[f.sign].label);
  return where ? `${label} (${where})` : label;
}

const LEVEL = { none: 0, low: 1, moderate: 2, high: 3 } as const;

/** Traits present in an area, strongest first. */
export function zoneTraits(z: ZoneReading) {
  return TRAIT_KEYS.filter((k) => z.traits[k] !== "none").sort(
    (a, b) => LEVEL[z.traits[b]] - LEVEL[z.traits[a]],
  );
}

export const zoneScore = (z: ZoneReading): number => Math.max(...TRAIT_KEYS.map((k) => LEVEL[z.traits[k]]));

const CONCERN_TRAIT: Partial<Record<Concern, TraitKey>> = {
  blemishes: "visible_blemishes",
  uneven_tone: "uneven_tone_spots",
  oiliness: "oil_sheen",
  redness: "visible_redness",
};

/** Areas where a concern is at least moderate, for "where to use it" tips. */
export function zonesFor(concern: Concern, zones: ZoneReading[]): Zone[] {
  const trait = CONCERN_TRAIT[concern];
  if (!trait) return [];
  // Treatment actives stay away from the eyes.
  return zones
    .filter((z) => z.assessed && z.zone !== "eye_area" && LEVEL[z.traits[trait]] >= 2)
    .map((z) => z.zone);
}
