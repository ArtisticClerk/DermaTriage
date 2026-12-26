/**
 * Vision step: prompt, output schema, request validation and response
 * sanitising. Server-only in practice (imported by /api/analyze), but free of
 * Node-specific APIs so it can be unit-tested and reused in a Worker.
 */
import { SIGNS } from "./findings";
import { LANGS, translator, type Lang } from "./i18n";
import {
  CLIMATES,
  CONCERNS,
  CONSIDERATIONS,
  LEVELS,
  MEDICAL_SIGNS,
  RED_FLAGS,
  REGIONS,
  SKIN_TYPES,
  TRAIT_KEYS,
  ZONES,
  type AnalyzeRequest,
  type Intake,
  type Level,
  type MedicalFinding,
  type VisibleTraits,
  type VisionResult,
  type ZoneReading,
} from "./types";

export const MAX_IMAGE_BYTES = 1_200_000; // per photo, after client-side resize
export const ALLOWED_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const VIEWS = ["front", "left", "right"] as const;

export const SYSTEM_PROMPT = `You are the image-assessment step of DermaTriage, a cosmetic skincare app. You are not a medical device and you never diagnose.

You will receive three facial photos (front, left profile, right profile) and a short intake. Work in this order:

1. IMAGE QUALITY GATE. Decide whether the photos are usable for judging the skin surface. Mark unusable if: no face is visible, the face is too far away or cropped, the image is blurred, lighting is too dark or blown out, a beauty filter or heavy make-up is obscuring skin, or the three views are not all present. List each problem in plain words the user can act on (for example "Left profile is too dark; face a window"). If unusable, set every trait to "none", return empty lists for zones and medical_findings, leave the summary as a one-line request to retake, and stop.

2. VISIBLE COSMETIC TRAITS. Rate only what is visible on the skin surface, each as none, low, moderate or high:
   - oil_sheen: visible shine, especially forehead, nose and chin
   - visible_redness: visible red or flushed areas
   - uneven_tone_spots: visible dark marks, patches or uneven tone
   - surface_texture: visible roughness, enlarged pores or fine lines
   - visible_blemishes: visible spots or bumps
   Judge relative to the person's own surrounding skin tone. Redness and dark marks present differently on medium to deep skin tones (redness may look violet or brown); do not under-rate them. Do not let warm indoor lighting count as redness.

3. AREA BY AREA. Return one entry in "zones" for each of: ${ZONES.join(", ")}. Left and right are the person's own: the left profile photo shows the left cheek. Rate the same five traits for that area alone. Set assessed to false, with every trait "none", if the area is hidden by hair, glasses, a beard, cropping or poor light. In note, say in one short plain sentence what is visible and where in the area (for example "Shine on the centre, with a few small dark marks near the hairline"). The overall ratings in step 2 must be consistent with these.

4. MEDICAL CHECK. Do this as a separate, careful pass over all three photos, whatever the cosmetic ratings are. Look for each of these visible warning signs, and return an entry in "medical_findings" for each one you see, with the areas and a certainty of "possible" or "clear":
${MEDICAL_SIGNS.map((k) => `   - ${k}: ${SIGNS[k].prompt}`).join("\n")}
   Signs can look different on medium to deep skin: inflamed or scaly areas may look violet, brown or grey instead of red. If you are torn between "possible" and leaving a sign out, report it as "possible". Do not report ordinary small spots, mild flushing, freckles or plain even moles. Return an empty list if there are none.

5. ESCALATION FLAG. Set medical_escalation_flag to true only for something a dermatologist should see that no sign above covers. Describe what is visible in escalation_reason without naming a condition. Otherwise set it to false and the reason to null.

6. SUMMARY. One or two sentences beginning "Signs consistent with ...", describing visible cosmetic traits only.

HARD RULES
- Never name or suggest a medical condition or diagnosis (no "acne", "eczema", "rosacea", "melasma", "dermatitis", "psoriasis", "infection", "cancer", or similar). Describe what is visible instead.
- Never recommend products, ingredients or treatments. A separate rules engine does that.
- Never comment on identity, age, gender, ethnicity, attractiveness, or anything other than the skin surface.
- If you are unsure about a cosmetic trait, choose the lower rating.
- Reply only with the requested JSON object.`;

const traitProperties = Object.fromEntries(
  TRAIT_KEYS.map((k) => [k, { type: "string", enum: [...LEVELS] }]),
);
const zoneEnum = { type: "string", enum: [...ZONES] };

/** JSON schema passed as output_config.format, so the reply always matches the contract. */
export const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "image_quality",
    "visible_traits",
    "zones",
    "medical_findings",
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
      properties: traitProperties,
    },
    zones: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["zone", "assessed", ...TRAIT_KEYS, "note"],
        properties: {
          zone: zoneEnum,
          assessed: { type: "boolean" },
          ...traitProperties,
          note: { type: "string" },
        },
      },
    },
    medical_findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["sign", "zones", "certainty"],
        properties: {
          sign: { type: "string", enum: [...MEDICAL_SIGNS] },
          zones: { type: "array", items: zoneEnum },
          certainty: { type: "string", enum: ["possible", "clear"] },
        },
      },
    },
    medical_escalation_flag: { type: "boolean" },
    escalation_reason: { anyOf: [{ type: "string" }, { type: "null" }] },
    observational_summary: { type: "string" },
  },
} as const;

const ARABIC_NOTE = [
  "LANGUAGE: write every free-text value (issues, note, escalation_reason, observational_summary) in simple Modern Standard Arabic that any adult can follow.",
  'Begin observational_summary with "علامات تتوافق مع" instead of the English phrase. Keep all keys and fixed option values in English.',
  "Every hard rule applies equally in Arabic: never name a condition in Arabic, English or transliteration.",
].join("\n");

export function intakeForPrompt(intake: Intake, lang: Lang = "en"): string {
  return [
    ...(lang === "ar" ? [ARABIC_NOTE] : []),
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
  lang: Lang;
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
  const lang = LANGS.includes(r.lang as never) ? (r.lang as Lang) : "en";
  return { intake, region, lang, images };
}

// ------------------------------------------------------------ sanitising --

/**
 * Diagnostic vocabulary that must never reach the user. If the model's free
 * text contains any of it, the text is replaced by a deterministic sentence
 * built from the trait ratings.
 */
const DIAGNOSTIC =
  /\b(acne|eczema|rosacea|melasma|dermatitis|psoriasis|vitiligo|melanoma|carcinoma|cancer|infection|infected|fungal|tinea|ringworm|impetigo|lupus|hives|urticaria|keratosis|folliculitis|cellulitis|shingles|herpes|diagnos\w*|you have|suffer\w*|cysts?|cystic|warts?|scabies|abscess|sarcoidosis|tumou?r|malignan\w*|disease|disorder|syndrome)\b/i;

/**
 * The same list in Arabic. Spelling variants are folded first, and common
 * prefixes (the, and, in, for) and short endings are allowed around each word.
 */
const AR_LETTER = "\u0621-\u064A";
const DIAGNOSTIC_AR = new RegExp(
  `(?:^|[^${AR_LETTER}])(?:[وف]?(?:ال|بال|كال|لل|[بكل])?)(?:${[
    "حب الشباب", "عد شايع", "العد الوردي", "الورديه", "وردي[هة] الوجه", "روزاسي[اه]", "اكزيما", "ا?كزيم[اه]", "التهاب(?:ات)? (?:ال)?جلد",
    "التهاب جلدي", "صدفي[هة]", "كلف", "بهاق", "سرطان", "ميلانوم[اه]", "ورم", "اورام", "خبيث", "عدوي", "فطري", "فطريات", "سعف[هة]",
    "قوباء", "ذيب[هة]", "ذءب[هة]", "شري", "هربس", "حزام ناري", "كيس", "اكياس", "تكيس", "ثولول", "ثاليل", "ثءاليل", "جرب", "خراج",
    "تقران", "التهاب (?:ال)?جريبات", "التهاب (?:ال)?نسيج", "متلازم[هة]", "مرض", "امراض", "مصاب", "تعاني", "يعاني", "تشخيص",
  ].join("|")})[${AR_LETTER}]{0,3}(?=$|[^${AR_LETTER}])`,
);
const foldArabic = (s: string) =>
  s
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ئ/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ة/g, "ه");

export const containsDiagnosis = (text: string): boolean =>
  DIAGNOSTIC.test(text) || DIAGNOSTIC_AR.test(foldArabic(text));

/** Capitalised names, shared with the interface dictionary. */
const TRAIT_NAMES: Record<keyof VisibleTraits, string> = {
  oil_sheen: "Oil sheen",
  visible_redness: "Visible redness",
  uneven_tone_spots: "Uneven tone",
  surface_texture: "Surface texture",
  visible_blemishes: "Visible blemishes",
};

const TRAIT_PHRASES: Record<keyof VisibleTraits, string> = {
  oil_sheen: "oil sheen",
  visible_redness: "visible redness",
  uneven_tone_spots: "uneven tone",
  surface_texture: "surface texture",
  visible_blemishes: "visible blemishes",
};

export function summaryFromTraits(traits: VisibleTraits, lang: Lang = "en"): string {
  if (lang === "ar") {
    const t = translator(lang);
    const list = TRAIT_KEYS.filter((k) => traits[k] !== "none")
      .sort((a, b) => LEVELS.indexOf(traits[b]) - LEVELS.indexOf(traits[a]))
      .map((k) => `${t(TRAIT_NAMES[k])} (${t(traits[k])})`);
    return list.length ? `علامات تتوافق مع: ${list.join("، ")}.` : "علامات تتوافق مع بشرة هادئة ومتجانسة.";
  }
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

const readTraits = (t: Record<string, unknown>) =>
  Object.fromEntries(TRAIT_KEYS.map((k) => [k, normaliseLevel(t[k])])) as VisibleTraits;

const records = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object") : [];

function readZones(v: unknown): ZoneReading[] {
  const seen = new Map<string, ZoneReading>();
  for (const z of records(v)) {
    if (!ZONES.includes(z.zone as never) || seen.has(z.zone as string)) continue;
    const assessed = z.assessed === true;
    const note = typeof z.note === "string" ? z.note.trim().slice(0, 200) : "";
    seen.set(z.zone as string, {
      zone: z.zone as ZoneReading["zone"],
      assessed,
      traits: readTraits(assessed ? z : {}),
      note: containsDiagnosis(note) ? "" : note,
    });
  }
  return ZONES.flatMap((k) => seen.get(k) ?? []);
}

function readFindings(v: unknown): MedicalFinding[] {
  const seen = new Map<string, MedicalFinding>();
  for (const f of records(v)) {
    if (!MEDICAL_SIGNS.includes(f.sign as never)) continue;
    const zones = ZONES.filter((z) => Array.isArray(f.zones) && f.zones.includes(z));
    const certainty = f.certainty === "clear" ? "clear" : "possible";
    const old = seen.get(f.sign as string);
    seen.set(f.sign as string, {
      sign: f.sign as MedicalFinding["sign"],
      zones: ZONES.filter((z) => zones.includes(z) || old?.zones.includes(z)),
      certainty: certainty === "clear" || old?.certainty === "clear" ? "clear" : "possible",
    });
  }
  return MEDICAL_SIGNS.flatMap((k) => seen.get(k) ?? []);
}

const GENERIC_ESCALATION =
  "The photos show something a dermatologist should look at in person.";

/** Coerce whatever the model returned into the strict contract. Throws if unusable. */
export function sanitizeVision(raw: unknown, lang: Lang = "en"): VisionResult {
  const tr = translator(lang);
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
        issues: issues.length ? issues : [tr("The photos could not be assessed. Please retake them in good light.")],
      },
      visible_traits: null,
      medical_escalation_flag: false,
      escalation_reason: null,
      observational_summary: tr("Please retake your photos so we can assess them."),
      lang,
    };
  }

  const t = (r.visible_traits ?? {}) as Record<string, unknown>;
  const traits = readTraits(t);

  const flag = r.medical_escalation_flag === true;
  let reason: string | null = null;
  if (flag) {
    const text = typeof r.escalation_reason === "string" ? r.escalation_reason.trim().slice(0, 240) : "";
    reason = text && !containsDiagnosis(text) ? text : tr(GENERIC_ESCALATION);
  }

  const summaryRaw =
    typeof r.observational_summary === "string" ? r.observational_summary.trim().slice(0, 320) : "";
  const summary = summaryRaw && !containsDiagnosis(summaryRaw) ? summaryRaw : summaryFromTraits(traits, lang);

  return {
    image_quality: { usable: true, issues },
    visible_traits: traits,
    medical_escalation_flag: flag,
    escalation_reason: reason,
    observational_summary: summary,
    zones: readZones(r.zones),
    medical_findings: readFindings(r.medical_findings),
    lang,
  };
}
