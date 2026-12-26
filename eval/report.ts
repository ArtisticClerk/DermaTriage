import type { Rate, score } from "./scoring";

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const big = (r: Rate) => (r.pct === null ? "No cases" : `${r.pct}%`);
const small = (r: Rate) =>
  r.pct === null
    ? ""
    : `${r.hits} of ${r.n} cases. Likely range ${r.low}% to ${r.high}%.${r.n < 30 ? " <strong>Too few cases to rely on.</strong>" : ""}`;

/** A self-contained page with no photos in it. */
export function renderReport(
  s: ReturnType<typeof score>,
  meta: { model: string; asked: number; failed: number; steady: number; repeated: number },
): string {
  const tile = (title: string, r: Rate, note: string) =>
    `<section><h2>${title}</h2><p class="n">${big(r)}</p><p>${small(r)}</p><p class="q">${note}</p></section>`;
  const tones = { light: "Light (I to II)", medium: "Medium (III to IV)", dark: "Dark (V to VI)", unknown: "Not labelled" };
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DermaTriage accuracy scorecard</title><style>
body{margin:0;background:#f8f9fa;color:#1e293b;font:16px/1.55 system-ui,sans-serif}main{max-width:860px;margin:auto;padding:32px 20px}
h1{font:500 32px/1.2 Georgia,serif;margin:0 0 8px}h2{font-size:16px;margin:0}h3{font:500 22px Georgia,serif;margin:32px 0 8px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;margin-top:20px}
section{background:#fff;border:1px solid #e3e7ec;border-radius:14px;padding:16px}section p{margin:4px 0}.n{font:500 36px Georgia,serif;color:#496a56}
.q,.meta{color:#5b6878;font-size:14px}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;background:#fff}td,th{text-align:left;padding:9px 12px;border:1px solid #e3e7ec;vertical-align:top}
.warn{background:#fdf3e3;border:1px solid #e9c99b;border-radius:12px;padding:12px 16px}</style><main>
<h1>DermaTriage accuracy scorecard</h1>
<p class="meta">${s.total} of ${meta.asked} SCIN cases read by ${esc(meta.model)}. Cost $${s.costUsd.toFixed(2)}, or $${(s.costUsd / s.total).toFixed(4)} a case.${meta.failed ? ` ${meta.failed} readings failed.` : ""}</p>
<p class="warn"><strong>Provisional.</strong> The answer key (referral-key.csv) is a draft that no dermatologist has reviewed. SCIN's own labels are opinions from photos, not confirmed diagnoses.${s.total < 100 ? " This sample is also too small to judge accuracy: use it to check cost and spot obvious problems." : ""}</p>
<div class="grid">
${tile("Missed referrals, photos alone", s.missedPhoto, "Should see a doctor, but the photo reading did not flag it. Lower is better.")}
${tile("Missed referrals, photos and answers", s.missedBoth, "After also counting the itching, burning and growth each person reported. Lower is better.")}
${tile("False alarms, photos alone", s.falsePhoto, "Cosmetic issue, but flagged for a doctor. Lower is better.")}
${tile("False alarms, photos and answers", s.falseBoth, "The app also sends people to a doctor for reported itching or burning.")}
${tile("Photos it could not read", s.unreadable, "The app would have asked for new photos. Left out of the photo scores.")}
${tile("Named a condition", s.namedCondition, "The model used a diagnostic word. The app removes these before anyone sees them.")}
</div>
<h3>By skin tone</h3><div class="scroll"><table><tr><th>Skin tone</th><th>Missed referrals, photos alone</th><th>Photos it could not read</th></tr>
${s.byTone.map((t) => `<tr><td>${tones[t.tone]}</td><td>${big(t.missedPhoto)}<br><span class="q">${small(t.missedPhoto)}</span></td><td>${big(t.unreadable)}<br><span class="q">${small(t.unreadable)}</span></td></tr>`).join("")}
</table></div><p class="q">If the likely ranges overlap, the difference may be chance.</p>
<h3>Consistency</h3><p>${meta.repeated ? `${meta.steady} of ${meta.repeated} repeated cases got the same decision every time.` : "Not tested. Add --repeat 5 to read 10 cases five times each."}</p>
<h3>Missed cases to review</h3>${
    s.missedCases.length
      ? `<div class="scroll"><table><tr><th>SCIN case</th><th>Dermatologists' labels</th></tr>${s.missedCases.map((c) => `<tr><td>${esc(c.id)}</td><td>${esc(c.labels)}</td></tr>`).join("")}</table></div>`
      : "<p>None in this sample.</p>"
  }
<h3>What this does not show</h3><p>The oil, texture and tone ratings, the normal three-photo check-in, and performance on photos Claude has never seen. SCIN is public, so its photos may have been in Claude's training data.</p>
<p class="meta">Photos and labels: SCIN dataset, Google Research and Stanford Medicine, SCIN Data Use License. github.com/google-research-datasets/scin</p>
</main></html>`;
}
