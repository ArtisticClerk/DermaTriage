"use client";

import { useState } from "react";
import { INGREDIENT_LABELS } from "@/lib/clashes";
import { TRAIT_LABELS, levelValue } from "@/lib/rulesEngine";
import type { SavedResult } from "@/lib/storage";
import { TRAIT_KEYS, type Region, type RoutineStep, type VisibleTraits } from "@/lib/types";
import type { Tab } from "./App";
import { dateLocale, joinList, type Lang } from "@/lib/i18n";
import { summaryFromTraits } from "@/lib/vision";
import { ClashChecker } from "./ClashChecker";
import { FaceMap } from "./FaceMap";
import { RegionSelect } from "./Home";
import { ArrowIcon, Button, Card, CheckIcon, MoonIcon, SectionTitle, SunIcon, WarnNote, cx } from "./ui";
import { useLang, useT } from "./i18n";

const fmtDate = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleDateString(dateLocale(lang), { day: "numeric", month: "short", year: "numeric" });

export function Results({
  result,
  region,
  setRegion,
  go,
  openDerm,
}: {
  result: SavedResult | null;
  region: Region;
  setRegion: (r: Region) => void;
  go: (t: Tab) => void;
  openDerm: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const [slot, setSlot] = useState<"am" | "pm">("am");

  if (!result) {
    return (
      <div className="pt-10 text-center">
        <h1 className="text-[26px] font-medium text-ink">{t("No routine yet")}</h1>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-ink-soft">{t("Complete a check-in and your routine, clash checks and product guide will appear here.")}</p>
        <Button className="mt-6" onClick={() => go("scan")}>{t("Start your check-in")}{" "}<ArrowIcon className="size-5" />
        </Button>
      </div>
    );
  }

  const { plan, vision } = result;
  const { triage } = plan;
  const zones = vision?.zones ?? [];
  const sameLang = (vision?.lang ?? "en") === lang;
  const photoCard = vision?.visible_traits && (
    <Card>
      <SectionTitle hint={t(triage.escalate ? "From your photos" : "Stage 2")}>{t("Your face, area by area")}</SectionTitle>
      {!triage.escalate && (
        <p className="mb-4 text-[15px] leading-relaxed text-ink">{sameLang ? vision.observational_summary : summaryFromTraits(vision.visible_traits, lang)}</p>
      )}
      {zones.length > 0 && (
        <>
          <p className="mb-2 text-sm text-ink-soft">{t("Tap an area to see what the photos show there.")}</p>
          <FaceMap key={result.date} zones={zones} findings={vision.medical_findings ?? []} showNotes={sameLang} />
          <p className="mt-5 mb-3 text-sm font-semibold text-ink">{t("Whole face")}</p>
        </>
      )}
      <TraitMeter traits={vision.visible_traits} />
    </Card>
  );

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium text-ink-soft">
          {fmtDate(result.date, lang)} · {t(plan.mode === "photo+intake" ? "Photos and answers" : "Answers only")}
          {result.mock && ` · ${t("Demo data")}`}
        </p>
        <h1 className="mt-1 text-[28px] leading-tight font-medium text-ink">
          {t(triage.escalate ? "Please see a dermatologist" : "Your skin today")}
        </h1>
      </div>

      {result.mock && (
        <p className="rounded-xl border border-dashed border-line p-3 text-xs text-ink-soft">{t("Demo mode is on: these trait ratings are sample values, not a reading of your photos.")}</p>
      )}

      {triage.escalate ? (
        <>
          <div role="alert" className="rounded-2xl border border-warn/40 bg-warn-soft p-4">
            <p className="text-[15px] font-semibold text-warn">{t("Product suggestions are paused")}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink">
              {t(
                triage.urgent
                  ? "This should be checked by a doctor promptly. Please book an appointment this week."
                  : "This is best assessed in person. A dermatologist can tell you what is going on and treat it properly. It may turn out to be minor.",
              )}
            </p>
            <ul className="mt-3 list-disc space-y-1 ps-5 text-sm text-ink">
              {triage.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <Button variant="warn" className="mt-4 w-full" onClick={openDerm}>{t("Find a dermatologist")}</Button>
          </div>
          {photoCard}
          <Card>
            <SectionTitle>{t("Until you are seen")}</SectionTitle>
            <ul className="list-disc space-y-1.5 ps-5 text-sm leading-relaxed text-ink">
              <li>{t("Keep to a gentle cleanser, a plain moisturiser and sunscreen.")}</li>
              <li>{t("Pause acids, retinoids, scrubs and any new products.")}</li>
              <li>{t("Avoid picking or squeezing.")}</li>
              <li>{t("Take dated photos of the area to show your doctor.")}</li>
            </ul>
          </Card>
        </>
      ) : (
        <>
          {(vision?.medical_findings || triage.softNotes.length > 0) && (
            <Card className="space-y-3">
              <SectionTitle hint={t("Stage 1")}>{t("Medical check")}</SectionTitle>
              {triage.softNotes.length > 0 ? (
                triage.softNotes.map((n) => <WarnNote key={n}>{n}</WarnNote>)
              ) : (
                <p className="flex gap-2.5 text-sm leading-relaxed text-ink">
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-sage" />{t("We did not spot warning signs in your photos. Photos can miss things, so see a doctor about anything painful, spreading, changing or not healing.")}</p>
              )}
            </Card>
          )}

          {photoCard}

          {plan.focus.length > 0 && (
            <Card>
              <SectionTitle>{t("Focus areas")}</SectionTitle>
              <ul className="space-y-2.5">
                {plan.focus.map((f, i) => (
                  <li key={f.concern} className="flex items-baseline gap-3">
                    <span className="display text-xl text-sage">{i + 1}</span>
                    <div>
                      <p className="text-[15px] font-semibold text-ink">{f.label}</p>
                      <p className="text-[13px] text-ink-soft">{t("Based on {0}", [joinList(f.sources, lang)])}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {plan.actives.length > 0 && (
            <Card>
              <SectionTitle>{t("Ingredients to look for")}</SectionTitle>
              <ul className="divide-y divide-line">
                {plan.actives.map((a) => (
                  <li key={a.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-[15px] font-semibold text-ink">{a.name}</p>
                      <span className="shrink-0 rounded-full bg-sage-soft px-2 py-0.5 text-[11px] font-semibold text-sage-deep uppercase">
                        {t(a.supportive ? "Support" : a.slot === "am" ? "AM" : "PM")}
                      </span>
                    </div>
                    <p className="text-[13px] text-ink-soft">{a.strength}</p>
                    <p className="mt-1 text-sm leading-relaxed text-ink">{a.why}</p>
                    {a.where && (
                      <p className="mt-1 text-[13px] text-ink-soft">{t("Focus on your {0}. Keep it away from your eyes.", [a.where])}</p>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {plan.cautions.map((c) => (
            <WarnNote key={c}>{c}</WarnNote>
          ))}

          {plan.routine && (
            <Card>
              <SectionTitle>{t("Your routine")}</SectionTitle>
              <div role="tablist" className="mb-4 grid grid-cols-2 rounded-full bg-paper p-1">
                {(["am", "pm"] as const).map((s) => (
                  <button
                    key={s}
                    role="tab"
                    type="button"
                    aria-selected={slot === s}
                    onClick={() => setSlot(s)}
                    className={cx(
                      "flex min-h-10 items-center justify-center gap-2 rounded-full text-sm font-semibold",
                      slot === s ? "bg-surface text-ink shadow-sm" : "text-ink-soft",
                    )}
                  >
                    {s === "am" ? <SunIcon className="size-4" /> : <MoonIcon className="size-4" />}
                    {t(s === "am" ? "Morning" : "Evening")}
                  </button>
                ))}
              </div>
              <ol className="space-y-3.5">
                {plan.routine[slot].map((step) => (
                  <Step key={step.order} step={step} />
                ))}
              </ol>

              {plan.routine.week.some((n) => n.kind !== "recovery") && (
                <div className="mt-5 border-t border-line pt-4">
                  <p className="mb-2 text-sm font-semibold text-ink">{t("Evening treatment by night")}</p>
                  <ul className="grid grid-cols-7 gap-1 text-center">
                    {plan.routine.week.map((n) => (
                      <li key={n.day} title={n.focus}>
                        <span className="block text-[11px] text-ink-soft">{n.day}</span>
                        <span
                          className={cx(
                            "mt-1 grid h-9 place-items-center rounded-lg text-[10px] leading-tight font-semibold",
                            n.kind === "recovery" ? "bg-paper text-ink-soft" : "bg-sage text-white",
                          )}
                        >
                          {t(NIGHT_LABEL[n.ingredient ?? ""] ?? "Rest")}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs leading-relaxed text-ink-soft">{t("Rest nights are cleanse and moisturise only. They are what make the treatment nights tolerable.")}</p>
                </div>
              )}
            </Card>
          )}

          {plan.clashNotes.length > 0 && (
            <Card>
              <SectionTitle>{t("How this routine avoids clashes")}</SectionTitle>
              <ul className="space-y-2.5">
                {plan.clashNotes.map((c) => (
                  <li key={c.title} className="text-sm leading-relaxed text-ink">
                    <span className="font-semibold">{t("{0} and {1}:", [t(INGREDIENT_LABELS[c.a]).split(" (")[0], t(INGREDIENT_LABELS[c.b]).split(" (")[0]])}</span>{" "}
                    {c.advice}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <ClashChecker preset={plan.actives.map((a) => a.id)} />

          {plan.products.length > 0 && (
            <Card className="space-y-4">
              <SectionTitle hint={t("Brand-neutral")}>{t("What to shop for")}</SectionTitle>
              <RegionSelect region={region} setRegion={setRegion} />
              <ul className="space-y-3">
                {plan.products.map((p) => (
                  <li key={p.key} className="rounded-xl border border-line p-3.5">
                    <p className="text-[15px] font-semibold text-ink">{p.title}</p>
                    <p className="mt-1 text-sm leading-relaxed text-ink">
                      <span className="text-ink-soft">{t("Look for:")}</span>{" "}
                      {p.lookFor}
                    </p>
                    {p.skip && (
                      <p className="text-sm leading-relaxed text-ink">
                        <span className="text-ink-soft">{t("Skip:")}</span>{" "}
                        {p.skip}
                      </p>
                    )}
                    {p.regionNote && <p className="mt-1 text-[13px] text-ink-soft">{p.regionNote}</p>}
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="mt-2 inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-sage hover:text-sage-deep"
                    >{t("Search {0}", [p.retailer])}{" "}<ArrowIcon className="size-4" />
                    </a>
                  </li>
                ))}
              </ul>
              <p className="text-xs leading-relaxed text-ink-soft">{t("Links open a shop search, not a specific product. Suggestions are chosen by formulation and are never influenced by commission.")}</p>
            </Card>
          )}

          <Card>
            <SectionTitle>{t("Want a professional opinion?")}</SectionTitle>
            <p className="text-sm leading-relaxed text-ink-soft">{t("If something is painful, spreading or not improving after 8 to 12 weeks, a dermatologist is the right next step.")}</p>
            <Button variant="secondary" className="mt-3 w-full" onClick={openDerm}>{t("Find a dermatologist")}</Button>
          </Card>
        </>
      )}

      <div className="flex gap-2.5">
        <Button variant="secondary" className="flex-1" onClick={() => go("diary")}>{t("Open diary")}</Button>
        <Button variant="ghost" className="flex-1" onClick={() => go("scan")}>{t("New check-in")}</Button>
      </div>

      <p className="text-xs leading-relaxed text-ink-soft">{t("These are cosmetic observations, not a diagnosis. Patch-test new products and stop if skin stings, swells or peels.")}</p>
    </div>
  );
}

const NIGHT_LABEL: Record<string, string> = {
  retinoid: "Retin.",
  salicylic_acid: "BHA",
  aha: "AHA",
  azelaic_acid: "Azelaic",
};

function Step({ step }: { step: RoutineStep }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-sage-soft text-[13px] font-semibold text-sage-deep">
        {step.order}
      </span>
      <div>
        <p className="text-[15px] font-semibold text-ink">
          {step.label}
          {step.cadence && <span className="ms-2 text-xs font-medium text-ink-soft">{step.cadence}</span>}
        </p>
        <p className="text-sm leading-relaxed text-ink-soft">{step.detail}</p>
      </div>
    </li>
  );
}

export function TraitMeter({ traits }: { traits: VisibleTraits }) {
  const t = useT();
  return (
    <ul className="space-y-2.5">
      {TRAIT_KEYS.map((k) => {
        const v = levelValue(traits[k]);
        return (
          <li key={k} className="grid grid-cols-[7.5rem_1fr_4.5rem] items-center gap-3 text-sm">
            <span className="text-ink">{t(TRAIT_LABELS[k])}</span>
            <span className="grid grid-cols-3 gap-1" aria-hidden>
              {[1, 2, 3].map((i) => (
                <span key={i} className={cx("h-2 rounded-full", i <= v ? "bg-sage" : "bg-line")} />
              ))}
            </span>
            <span className="text-end text-[13px] text-ink-soft capitalize">{t(traits[k])}</span>
          </li>
        );
      })}
    </ul>
  );
}
