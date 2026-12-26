/**
 * Shared types for DermaTriage. Imported by the client, the /api/analyze
 * route and the deterministic rules engine.
 */

import type { Lang } from "./i18n";

/** Ordinal scale used for every visible trait. "mild" is accepted as an alias of "low". */
export const LEVELS = ["none", "low", "moderate", "high"] as const;
export type Level = (typeof LEVELS)[number];

export const TRAIT_KEYS = [
  "oil_sheen",
  "visible_redness",
  "uneven_tone_spots",
  "surface_texture",
  "visible_blemishes",
] as const;
export type TraitKey = (typeof TRAIT_KEYS)[number];
export type VisibleTraits = Record<TraitKey, Level>;

/** Face areas. Left and right are the person's own. */
export const ZONES = ["forehead", "eye_area", "nose", "left_cheek", "right_cheek", "mouth_chin"] as const;
export type Zone = (typeof ZONES)[number];

export interface ZoneReading {
  zone: Zone;
  /** False when the area was hidden, cropped or too dark. */
  assessed: boolean;
  traits: VisibleTraits;
  note: string;
}

/** Visible warning signs the medical check looks for. Descriptions, not conditions. */
export const MEDICAL_SIGNS = [
  "irregular_dark_spot",
  "non_healing_sore",
  "spreading_swelling",
  "blister_cluster",
  "crusted_or_weeping",
  "deep_lumps",
  "widespread_inflamed_spots",
  "scaly_red_patches",
  "ring_shaped_patch",
  "raised_welts",
  "lasting_central_redness",
  "patchy_colour_change",
] as const;
export type MedicalSign = (typeof MEDICAL_SIGNS)[number];

export interface MedicalFinding {
  sign: MedicalSign;
  zones: Zone[];
  certainty: "possible" | "clear";
}

/** JSON contract returned by the vision step (brief, section 6, plus areas and medical signs). */
export interface VisionResult {
  image_quality: { usable: boolean; issues: string[] };
  visible_traits: VisibleTraits | null;
  medical_escalation_flag: boolean;
  escalation_reason: string | null;
  observational_summary: string;
  /** Missing on results saved before these were added. */
  zones?: ZoneReading[];
  medical_findings?: MedicalFinding[];
  /** Language of the free text. English when missing. */
  lang?: Lang;
}

export const SKIN_TYPES = ["oily", "dry", "combination", "normal", "unsure"] as const;
export type SkinType = (typeof SKIN_TYPES)[number];

export const CONCERNS = [
  "blemishes",
  "uneven_tone",
  "oiliness",
  "dryness",
  "texture",
  "redness",
] as const;
export type Concern = (typeof CONCERNS)[number];

export const CLIMATES = ["hot_humid", "hot_dry", "temperate", "cold_dry"] as const;
export type Climate = (typeof CLIMATES)[number];

export const CONSIDERATIONS = [
  "sensitive",
  "pregnancy",
  "new_to_actives",
  "prescription",
] as const;
export type Consideration = (typeof CONSIDERATIONS)[number];

export const RED_FLAGS = [
  "deep_cysts",
  "spreading_rash",
  "itching_flaking",
  "burning",
  "changing_mole",
] as const;
export type RedFlag = (typeof RED_FLAGS)[number];

export const REGIONS = ["global", "india", "kbeauty", "gcc"] as const;
export type Region = (typeof REGIONS)[number];

/** The 5-question intake. */
export interface Intake {
  skinType: SkinType;
  concerns: Concern[];
  climate: Climate;
  considerations: Consideration[];
  redFlags: RedFlag[];
}

export const INGREDIENTS = [
  "niacinamide",
  "azelaic_acid",
  "salicylic_acid",
  "retinoid",
  "vitamin_c",
  "aha",
  "alpha_arbutin",
  "benzoyl_peroxide",
  "copper_peptides",
  "physical_scrub",
  "hyaluronic_acid",
  "ceramides",
  "centella",
] as const;
export type IngredientId = (typeof INGREDIENTS)[number];

export type ClashSeverity = "avoid" | "caution" | "fine";

export interface ClashFinding {
  a: IngredientId;
  b: IngredientId;
  severity: ClashSeverity;
  title: string;
  advice: string;
}

export interface ActiveRec {
  id: IngredientId;
  name: string;
  /** Typical over-the-counter strength range. */
  strength: string;
  /** Why the engine picked it, in observational language. */
  why: string;
  /** How to introduce it. */
  howTo: string;
  slot: "am" | "pm";
  /** Areas to focus on, when the photos show the concern in some areas only. */
  where?: string;
  /** Supportive ingredients are barrier helpers, not treatment actives. */
  supportive: boolean;
}

export interface RoutineStep {
  order: number;
  label: string;
  detail: string;
  ingredient?: IngredientId;
  /** Catalog key used to attach product cards. */
  productKey?: string;
  cadence?: string;
}

export interface NightPlan {
  day: string;
  ingredient?: IngredientId;
  focus: string;
  kind: "treatment" | "exfoliant" | "recovery";
}

export interface ProductCard {
  key: string;
  title: string;
  lookFor: string;
  skip?: string;
  retailer: string;
  url: string;
  regionNote?: string;
}

export interface Triage {
  /** True when cosmetic recommendations are paused. */
  escalate: boolean;
  /** True when the user should be seen promptly (e.g. a changing mole). */
  urgent: boolean;
  reasons: string[];
  /** Non-blocking suggestions to see a dermatologist. */
  softNotes: string[];
}

export interface FocusArea {
  concern: Concern;
  label: string;
  score: number;
  sources: string[];
}

export interface Plan {
  mode: "photo+intake" | "intake-only";
  region: Region;
  triage: Triage;
  focus: FocusArea[];
  actives: ActiveRec[];
  routine: { am: RoutineStep[]; pm: RoutineStep[]; week: NightPlan[] } | null;
  clashNotes: ClashFinding[];
  cautions: string[];
  products: ProductCard[];
}

export interface AnalyzeRequest {
  consent: boolean;
  intake: Intake;
  region: Region;
  lang?: Lang;
  images: { view: "front" | "left" | "right"; dataUrl: string }[];
}

export interface AnalyzeResponse {
  vision: VisionResult;
  /** Null when the photo-quality gate failed and the user should retake. */
  plan: Plan | null;
  mock?: boolean;
}

export interface ApiError {
  error: { code: string; message: string };
}

export interface DiaryEntry {
  id: string;
  date: string;
  mode: Plan["mode"];
  traits: VisibleTraits | null;
  /** 0-100, lower is calmer. Null for intake-only entries. */
  index: number | null;
  summary: string;
  lang?: Lang;
  escalated: boolean;
  note: string;
}
