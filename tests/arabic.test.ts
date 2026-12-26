import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AR } from "../src/lib/ar";
import formulations from "../src/lib/catalog/formulations.json";
import { INGREDIENT_LABELS, checkClashes } from "../src/lib/clashes";
import { SIGNS, ZONE_LABELS } from "../src/lib/findings";
import { translator } from "../src/lib/i18n";
import { CONCERN_LABELS, RED_FLAG_LABELS, TRAIT_LABELS, buildPlan } from "../src/lib/rulesEngine";
import {
  CLIMATES, CONCERNS, CONSIDERATIONS, INGREDIENTS, MEDICAL_SIGNS, REGIONS, SKIN_TYPES, ZONES, type Intake,
} from "../src/lib/types";
import { containsDiagnosis, intakeForPrompt, sanitizeVision, summaryFromTraits } from "../src/lib/vision";

const has = (keys: string[]) => expect(keys.filter((k) => !(k in AR))).toEqual([]);

/** String literals inside t( ... ) calls, plus labels held in component tables. */
function literals(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/\bt\(/g)) {
    let depth = 1;
    let i = m.index + 2;
    const start = i;
    while (depth && i < src.length) {
      if (src[i] === '"') for (i++; src[i] !== '"'; i++) if (src[i] === "\\") i++;
      if (src[i] === "(") depth++;
      if (src[i] === ")") depth--;
      i++;
    }
    const body = src.slice(start, i - 1);
    for (const s of body.matchAll(/"((?:[^"\\]|\\.)*)"/g)) out.push(JSON.parse(`"${s[1]}"`));
  }
  for (const m of src.matchAll(/\b(?:title|detail|text|label|tip|message): "((?:[^"\\]|\\.)*)"/g)) out.push(m[1]);
  return out.filter((s) => /^[A-Z({]/.test(s) || s.includes(" ")).filter((s) => ![" (", "overall", "photo+intake"].includes(s));
}

describe("Arabic coverage", () => {
  it("translates every interface string", () => {
    const files = readdirSync("src/components").filter((f) => !["i18n.tsx"].includes(f));
    has([...new Set(files.flatMap((f) => literals(readFileSync(`src/components/${f}`, "utf8"))))]);
  });
  it("translates every table the engine draws on", () => {
    has([
      ...Object.values(CONCERN_LABELS), ...Object.values(RED_FLAG_LABELS), ...Object.values(TRAIT_LABELS),
      ...Object.values(ZONE_LABELS), ...Object.values(INGREDIENT_LABELS), ...MEDICAL_SIGNS.map((s) => SIGNS[s].label),
      ...checkClashes([...INGREDIENTS]).flatMap((c) => [c.title, c.advice]),
      ...Object.values(formulations.items).flatMap((f) => [f.title, f.lookFor, f.skip]),
      ...SKIN_TYPES, ...CONSIDERATIONS,
    ]);
  });
  it("keeps every placeholder", () => {
    for (const [en, ar] of Object.entries(AR)) {
      expect((ar.match(/\{\d\}/g) ?? []).sort(), en).toEqual((en.match(/\{\d\}/g) ?? []).sort());
    }
  });
  it("leaves no English sentence in any Arabic plan", () => {
    const traits = { oil_sheen: "high", visible_redness: "high", uneven_tone_spots: "moderate", surface_texture: "moderate", visible_blemishes: "high" } as const;
    const zones = ZONES.map((zone, i) => ({ zone, assessed: true, traits: i % 2 ? traits : { ...traits, visible_blemishes: "none" as const, uneven_tone_spots: "none" as const }, note: "" }));
    const bad = new Set<string>();
    const walk = (v: unknown, key = "") => {
      if (typeof v === "string") {
        if (!["url", "id", "key", "retailer", "productKey", "ingredient", "concern"].includes(key) && /[a-z]{3,} [a-z]{2,}/i.test(v.replace(/L-ascorbic acid/g, ""))) bad.add(v);
      } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
      else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => walk(x, k));
    };
    for (const skinType of SKIN_TYPES) for (const climate of CLIMATES) for (const c of CONCERNS) for (const d of CONCERNS)
      for (const cons of [[], ...CONSIDERATIONS.map((x) => [x])] as Intake["considerations"][]) for (const tr of [null, traits]) {
        const intake: Intake = { skinType, climate, concerns: [...new Set([c, d])], considerations: cons, redFlags: [] };
        const region = REGIONS[(c.length + climate.length + cons.length) % 4];
        walk(buildPlan(intake, tr, region, tr ? { medical_escalation_flag: false, escalation_reason: null, zones, medical_findings: MEDICAL_SIGNS.slice(4).map((sign) => ({ sign, zones: ["nose", "forehead"], certainty: "possible" })) } : undefined, "ar"));
      }
    expect([...bad]).toEqual([]);
  });
  it("gives the same recommendations in both languages", () => {
    const intake: Intake = { skinType: "oily", climate: "hot_dry", concerns: ["blemishes", "texture"], considerations: [], redFlags: [] };
    const [en, ar] = (["en", "ar"] as const).map((l) => buildPlan(intake, null, "gcc", undefined, l));
    expect(ar.actives.map((a) => a.id)).toEqual(en.actives.map((a) => a.id));
    expect(ar.products.map((p) => p.url)).toEqual(en.products.map((p) => p.url));
    expect(ar.routine!.week.map((n) => n.ingredient)).toEqual(en.routine!.week.map((n) => n.ingredient));
  });
});

describe("Arabic safety filter", () => {
  it("catches condition names, with prefixes and spelling variants", () => {
    for (const s of [
      "علامات تتوافق مع حب الشباب", "يبدو أنها إكزيما", "أكزيما خفيفة", "الأكزيما", "العُدّ الوردي", "بقع من الكلف", "صدفية على الجبين",
      "التهاب الجلد التماسي", "قد يكون سرطانًا", "ورم صغير", "بالصدفية", "كيس دهني", "أكياس عميقة", "عدوى فطرية", "البهاق", "مصاب بمرض", "ثؤلول", "هربس",
    ]) expect(containsDiagnosis(s), s).toBe(true);
  });
  it("lets plain descriptions through", () => {
    for (const s of [
      "علامات تتوافق مع لمعان في منتصف الجبهة", "بقع داكنة مختلفة الحجم على الخد", "احمرار وردي خفيف حول الأنف", "تورم بسيط تحت العين",
      "بثور صغيرة على الذقن", "مسام ظاهرة وخطوط دقيقة", "تفاوت في اللون قرب الفك",
      ...MEDICAL_SIGNS.map((k) => AR[SIGNS[k].label]),
    ]) expect(containsDiagnosis(s), s).toBe(false);
  });
  it("replaces a diagnosis with an Arabic trait sentence", () => {
    const t = { oil_sheen: "high", visible_redness: "low", uneven_tone_spots: "none", surface_texture: "none", visible_blemishes: "none" };
    const v = sanitizeVision({ image_quality: { usable: true, issues: [] }, visible_traits: t, medical_escalation_flag: true, escalation_reason: "ورم", observational_summary: "هذه إكزيما" }, "ar");
    expect(v.observational_summary).toBe("علامات تتوافق مع: لمعان دهني (مرتفع)، احمرار ظاهر (خفيف).");
    expect(v.escalation_reason).toBe(AR["The photos show something a dermatologist should look at in person."]);
    expect(containsDiagnosis(summaryFromTraits(v.visible_traits!, "ar"))).toBe(false);
  });
  it("asks the model for Arabic only when needed", () => {
    const i: Intake = { skinType: "dry", climate: "temperate", concerns: [], considerations: [], redFlags: [] };
    expect(intakeForPrompt(i, "ar")).toContain("Arabic");
    expect(intakeForPrompt(i)).not.toContain("Arabic");
    expect(translator("ar")("Step {0} of {1}", [1, 6])).toBe("الخطوة 1 من 6");
  });
});
