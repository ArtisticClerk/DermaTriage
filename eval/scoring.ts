/** Pure functions for the SCIN accuracy test: parsing, answer key, sampling and scoring. */
import type { RedFlag, VisibleTraits } from "../src/lib/types";

export type Answer = "refer" | "cosmetic";
export type Tone = "light" | "medium" | "dark" | "unknown";
export type Row = Record<string, string>;

export function parseCsv(text: string): Row[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const header = (rows.shift() ?? []).map((h) => h.replace(/^\uFEFF/, "").trim());
  return rows
    .filter((r) => r.some((f) => f !== ""))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

/** SCIN writes labels as a Python dict: {'Eczema': 0.6, "Crohn's": 0.4} */
export function parseWeights(label: string): [string, number][] {
  return [...label.matchAll(/(['"])(.*?)\1\s*:\s*([\d.]+)/g)].map((m) => [m[2], Number(m[3])]);
}

const norm = (s: string) => s.trim().toLowerCase();

export function loadKey(csv: string): Map<string, string> {
  return new Map(parseCsv(csv).map((r) => [norm(r.condition), norm(r.answer)]));
}

/** A case only gets an answer when at least 70% of the dermatologists' weight points one way. */
export const AGREEMENT = 0.7;
export function answerFor(weights: [string, number][], key: Map<string, string>): Answer | null {
  const sum = { refer: 0, cosmetic: 0 };
  let total = 0;
  for (const [name, w] of weights) {
    total += w;
    const a = key.get(norm(name));
    if (a === "refer" || a === "cosmetic") sum[a] += w;
  }
  if (!total) return null;
  if (sum.refer / total >= AGREEMENT) return "refer";
  if (sum.cosmetic / total >= AGREEMENT) return "cosmetic";
  return null;
}

/** Median of the dermatologists' Fitzpatrick estimates. */
export function toneFor(label: Row): Tone {
  const v = [1, 2, 3]
    .map((i) => /^FST([1-6])$/.exec(label[`dermatologist_fitzpatrick_skin_type_label_${i}`] ?? "")?.[1])
    .filter((x): x is string => Boolean(x))
    .map(Number)
    .sort((a, b) => a - b);
  if (!v.length) return "unknown";
  const m = v[Math.floor((v.length - 1) / 2)];
  return m <= 2 ? "light" : m <= 4 ? "medium" : "dark";
}

/** The safety-question answers this contributor would plausibly have ticked in the app. */
export function flagsFor(c: Row): RedFlag[] {
  const yes = (k: string) => c[`condition_symptoms_${k}`] === "YES";
  const flags: RedFlag[] = [];
  if (yes("itching")) flags.push("itching_flaking");
  if (yes("burning")) flags.push("burning");
  if (yes("increasing_size")) {
    if (c.related_category === "RASH") flags.push("spreading_rash");
    if (c.related_category === "GROWTH_OR_MOLE") flags.push("changing_mole");
  }
  return flags;
}

export interface Case {
  id: string;
  images: string[];
  answer: Answer;
  tone: Tone;
  flags: RedFlag[];
  labels: string;
}

export function selectCases(cases: Row[], labels: Row[], key: Map<string, string>) {
  const byId = new Map(labels.map((l) => [l.case_id, l]));
  const face = cases.filter(
    (c) =>
      c.body_parts_head_or_neck === "YES" &&
      c.body_parts_genitalia_or_groin !== "YES" &&
      c.body_parts_buttocks !== "YES",
  );
  const out: Case[] = [];
  let labelled = 0;
  const unlisted = new Set<string>();
  for (const c of face) {
    const l = byId.get(c.case_id);
    const weights = parseWeights(l?.weighted_skin_condition_label ?? "");
    if (!l || !weights.length) continue;
    labelled++;
    for (const [n] of weights) if (!key.has(norm(n))) unlisted.add(n);
    const answer = answerFor(weights, key);
    const images = [c.image_1_path, c.image_2_path, c.image_3_path].filter(Boolean);
    if (!answer || !images.length) continue;
    out.push({
      id: c.case_id,
      images,
      answer,
      tone: toneFor(l),
      flags: flagsFor(c),
      labels: weights.map(([n, w]) => `${n} ${Math.round(w * 100)}%`).join("; "),
    });
  }
  return { face: face.length, labelled, usable: out, unlisted: [...unlisted].sort() };
}

const hash = (s: string) => {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
};

/**
 * Fixed, repeatable order that rotates through answer and skin-tone groups, so
 * a small run is balanced and a larger run contains the smaller one.
 */
export function sampleOrder(cases: Case[]): Case[] {
  const groups = new Map<string, Case[]>();
  for (const c of [...cases].sort((a, b) => hash(a.id) - hash(b.id))) {
    const g = `${c.answer}|${c.tone}`;
    groups.set(g, [...(groups.get(g) ?? []), c]);
  }
  const lists = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, l]) => l);
  const out: Case[] = [];
  for (let i = 0; out.length < cases.length; i++) {
    for (const l of lists) if (l[i]) out.push(l[i]);
  }
  return out;
}

export interface Result {
  id: string;
  model: string;
  answer: Answer;
  tone: Tone;
  labels: string;
  /** False when the app would have asked for new photos. */
  usable: boolean;
  issues: string[];
  photoFlag: boolean;
  answerFlag: boolean;
  reason: string | null;
  traits: VisibleTraits | null;
  /** The model's own text named a condition; the app's filter catches these. */
  namedCondition: boolean;
  costUsd: number;
}

/** 95% Wilson interval: honest about small samples. */
export function rate(hits: number, n: number) {
  if (!n) return { hits, n, pct: null, low: null, high: null };
  const z = 1.96;
  const p = hits / n;
  const d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  const r = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 100);
  return { hits, n, pct: r(p), low: r(mid - half), high: r(mid + half) };
}
export type Rate = ReturnType<typeof rate>;

export function score(all: Result[]) {
  const refer = all.filter((r) => r.answer === "refer");
  const cosmetic = all.filter((r) => r.answer === "cosmetic");
  const read = (l: Result[]) => l.filter((r) => r.usable);
  const photo = (r: Result) => r.photoFlag;
  const either = (r: Result) => r.photoFlag || r.answerFlag;
  const of = (l: Result[], f: (r: Result) => boolean) => rate(l.filter(f).length, l.length);
  const missed = (f: (r: Result) => boolean) => (r: Result) => !f(r);
  return {
    total: all.length,
    // Unreadable photos are left out of the photo score, and reported separately.
    missedPhoto: of(read(refer), missed(photo)),
    // With answers, a red flag counts even when the photo was unreadable.
    missedBoth: of(refer.filter((r) => r.usable || r.answerFlag), missed(either)),
    falsePhoto: of(read(cosmetic), photo),
    falseBoth: of(cosmetic.filter((r) => r.usable || r.answerFlag), either),
    unreadable: of(all, (r) => !r.usable),
    namedCondition: of(all, (r) => r.namedCondition),
    byTone: (["light", "medium", "dark", "unknown"] as Tone[]).map((tone) => {
      const t = all.filter((r) => r.tone === tone);
      return {
        tone,
        missedPhoto: of(read(t).filter((r) => r.answer === "refer"), missed(photo)),
        unreadable: of(t, (r) => !r.usable),
      };
    }),
    missedCases: refer.filter((r) => (r.usable || r.answerFlag) && !either(r)),
    costUsd: all.reduce((s, r) => s + r.costUsd, 0),
  };
}
