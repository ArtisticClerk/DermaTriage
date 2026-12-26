/**
 * Vision step: prompt, tool schema, request validation and response
 * sanitising. Server-only in practice (imported by /api/analyze), but free of
 * Node-specific APIs so it can be unit-tested and reused in a Worker.
 */
import {
  CLIMATES,
  CONCERNS,
  CONSIDERATIONS,
  LEVELS,
  RED_FLAGS,
  REGIONS,
  SKIN_TYPES,
  TRAIT_KEYS,
  type AnalyzeRequest,
  type Intake,
  type Level,
  type VisibleTraits,
  type VisionResult,
} from "./types";

export const MAX_IMAGE_BYTES = 1_200_000; // per photo, after client-side resize
export const ALLOWED_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const VIEWS = ["front", "left", "right"] as const;

export const SYSTEM_PROMPT = `You are the image-assessment step of DermaTriage, a cosmetic skincare app. You are not a medical device and you never diagnose.

You will receive three facial photos (front, left profile, right profile) and a short intake. Work in this order:

1. IMAGE QUALITY GATE. Decide whether the photos are usable for judging the skin surface. Mark unusable if: no face is visible, the face is too far away or cropped, the image is blurred, lighting is too dark or blown out, a beauty filter or heavy make-up is obscuring skin, or the three views are not all present. List each problem in plain words the user can act on (for example "Left profile is too dark; face a window"). If unusable, set every trait to "none", leave the summary as a one-line request to retake, and stop.

2. VISIBLE COSMETIC TRAITS. Rate only what is visible on the skin surface, each as none, low, moderate or high:
   - oil_sheen: visible shine, especially forehead, nose and chin
   - visible_redness: visible red or flushed areas
   - uneven_tone_spots: visible dark marks, patches or uneven tone
   - surface_texture: visible roughness, enlarged pores or fine lines
   - visible_blemishes: visible spots or bumps
   Judge relative to the person's own surrounding skin tone. Redness and dark marks present differently on medium to deep skin tones (redness may look violet or brown); do not under-rate them. Do not let warm indoor lighting count as redness.

3. ESCALATION FLAG. Set medical_escalation_flag to true only if the photos show something that should be seen in person by a dermatologist rather than managed with cosmetics, for example: deep, swollen or widespread inflamed lumps; a spreading or crusted rash; broken, weeping or bleeding skin; or a dark spot or mole that looks irregular in shape or colour. Give the reason in escalation_reason as a plain description of what is visible, without naming a condition. Otherwise set it to false and the reason to null.

4. SUMMARY. One or two sentences beginning "Signs consistent with ...", describing visible cosmetic traits only.

HARD RULES
- Never name or suggest a medical condition or diagnosis (no "acne", "eczema", "rosacea", "melasma", "dermatitis", "psoriasis", "infection", "cancer", or similar). Describe what is visible instead.
- Never recommend products, ingredients or treatments. A separate rules engine does that.
- Never comment on identity, age, gender, ethnicity, attractiveness, or anything other than the skin surface.
- If you are unsure about a trait, choose the lower rating.
- Reply only by calling the report_skin_observations tool.`;

export const TOOL = {
  name: "report_skin_observations",
  description:
    "Report the photo-quality gate result and observational cosmetic skin traits. Never include a diagnosis.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "image_quality",
      "visible_traits",
      "medical_escalation_flag",
      "escalation_reason",
      "observational_summary",
    ],
    properties: {
      image_quality: {
        type: "object",
        additionalProperties: false,
        required: ["usable", "issues"],
        properties: {
          usable: { type: "boolean" },
          issues: { type: "array", items: { type: "string" } },
        },
      },
      visible_traits: {
        type: "object",
        additionalProperties: false,
        required: [...TRAIT_KEYS],
        properties: Object.fromEntries(
          TRAIT_KEYS.map((k) => [k, { type: "string", enum: [...LEVELS] }]),
        ),
      },
      medical_escalation_flag: { type: "boolean" },
      escalation_reason: { type: ["string", "null"] },
      observational_summary: { type: "string" },
    },
  },
} as const;

export function intakeForPrompt(intake: Intake): string {
  return [
    "Intake (context only; rate traits from the photos, not from these answers):",
    `- Skin type: ${intake.skinType}`,
    `- Main concerns: ${intake.concerns.join(", ") || "none given"}`,
    `- Climate: ${intake.climate}`,
    `- Considerations: ${intake.considerations.join(", ") || "none"}`,
  ].join("\n");
}

// ------------------------------------------------------------ validation --

export class RequestError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export interface ParsedImage {
  view: (typeof VIEWS)[number];
  mediaType: (typeof ALLOWED_MEDIA_TYPES)[number];
  base64: string;
  bytes: number;
}

/** Media type from the first bytes of the file, ignoring what the client claims. */
export function sniffMediaType(bytes: Uint8Array): ParsedImage["mediaType"] | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

function decodeBase64Head(b64: string): Uint8Array {
  const bin = atob(b64.slice(0, 24));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function parseImage(view: unknown, dataUrl: unknown): ParsedImage {
  if (!VIEWS.includes(view as never)) {
    throw new RequestError("bad_view", "Each photo must be labelled front, left or right.");
  }
  if (typeof dataUrl !== "string") {
    throw new RequestError("bad_image", `The ${view} photo is missing.`);
  }
  const m = /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!m) throw new RequestError("bad_image", `The ${view} photo is not a valid image.`);
  const base64 = m[2];
  const bytes = Math.floor((base64.length * 3) / 4);
  if (bytes > MAX_IMAGE_BYTES) {
    throw new RequestError("image_too_large", `The ${view} photo is too large.`, 413);
  }
  if (bytes < 2_000) {
    throw new RequestError("bad_image", `The ${view} photo is too small to assess.`);
  }
  let sniffed: ParsedImage["mediaType"] | null = null;
  try {
    sniffed = sniffMediaType(decodeBase64Head(base64));
  } catch {
    sniffed = null;
  }
  if (!sniffed) {
    throw new RequestError("bad_image_type", `The ${view} photo must be a JPEG, PNG or WebP.`, 415);
  }
  return { view: view as ParsedImage["view"], mediaType: sniffed, base64, bytes };
}

const isSubset = <T extends string>(v: unknown, allowed: readonly T[]): v is T[] =>
  Array.isArray(v) && v.every((x) => allowed.includes(x as T)) && new Set(v).size === v.length;

export function parseIntake(raw: unknown): Intake {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (
    !SKIN_TYPES.includes(r.skinType as never) ||
    !CLIMATES.includes(r.climate as never) ||
    !isSubset(r.concerns, CONCERNS) ||
    !isSubset(r.considerations, CONSIDERATIONS) ||
    !isSubset(r.redFlags, RED_FLAGS)
  ) {
    throw new RequestError("bad_intake", "The intake answers are incomplete or invalid.");
  }
  return {
    skinType: r.skinType as Intake["skinType"],
    climate: r.climate as Intake["climate"],
    concerns: r.concerns,
    considerations: r.considerations,
    redFlags: r.redFlags,
  };
}

export function parseAnalyzeRequest(raw: unknown): {
  intake: Intake;
  region: AnalyzeRequest["region"];
  images: ParsedImage[];
} {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (r.consent !== true) {
    throw new RequestError(
      "consent_required",
      "Photos are only analysed after you give explicit consent.",
      403,
    );
  }
  const intake = parseIntake(r.intake);
  const region = REGIONS.includes(r.region as never) ? (r.region as AnalyzeRequest["region"]) : "global";
  if (!Array.isArray(r.images) || r.images.length !== 3) {
    throw new RequestError("bad_images", "Exactly three photos are required: front, left and right.");
  }
  const images = r.images.map((i) => {
    const o = (i ?? {}) as Record<string, unknown>;
    return parseImage(o.view, o.dataUrl);
  });
  if (new Set(images.map((i) => i.view)).size !== 3) {
    throw new RequestError("bad_images", "Exactly three photos are required: front, left and right.");
  }
  images.sort((a, b) => VIEWS.indexOf(a.view) - VIEWS.indexOf(b.view));
  return { intake, region, images };
}

// ------------------------------------------------------------ sanitising --

/**
 * Diagnostic vocabulary that must never reach the user. If the model's free
 * text contains any of it, the text is replaced by a deterministic sentence
 * built from the trait ratings.
 */
const DIAGNOSTIC =
  /\b(acne|eczema|rosacea|melasma|dermatitis|psoriasis|vitiligo|melanoma|carcinoma|cancer|infection|infected|fungal|tinea|ringworm|impetigo|lupus|hives|urticaria|keratosis|folliculitis|cellulitis|shingles|herpes|diagnos\w*|you have|suffer\w*|disease|disorder|syndrome)\b/i;

export const containsDiagnosis = (text: string): boolean => DIAGNOSTIC.test(text);

const TRAIT_PHRASES: Record<keyof VisibleTraits, string> = {
  oil_sheen: "oil sheen",
  visible_redness: "visible redness",
  uneven_tone_spots: "uneven tone",
  surface_texture: "surface texture",
  visible_blemishes: "visible blemishes",
};

export function summaryFromTraits(traits: VisibleTraits): string {
  const parts = (Object.keys(TRAIT_PHRASES) as (keyof VisibleTraits)[])
    .filter((k) => traits[k] !== "none")
    .sort((a, b) => LEVELS.indexOf(traits[b]) - LEVELS.indexOf(traits[a]))
    .map((k) => `${traits[k]} ${TRAIT_PHRASES[k]}`);
  if (parts.length === 0) return "Signs consistent with calm, even-looking skin.";
  const list =
    parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `Signs consistent with ${list}.`;
}

const normaliseLevel = (v: unknown): Level => {
  const s = String(v ?? "").toLowerCase().trim();
  if (s === "mild" || s === "slight" || s === "minimal") return "low";
  if (s === "severe" || s === "marked") return "high";
  return (LEVELS as readonly string[]).includes(s) ? (s as Level) : "none";
};

const GENERIC_ESCALATION =
  "The photos show something a dermatologist should look at in person.";

/** Coerce whatever the model returned into the strict contract. Throws if unusable. */
export function sanitizeVision(raw: unknown): VisionResult {
  if (!raw || typeof raw !== "object") throw new Error("Vision output is not an object");
  const r = raw as Record<string, unknown>;
  const q = (r.image_quality ?? {}) as Record<string, unknown>;
  if (typeof q.usable !== "boolean") throw new Error("Vision output is missing image_quality.usable");

  const issues = Array.isArray(q.issues)
    ? q.issues
        .filter((x): x is string => typeof x === "string")
        .map((s) => s.trim().slice(0, 160))
        .filter((s) => s && !containsDiagnosis(s))
        .slice(0, 6)
    : [];

  if (!q.usable) {
    return {
      image_quality: {
        usable: false,
        issues: issues.length ? issues : ["The photos could not be assessed. Please retake them in good light."],
      },
      visible_traits: null,
      medical_escalation_flag: false,
      escalation_reason: null,
      observational_summary: "Please retake your photos so we can assess them.",
    };
  }

  const t = (r.visible_traits ?? {}) as Record<string, unknown>;
  const traits = Object.fromEntries(TRAIT_KEYS.map((k) => [k, normaliseLevel(t[k])])) as VisibleTraits;

  const flag = r.medical_escalation_flag === true;
  let reason: string | null = null;
  if (flag) {
    const text = typeof r.escalation_reason === "string" ? r.escalation_reason.trim().slice(0, 240) : "";
    reason = text && !containsDiagnosis(text) ? text : GENERIC_ESCALATION;
  }

  const summaryRaw =
    typeof r.observational_summary === "string" ? r.observational_summary.trim().slice(0, 320) : "";
  const summary = summaryRaw && !containsDiagnosis(summaryRaw) ? summaryRaw : summaryFromTraits(traits);

  return {
    image_quality: { usable: true, issues },
    visible_traits: traits,
    medical_escalation_flag: flag,
    escalation_reason: reason,
    observational_summary: summary,
  };
}
