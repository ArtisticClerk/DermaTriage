import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  answerFor, flagsFor, loadKey, parseCsv, parseWeights, rate, sampleOrder, score, selectCases, toneFor,
  type Case, type Result,
} from "../eval/scoring";

const key = loadKey(readFileSync("eval/referral-key.csv", "utf8"));
const res = (o: Partial<Result>): Result => ({
  id: "1", model: "m", answer: "refer", tone: "light", labels: "", usable: true, issues: [], photoFlag: false,
  answerFlag: false, reason: null, traits: null, namedCondition: false, costUsd: 0.01, ...o,
});

describe("SCIN test", () => {
  it("parses SCIN's CSV and label formats", () => {
    expect(parseCsv('a,b\n1,"x, ""y"""\r\n2,\n')).toEqual([{ a: "1", b: 'x, "y"' }, { a: "2", b: "" }]);
    expect(parseWeights(`{'Drug Rash': 0.41, "It's odd": 0.59}`)).toEqual([["Drug Rash", 0.41], ["It's odd", 0.59]]);
  });
  it("keeps condition names containing commas", () => {
    expect(key.get("acute dermatitis, nos")).toBe("refer");
    expect([...key.values()].every((v) => ["refer", "cosmetic", "unsure"].includes(v))).toBe(true);
  });
  it("only answers when dermatologists clearly lean one way", () => {
    expect(answerFor([["Eczema", 0.8], ["Acne", 0.2]], key)).toBe("refer");
    expect(answerFor([["Eczema", 0.5], ["Acne", 0.5]], key)).toBeNull();
    expect(answerFor([["Something new", 1]], key)).toBeNull();
    expect(answerFor([], key)).toBeNull();
  });
  it("reads skin tone and symptoms", () => {
    const l = { dermatologist_fitzpatrick_skin_type_label_1: "FST5", dermatologist_fitzpatrick_skin_type_label_2: "FST6" };
    expect(toneFor(l)).toBe("dark");
    expect(toneFor({})).toBe("unknown");
    expect(flagsFor({ condition_symptoms_itching: "YES", condition_symptoms_increasing_size: "YES", related_category: "RASH" }))
      .toEqual(["itching_flaking", "spreading_rash"]);
  });
  it("excludes cases that also cover intimate areas", () => {
    const base = { body_parts_head_or_neck: "YES", image_1_path: "p.png" };
    const labels = ["1", "2"].map((case_id) => ({ case_id, weighted_skin_condition_label: "{'Eczema': 1.0}" }));
    const s = selectCases([{ ...base, case_id: "1" }, { ...base, case_id: "2", body_parts_buttocks: "YES" }], labels, key);
    expect(s.usable.map((c) => c.id)).toEqual(["1"]);
  });
  it("samples evenly, repeatably, and without losing cases", () => {
    const cs = Array.from({ length: 40 }, (_, i): Case => ({
      id: String(i), images: ["x"], answer: i < 8 ? "cosmetic" : "refer", tone: "light", flags: [], labels: "",
    }));
    const o = sampleOrder(cs);
    expect(new Set(o.map((c) => c.id)).size).toBe(40);
    expect(o.slice(0, 10).filter((c) => c.answer === "cosmetic")).toHaveLength(5);
    expect(sampleOrder([...cs].reverse())).toEqual(o);
  });
  it("scores misses, false alarms and unreadable photos separately", () => {
    const s = score([
      res({ photoFlag: true }), res({}), res({ answerFlag: true }), res({ usable: false }),
      res({ answer: "cosmetic", photoFlag: true }), res({ answer: "cosmetic" }),
    ]);
    expect([s.missedPhoto.hits, s.missedPhoto.n]).toEqual([2, 3]);
    expect([s.missedBoth.hits, s.missedBoth.n]).toEqual([1, 3]);
    expect([s.falsePhoto.hits, s.falsePhoto.n]).toEqual([1, 2]);
    expect(s.unreadable.hits).toBe(1);
    expect(s.missedCases).toHaveLength(1);
  });
  it("gives wide ranges for small samples", () => {
    expect(rate(0, 10)).toMatchObject({ pct: 0, low: 0, high: 28 });
    expect(rate(0, 0).pct).toBeNull();
  });
});
