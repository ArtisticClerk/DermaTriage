import { describe, expect, it } from "vitest";
import { SIGNS, actionFor, zonesFor } from "../src/lib/findings";
import { buildPlan } from "../src/lib/rulesEngine";
import { MEDICAL_SIGNS, ZONES, type Intake, type MedicalFinding } from "../src/lib/types";
import { SYSTEM_PROMPT, containsDiagnosis, sanitizeVision } from "../src/lib/vision";

const intake: Intake = { skinType: "oily", concerns: ["blemishes"], climate: "hot_dry", considerations: [], redFlags: [] };
const t = { oil_sheen: "low", visible_redness: "none", uneven_tone_spots: "none", surface_texture: "none", visible_blemishes: "moderate" };
const raw = (o: object = {}) => ({
  image_quality: { usable: true, issues: [] }, visible_traits: t, medical_escalation_flag: false, escalation_reason: null,
  observational_summary: "Signs consistent with a few blemishes.",
  zones: [{ zone: "nose", assessed: true, ...t, note: "Small spots." }, { zone: "forehead", assessed: false, ...t, note: "" }],
  medical_findings: [] as object[], ...o,
});
const plan = (findings: object[]) => {
  const v = sanitizeVision(raw({ medical_findings: findings }));
  return buildPlan(intake, v.visible_traits, "gcc", v);
};

describe("medical check", () => {
  it("never names a condition in wording shown to users", () => {
    for (const s of MEDICAL_SIGNS) expect(containsDiagnosis(SIGNS[s].label)).toBe(false);
    for (const s of MEDICAL_SIGNS) expect(SYSTEM_PROMPT).toContain(s);
  });
  it("pauses products for a clear sign and names the area", () => {
    const p = plan([{ sign: "scaly_red_patches", zones: ["left_cheek", "nose"], certainty: "clear" }]);
    expect(p.triage).toMatchObject({ escalate: true, urgent: false });
    expect(p.triage.reasons[0]).toContain("nose and left cheek");
    expect(p.products).toEqual([]);
    expect(p.routine).toBeNull();
  });
  it("treats urgent signs as urgent even when only possible", () => {
    const p = plan([{ sign: "irregular_dark_spot", zones: ["nose"], certainty: "possible" }]);
    expect(p.triage).toMatchObject({ escalate: true, urgent: true });
  });
  it("mentions a possible lesser sign without blocking the routine", () => {
    const p = plan([{ sign: "scaly_red_patches", zones: ["nose"], certainty: "possible" }]);
    expect(p.triage.escalate).toBe(false);
    expect(p.triage.softNotes[0]).toContain("dermatologist");
    expect(p.routine).not.toBeNull();
  });
  it("never downgrades a clear sign except colour patches", () => {
    for (const sign of MEDICAL_SIGNS) {
      const f: MedicalFinding = { sign, zones: [], certainty: "clear" };
      expect(actionFor(f) === "advise").toBe(sign === "patchy_colour_change");
    }
  });
});

describe("face areas", () => {
  it("cleans up area readings", () => {
    const v = sanitizeVision(raw({ zones: [...raw().zones, { zone: "ear" }, { zone: "nose", assessed: true }, { zone: "mouth_chin", assessed: true, ...t, note: "Looks like acne." }] }));
    expect(v.zones!.map((z) => z.zone)).toEqual(["forehead", "nose", "mouth_chin"]);
    expect(v.zones![0].traits.visible_blemishes).toBe("none");
    expect(v.zones![2].note).toBe("");
  });
  it("suggests where to use an active, but never near the eyes", () => {
    const v = sanitizeVision(raw({ zones: ZONES.map((zone) => ({ zone, assessed: true, ...t, note: "", visible_blemishes: ["nose", "eye_area"].includes(zone) ? "high" : "none" })) }));
    expect(zonesFor("blemishes", v.zones!)).toEqual(["nose"]);
    expect(buildPlan(intake, v.visible_traits, "gcc", v).actives.find((a) => a.id === "salicylic_acid")?.where).toBe("nose");
  });
  it("still works on results saved before areas existed", () => {
    const v = sanitizeVision(raw({ zones: undefined, medical_findings: undefined }));
    expect(v.zones).toEqual([]);
    expect(buildPlan(intake, v.visible_traits, "gcc", { medical_escalation_flag: false, escalation_reason: null }).triage.escalate).toBe(false);
  });
});
