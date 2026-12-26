import { describe, expect, it } from "vitest";
import { checkClashes, exfoliantOverload } from "../src/lib/clashes";
import { buildPlan, concernIndex, productsFor } from "../src/lib/rulesEngine";
import type { Intake, VisibleTraits } from "../src/lib/types";
import {
  RequestError,
  containsDiagnosis,
  parseAnalyzeRequest,
  sanitizeVision,
  summaryFromTraits,
} from "../src/lib/vision";

const intake = (over: Partial<Intake> = {}): Intake => ({
  skinType: "combination",
  concerns: ["uneven_tone"],
  climate: "hot_dry",
  considerations: [],
  redFlags: [],
  ...over,
});

const traits = (over: Partial<VisibleTraits> = {}): VisibleTraits => ({
  oil_sheen: "moderate",
  visible_redness: "low",
  uneven_tone_spots: "moderate",
  surface_texture: "low",
  visible_blemishes: "low",
  ...over,
});

const ids = (p: ReturnType<typeof buildPlan>) => p.actives.map((a) => a.id);

describe("medical vs cosmetic boundary", () => {
  it("pauses all recommendations when any red flag is reported", () => {
    for (const flag of ["deep_cysts", "spreading_rash", "itching_flaking", "burning", "changing_mole"] as const) {
      const plan = buildPlan(intake({ redFlags: [flag] }), traits(), "global");
      expect(plan.triage.escalate).toBe(true);
      expect(plan.actives).toEqual([]);
      expect(plan.products).toEqual([]);
      expect(plan.routine).toBeNull();
    }
  });

  it("marks a changing mole as urgent", () => {
    expect(buildPlan(intake({ redFlags: ["changing_mole"] }), null, "global").triage.urgent).toBe(true);
    expect(buildPlan(intake({ redFlags: ["burning"] }), null, "global").triage.urgent).toBe(false);
  });

  it("escalates on the vision flag even with a clean intake", () => {
    const plan = buildPlan(intake(), traits(), "global", {
      medical_escalation_flag: true,
      escalation_reason: "A dark spot with an irregular outline on the left cheek.",
    });
    expect(plan.triage.escalate).toBe(true);
    expect(plan.triage.reasons[0]).toContain("irregular outline");
    expect(plan.products).toEqual([]);
  });

  it("adds a non-blocking dermatologist note for marked redness", () => {
    const plan = buildPlan(intake(), traits({ visible_redness: "high" }), "global");
    expect(plan.triage.escalate).toBe(false);
    expect(plan.triage.softNotes.join(" ")).toMatch(/dermatologist/);
  });
});

describe("active selection", () => {
  it("never suggests retinoids or leave-on salicylic acid in pregnancy", () => {
    const plan = buildPlan(
      intake({ concerns: ["blemishes", "texture"], considerations: ["pregnancy"] }),
      traits({ visible_blemishes: "high", surface_texture: "high" }),
      "global",
    );
    expect(ids(plan)).not.toContain("retinoid");
    expect(ids(plan)).not.toContain("salicylic_acid");
    expect(plan.cautions.join(" ")).toMatch(/pregnant/);
  });

  it("keeps strong acids away from reactive skin", () => {
    const plan = buildPlan(
      intake({ concerns: ["texture", "uneven_tone"], considerations: ["sensitive"] }),
      traits(),
      "global",
    );
    expect(ids(plan)).not.toContain("aha");
    expect(ids(plan)).not.toContain("vitamin_c");
  });

  it("offers supportive care only alongside a prescription", () => {
    const plan = buildPlan(
      intake({ concerns: ["blemishes", "dryness"], considerations: ["prescription"] }),
      traits(),
      "global",
    );
    expect(plan.actives.every((a) => a.supportive)).toBe(true);
  });

  it("caps treatment actives at three, or two for beginners", () => {
    const busy = { concerns: ["blemishes", "uneven_tone", "texture"] as Intake["concerns"] };
    const t = traits({ visible_blemishes: "high", uneven_tone_spots: "high", surface_texture: "high" });
    const full = buildPlan(intake(busy), t, "global");
    const beginner = buildPlan(intake({ ...busy, considerations: ["new_to_actives"] }), t, "global");
    expect(full.actives.filter((a) => !a.supportive).length).toBeLessThanOrEqual(3);
    expect(beginner.actives.filter((a) => !a.supportive).length).toBeLessThanOrEqual(2);
  });

  it("is deterministic", () => {
    const a = buildPlan(intake(), traits(), "gcc");
    const b = buildPlan(intake(), traits(), "gcc");
    expect(a).toEqual(b);
  });
});

describe("routine", () => {
  const plan = buildPlan(
    intake({ skinType: "oily", concerns: ["blemishes", "texture"], climate: "hot_humid" }),
    traits({ visible_blemishes: "high", surface_texture: "moderate" }),
    "global",
  );

  it("always ends the morning with sunscreen", () => {
    const am = plan.routine!.am;
    expect(am[am.length - 1].label).toMatch(/Sunscreen/);
  });

  it("never schedules a retinoid and an exfoliant on the same night", () => {
    expect(ids(plan)).toEqual(expect.arrayContaining(["retinoid", "salicylic_acid"]));
    const week = plan.routine!.week;
    expect(week).toHaveLength(7);
    expect(week.filter((n) => n.kind === "recovery").length).toBeGreaterThanOrEqual(3);
    for (const n of week) {
      expect(n.focus.includes("Retinoid") && n.focus.includes("Salicylic")).toBe(false);
    }
    expect(plan.clashNotes.some((c) => c.severity === "avoid")).toBe(true);
  });

  it("picks textures for climate and skin type", () => {
    const keys = plan.products.map((p) => p.key);
    expect(keys).toContain("cleanser_gel");
    expect(keys).toContain("moisturiser_gel");
    const dry = buildPlan(intake({ skinType: "dry", concerns: ["dryness"], climate: "cold_dry" }), null, "global");
    expect(dry.products.map((p) => p.key)).toContain("moisturiser_cream");
    expect(dry.mode).toBe("intake-only");
  });
});

describe("regional catalogs", () => {
  it("links each region to its retailer with an encoded query", () => {
    const expected = { global: "sephora.com", india: "1mg.com", kbeauty: "oliveyoung.com", gcc: "nahdionline.com" };
    for (const [region, host] of Object.entries(expected)) {
      const [card] = productsFor(["niacinamide"], region as never);
      expect(card.url).toContain(host);
      expect(card.url).not.toContain(" ");
      expect(card.title).toMatch(/Niacinamide/);
    }
  });
});

describe("clash checker", () => {
  it("flags retinoid with acids and sorts worst first", () => {
    const f = checkClashes(["niacinamide", "vitamin_c", "retinoid", "aha"]);
    expect(f[0].severity).toBe("avoid");
    expect(f.find((x) => x.title.startsWith("Niacinamide + vitamin C"))?.severity).toBe("fine");
  });
  it("is order-independent and ignores unknown pairs", () => {
    expect(checkClashes(["aha", "retinoid"])).toEqual(checkClashes(["retinoid", "aha"]));
    expect(checkClashes(["ceramides", "hyaluronic_acid"])).toEqual([]);
  });
  it("detects exfoliant overload", () => {
    expect(exfoliantOverload(["aha", "salicylic_acid", "retinoid"])).toBe(true);
    expect(exfoliantOverload(["aha", "niacinamide"])).toBe(false);
  });
});

describe("vision output sanitising", () => {
  const good = {
    image_quality: { usable: true, issues: [] },
    visible_traits: {
      oil_sheen: "moderate",
      visible_redness: "low",
      uneven_tone_spots: "moderate",
      surface_texture: "mild",
      visible_blemishes: "low",
    },
    medical_escalation_flag: false,
    escalation_reason: null,
    observational_summary: "Signs consistent with mild uneven tone and T-zone oil sheen.",
  };

  it("accepts the contract from the brief and maps 'mild' to 'low'", () => {
    const v = sanitizeVision(good);
    expect(v.visible_traits?.surface_texture).toBe("low");
    expect(v.observational_summary).toBe(good.observational_summary);
  });

  it("replaces any diagnostic wording with a trait-based sentence", () => {
    const v = sanitizeVision({ ...good, observational_summary: "This is rosacea with some acne." });
    expect(containsDiagnosis(v.observational_summary)).toBe(false);
    expect(v.observational_summary).toMatch(/^Signs consistent with/);
  });

  it("strips a diagnosis from the escalation reason but keeps the flag", () => {
    const v = sanitizeVision({ ...good, medical_escalation_flag: true, escalation_reason: "Looks like melanoma" });
    expect(v.medical_escalation_flag).toBe(true);
    expect(containsDiagnosis(v.escalation_reason!)).toBe(false);
  });

  it("returns no traits when the quality gate fails", () => {
    const v = sanitizeVision({ ...good, image_quality: { usable: false, issues: ["Too dark"] } });
    expect(v.visible_traits).toBeNull();
    expect(v.image_quality.issues).toEqual(["Too dark"]);
  });

  it("rejects malformed output and defaults unknown levels to none", () => {
    expect(() => sanitizeVision({})).toThrow();
    expect(() => sanitizeVision("nope")).toThrow();
    const v = sanitizeVision({ ...good, visible_traits: { oil_sheen: "extreme" } });
    expect(v.visible_traits?.oil_sheen).toBe("none");
  });

  it("builds summaries and the index from traits", () => {
    expect(summaryFromTraits(traits({ oil_sheen: "none", visible_redness: "none", uneven_tone_spots: "none", surface_texture: "none", visible_blemishes: "none" }))).toMatch(/calm/);
    expect(concernIndex(traits({ oil_sheen: "high", visible_redness: "high", uneven_tone_spots: "high", surface_texture: "high", visible_blemishes: "high" }))).toBe(100);
  });
});

describe("request validation", () => {
  const jpeg = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4000, 1)]).toString("base64")}`;
  const req = (over: Record<string, unknown> = {}) => ({
    consent: true,
    region: "gcc",
    intake: intake(),
    images: [
      { view: "right", dataUrl: jpeg },
      { view: "front", dataUrl: jpeg },
      { view: "left", dataUrl: jpeg },
    ],
    ...over,
  });
  const code = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      return (e as RequestError).code;
    }
    return "ok";
  };

  it("accepts a valid request and orders views", () => {
    const r = parseAnalyzeRequest(req());
    expect(r.images.map((i) => i.view)).toEqual(["front", "left", "right"]);
    expect(r.images[0].mediaType).toBe("image/jpeg");
  });
  it("requires explicit consent", () => {
    expect(code(() => parseAnalyzeRequest(req({ consent: false })))).toBe("consent_required");
    expect(code(() => parseAnalyzeRequest(req({ consent: "true" })))).toBe("consent_required");
  });
  it("requires exactly one photo per view", () => {
    expect(code(() => parseAnalyzeRequest(req({ images: [] })))).toBe("bad_images");
    const dup = [1, 2, 3].map(() => ({ view: "front", dataUrl: jpeg }));
    expect(code(() => parseAnalyzeRequest(req({ images: dup })))).toBe("bad_images");
  });
  it("rejects non-images regardless of the claimed type", () => {
    const fake = `data:image/jpeg;base64,${Buffer.alloc(4000, 65).toString("base64")}`;
    const images = req().images.map((i) => ({ ...i, dataUrl: fake }));
    expect(code(() => parseAnalyzeRequest(req({ images })))).toBe("bad_image_type");
  });
  it("rejects oversized photos and bad intake", () => {
    const big = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(1_300_000, 1)]).toString("base64")}`;
    const images = req().images.map((i) => ({ ...i, dataUrl: big }));
    expect(code(() => parseAnalyzeRequest(req({ images })))).toBe("image_too_large");
    expect(code(() => parseAnalyzeRequest(req({ intake: { skinType: "shiny" } })))).toBe("bad_intake");
  });
});
