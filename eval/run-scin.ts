/**
 * Accuracy test against SCIN (Google Research and Stanford Medicine).
 *
 *   npx tsx eval/run-scin.ts                 20 cases, stops at $1
 *   npx tsx eval/run-scin.ts --cases 200 --max-usd 10
 *   npx tsx eval/run-scin.ts --repeat 5      also re-reads 10 cases five times
 *   npx tsx eval/run-scin.ts --plan          shows the sample, spends nothing
 *
 * Finished cases are saved, so running again continues instead of paying twice.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { DEFAULT_MODEL, askClaude } from "../src/lib/claude";
import { actionFor } from "../src/lib/findings";
import type { RedFlag } from "../src/lib/types";
import { OUTPUT_SCHEMA, SYSTEM_PROMPT, containsDiagnosis, sanitizeVision } from "../src/lib/vision";
import { renderReport } from "./report";
import { loadKey, parseCsv, sampleOrder, score, selectCases, type Case, type Result } from "./scoring";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, "data");
const RESULTS = path.join(HERE, "results");
const BUCKET = "https://storage.googleapis.com/dx-scin-public-data/";
// Claude Sonnet 5.6, US dollars per million tokens. Update if you change the model.
const PRICE = { input: 2, output: 10 };

/** SCIN photos are close-ups, which the app's own photo check would refuse. */
const TEST_NOTE = [
  "Intake: not provided.",
  "Note for this request only: these are close-up photos of one area of the face, head or neck, not the usual front, left and right views.",
  "Do not mark them unusable because a view is missing or the whole face is not visible. Apply every other quality rule as normal.",
].join("\n");

function option(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const n = Number(process.argv[i + 1]);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`--${name} needs a number above zero.`);
  return n;
}

async function download(file: string, to: string): Promise<Buffer> {
  if (existsSync(to)) return readFileSync(to);
  const res = await fetch(BUCKET + file, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Could not download ${file} (${res.status}).`);
  const data = Buffer.from(await res.arrayBuffer());
  mkdirSync(path.dirname(to), { recursive: true });
  writeFileSync(to, data);
  return data;
}

/** Same preparation as the app: at most 1400 px, JPEG quality 85, metadata removed. */
async function loadImages(c: Case) {
  return Promise.all(
    c.images.map(async (p, i) => {
      const file = await download(p, path.join(DATA, "images", path.basename(p)));
      const jpeg = await sharp(file)
        .rotate()
        .resize(1400, 1400, { fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 85 })
        .toBuffer();
      return { label: `close-up ${i + 1}`, mediaType: "image/jpeg", base64: jpeg.toString("base64") };
    }),
  );
}

interface Reading extends Omit<Result, "answer" | "tone" | "labels" | "answerFlag"> {
  run: number;
}

async function readCase(apiKey: string, c: Case, run: number, model: string): Promise<Reading> {
  const { raw, usage } = await askClaude(apiKey, await loadImages(c), TEST_NOTE);
  const v = sanitizeVision(raw);
  const r = raw as Record<string, unknown>;
  return {
    id: c.id,
    run,
    model,
    usable: v.image_quality.usable,
    issues: v.image_quality.issues,
    // The app's own decision: would the photos alone send this person to a doctor?
    photoFlag:
      v.medical_escalation_flag || (v.medical_findings ?? []).some((f) => actionFor(f) !== "advise"),
    reason: [...(v.medical_findings ?? []).map((f) => `${f.sign} (${f.certainty})`), v.escalation_reason]
      .filter(Boolean)
      .join("; "),
    traits: v.visible_traits,
    namedCondition: containsDiagnosis(`${r.observational_summary ?? ""} ${r.escalation_reason ?? ""}`),
    costUsd: (usage.inputTokens * PRICE.input + usage.outputTokens * PRICE.output) / 1e6,
  };
}

async function main() {
  const want = Math.round(option("cases", 20));
  const maxUsd = option("max-usd", 1);
  const repeat = Math.round(option("repeat", 1));

  console.log("Loading SCIN's case list (first run downloads about 2 MB)...");
  const [cases, labels] = await Promise.all(
    ["scin_cases.csv", "scin_labels.csv"].map(async (f) =>
      parseCsv((await download(`dataset/${f}`, path.join(DATA, f))).toString("utf8")),
    ),
  );
  const key = loadKey(readFileSync(path.join(HERE, "referral-key.csv"), "utf8"));
  const picked = selectCases(cases, labels, key);
  const ordered = sampleOrder(picked.usable);
  const sample = ordered.slice(0, want);
  const count = (a: string) => picked.usable.filter((c) => c.answer === a).length;
  console.log(
    `${picked.labelled} labelled face, head and neck cases; ${picked.usable.length} have a clear answer (${count("refer")} refer, ${count("cosmetic")} cosmetic).`,
  );
  if (process.argv.includes("--plan")) {
    console.log("First 20 in the sample:");
    for (const c of ordered.slice(0, 20)) console.log(`  ${c.answer.padEnd(9)}${c.tone.padEnd(8)}${c.labels}`);
    console.log(`Conditions not in referral-key.csv, treated as unsure: ${picked.unlisted.join("; ")}`);
    return;
  }

  const envFile = path.join(HERE, "..", ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new Error("No API key found. Add ANTHROPIC_API_KEY=... to .env.local and run again.");
  const model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
  if (model !== DEFAULT_MODEL) console.log(`Costs are shown at ${DEFAULT_MODEL} prices, but you are using ${model}.`);

  // A changed prompt, schema or model starts a fresh results file.
  const version = createHash("sha256")
    .update(JSON.stringify([model, SYSTEM_PROMPT, OUTPUT_SCHEMA, TEST_NOTE]))
    .digest("hex")
    .slice(0, 8);
  mkdirSync(RESULTS, { recursive: true });
  const log = path.join(RESULTS, `readings-${version}.jsonl`);
  const readings: Reading[] = existsSync(log)
    ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Reading)
    : [];
  const done = new Set(readings.map((r) => `${r.id}|${r.run}`));

  const jobs = sample.map((c) => ({ c, run: 1 }));
  for (let run = 2; run <= repeat; run++) for (const c of sample.slice(0, 10)) jobs.push({ c, run });
  const todo = jobs.filter((j) => !done.has(`${j.c.id}|${j.run}`));
  console.log(`${jobs.length - todo.length} readings already done, ${todo.length} to go. Spending limit for this run: $${maxUsd}.`);

  let spent = 0;
  let finished = 0;
  let failedInARow = 0;
  let failed = 0;
  let stop = "";
  const worker = async () => {
    while (!stop) {
      const job = todo.shift();
      if (!job) return;
      try {
        const r = await readCase(apiKey, job.c, job.run, model);
        appendFileSync(log, JSON.stringify(r) + "\n");
        readings.push(r);
        spent += r.costUsd;
        finished++;
        failedInARow = 0;
        console.log(`  ${finished} done, $${spent.toFixed(3)} spent`);
        if (spent >= maxUsd) stop = `Reached the $${maxUsd} limit for this run.`;
      } catch (e) {
        failed++;
        console.error(`  Case ${job.c.id} failed: ${e instanceof Error ? e.message : e}`);
        if (++failedInARow >= 3) stop = "Three failures in a row, so the test stopped. See the messages above.";
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (stop) console.log(stop);

  // Answers come from the key as it is now, so editing the key re-scores for free.
  const byId = new Map(sample.map((c) => [c.id, c]));
  const results: Result[] = readings
    .filter((r) => r.run === 1 && byId.has(r.id))
    .map((r) => {
      const c = byId.get(r.id)!;
      const flags: RedFlag[] = c.flags;
      return { ...r, answer: c.answer, tone: c.tone, labels: c.labels, answerFlag: flags.length > 0 };
    });
  if (!results.length) {
    process.exitCode = 1;
    return;
  }
  const s = score(results);

  const runs = new Map<string, Reading[]>();
  for (const r of readings) if (byId.has(r.id)) runs.set(r.id, [...(runs.get(r.id) ?? []), r]);
  const repeated = [...runs.values()].filter((l) => l.length > 1);
  const steady = repeated.filter((l) =>
    l.every((r) => r.photoFlag === l[0].photoFlag && r.usable === l[0].usable),
  ).length;

  const reportFile = path.join(RESULTS, "scorecard.html");
  writeFileSync(
    reportFile,
    renderReport(s, { model, asked: sample.length, failed, steady, repeated: repeated.length }),
  );
  const cell = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const cols = ["id", "answer", "tone", "usable", "photoFlag", "answerFlag", "reason", "labels"] as const;
  writeFileSync(
    path.join(RESULTS, "cases.csv"),
    "\uFEFF" + [cols.join(","), ...results.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n"),
  );

  const show = (r: { hits: number; n: number; pct: number | null; low: number | null; high: number | null }) =>
    r.pct === null ? "no cases" : `${r.pct}% (${r.hits} of ${r.n}; likely ${r.low}% to ${r.high}%)`;
  console.log(`\nMissed referrals, photos alone:       ${show(s.missedPhoto)}`);
  console.log(`Missed referrals, photos and answers: ${show(s.missedBoth)}`);
  console.log(`False alarms, photos alone:           ${show(s.falsePhoto)}`);
  console.log(`Photos it could not read:             ${show(s.unreadable)}`);
  console.log(`Average cost per case:                $${(s.costUsd / s.total).toFixed(4)}`);
  console.log(`\nScorecard: ${reportFile}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
