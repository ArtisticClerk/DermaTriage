"use client";

import { useRef, useState } from "react";
import { prepareImage } from "@/lib/image";
import { RED_FLAG_LABELS, buildPlan } from "@/lib/rulesEngine";
import type { SavedResult } from "@/lib/storage";
import {
  RED_FLAGS,
  type AnalyzeRequest,
  type AnalyzeResponse,
  type ApiError,
  type Climate,
  type Concern,
  type Consideration,
  type Intake,
  type RedFlag,
  type Region,
  type SkinType,
} from "@/lib/types";
import { Button, CameraIcon, CheckIcon, Option, TrashIcon, WarnNote, cx } from "./ui";
import { useLang, useT } from "./i18n";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

type View = "front" | "left" | "right";
const VIEWS: { id: View; title: string; tip: string }[] = [
  { id: "front", title: "Front", tip: "Face the camera straight on" },
  { id: "left", title: "Left side", tip: "Turn so your left cheek faces the camera" },
  { id: "right", title: "Right side", tip: "Turn so your right cheek faces the camera" },
];

const SKIN: { id: SkinType; title: string; detail: string }[] = [
  { id: "oily", title: "Oily", detail: "Shiny by midday, all over" },
  { id: "dry", title: "Dry", detail: "Feels tight or rough after washing" },
  { id: "combination", title: "Combination", detail: "Oily forehead and nose, drier cheeks" },
  { id: "normal", title: "Balanced", detail: "Rarely oily or tight" },
  { id: "unsure", title: "Not sure", detail: "We will lean on your photos" },
];

const CONCERN_OPTS: { id: Concern; title: string }[] = [
  { id: "blemishes", title: "Spots and blemishes" },
  { id: "uneven_tone", title: "Dark marks or uneven tone" },
  { id: "oiliness", title: "Shine and visible pores" },
  { id: "dryness", title: "Dryness or tightness" },
  { id: "texture", title: "Rough texture or fine lines" },
  { id: "redness", title: "Redness or easily irritated skin" },
];

const CLIMATE_OPTS: { id: Climate; title: string; detail: string }[] = [
  { id: "hot_humid", title: "Hot and humid", detail: "Mumbai, Singapore, Jeddah coast" },
  { id: "hot_dry", title: "Hot and dry", detail: "Riyadh, Dubai inland, Delhi summer" },
  { id: "temperate", title: "Mild", detail: "Moderate temperature and humidity" },
  { id: "cold_dry", title: "Cold or dry air", detail: "Winters, or air conditioning all day" },
];

const CONSIDER_OPTS: { id: Consideration; title: string; detail?: string }[] = [
  { id: "sensitive", title: "My skin reacts easily to new products" },
  { id: "pregnancy", title: "Pregnant, breastfeeding or trying to conceive" },
  { id: "new_to_actives", title: "New to acids and retinoids" },
  { id: "prescription", title: "Using a prescription skin treatment" },
];

const toggle = <T,>(list: T[], item: T, max = Infinity): T[] =>
  list.includes(item) ? list.filter((x) => x !== item) : list.length >= max ? list : [...list, item];

const STEP_COUNT = 6; // 5 questions + photos

export function ScanWizard({
  region,
  onResult,
  onCancel,
}: {
  region: Region;
  onResult: (r: SavedResult) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const [step, setStep] = useState(0);
  const [redFlags, setRedFlags] = useState<RedFlag[]>([]);
  const [noFlags, setNoFlags] = useState(false);
  const [skinType, setSkinType] = useState<SkinType | null>(null);
  const [concerns, setConcerns] = useState<Concern[]>([]);
  const [climate, setClimate] = useState<Climate | null>(null);
  const [considerations, setConsiderations] = useState<Consideration[]>([]);
  const [photos, setPhotos] = useState<Partial<Record<View, string>>>({});
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; offerIntakeOnly?: boolean } | null>(null);
  const [retake, setRetake] = useState<string[] | null>(null);
  const inputs = useRef<Partial<Record<View, HTMLInputElement | null>>>({});

  const intake = (): Intake => ({
    skinType: skinType ?? "unsure",
    concerns,
    climate: climate ?? "temperate",
    considerations,
    redFlags,
  });

  const finish = (r: Omit<SavedResult, "date" | "intake">) => {
    setPhotos({}); // photos are discarded the moment a result exists
    onResult({ date: new Date().toISOString(), intake: intake(), ...r });
  };

  const intakeOnly = () => finish({ vision: null, plan: buildPlan(intake(), null, region, undefined, lang) });

  const next = () => {
    setError(null);
    // Red flags end the flow here: no photos are requested or sent, and
    // cosmetic recommendations are paused.
    if (step === 0 && redFlags.length > 0) return intakeOnly();
    setStep((s) => s + 1);
  };

  const addPhoto = async (view: View, file: File | undefined) => {
    if (!file) return;
    setError(null);
    setRetake(null);
    try {
      const dataUrl = await prepareImage(file);
      setPhotos((p) => ({ ...p, [view]: dataUrl }));
    } catch (e) {
      setError({ message: e instanceof Error ? e.message : "That photo could not be read." });
    }
  };

  const analyse = async () => {
    setBusy(true);
    setError(null);
    setRetake(null);
    try {
      const body: AnalyzeRequest = {
        consent: true,
        intake: intake(),
        region,
        lang,
        images: VIEWS.map((v) => ({ view: v.id, dataUrl: photos[v.id]! })),
      };
      const res = await fetch(`${API_BASE}/api/analyze`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as AnalyzeResponse | ApiError;
      if (!res.ok || "error" in data) {
        const err = "error" in data ? data.error : { code: "unknown", message: "Something went wrong." };
        setError({
          message: err.message,
          offerIntakeOnly: ["not_configured", "upstream_declined", "upstream_error", "upstream_busy", "timeout"].includes(
            err.code,
          ),
        });
        return;
      }
      if (!data.plan) {
        setRetake(data.vision.image_quality.issues);
        return;
      }
      finish({ vision: data.vision, plan: data.plan, mock: data.mock });
    } catch {
      setError({
        message: "We could not reach the analysis service. Check your connection and try again.",
        offerIntakeOnly: true,
      });
    } finally {
      setBusy(false);
    }
  };

  // An untranslated server message falls back to a general line in Arabic.
  const errorText = (m: string) =>
    lang === "ar" && t(m) === m ? t("Something went wrong. Please try again.") : t(m);

  const allPhotos = VIEWS.every((v) => photos[v.id]);
  const canNext = [
    noFlags || redFlags.length > 0,
    skinType !== null,
    concerns.length > 0,
    climate !== null,
    true,
  ][step];

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center justify-between text-xs font-medium text-ink-soft">
          <span>{t("Step {0} of {1}", [step + 1, STEP_COUNT])}</span>
          <button type="button" onClick={onCancel} className="min-h-8 px-1 underline-offset-2 hover:underline">{t("Cancel")}</button>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
          <div
            className="h-full rounded-full bg-sage transition-[width]"
            style={{ width: `${((step + 1) / STEP_COUNT) * 100}%` }}
          />
        </div>
      </div>

      {step === 0 && (
        <Question
          title={t("First, a safety check")}
          hint={t("Are you experiencing any of these right now? Select all that apply.")}
        >
          {RED_FLAGS.map((f) => (
            <Option
              key={f}
              multi
              tone="warn"
              title={RED_FLAG_LABELS[f]}
              selected={redFlags.includes(f)}
              onClick={() => {
                setRedFlags((l) => toggle(l, f));
                setNoFlags(false);
              }}
            />
          ))}
          <Option
            multi
            title={t("None of these")}
            selected={noFlags}
            onClick={() => {
              setNoFlags((v) => !v);
              setRedFlags([]);
            }}
          />
          {redFlags.length > 0 && (
            <WarnNote title={t("These are best seen by a dermatologist")}>{t("We will pause product suggestions and show you how to get seen. No photos needed.")}</WarnNote>
          )}
        </Question>
      )}

      {step === 1 && (
        <Question title={t("How would you describe your skin?")}>
          {SKIN.map((o) => (
            <Option key={o.id} {...o} selected={skinType === o.id} onClick={() => setSkinType(o.id)} />
          ))}
        </Question>
      )}

      {step === 2 && (
        <Question title={t("What would you most like to improve?")} hint={t("Choose up to three.")}>
          {CONCERN_OPTS.map((o) => (
            <Option
              key={o.id}
              multi
              title={o.title}
              selected={concerns.includes(o.id)}
              onClick={() => setConcerns((l) => toggle(l, o.id, 3))}
            />
          ))}
        </Question>
      )}

      {step === 3 && (
        <Question title={t("What is the weather like where you live?")}>
          {CLIMATE_OPTS.map((o) => (
            <Option key={o.id} {...o} selected={climate === o.id} onClick={() => setClimate(o.id)} />
          ))}
        </Question>
      )}

      {step === 4 && (
        <Question
          title={t("Anything we should work around?")}
          hint={t("Select all that apply, or continue if none do. These change which ingredients are safe to suggest.")}
        >
          {CONSIDER_OPTS.map((o) => (
            <Option
              key={o.id}
              multi
              title={o.title}
              selected={considerations.includes(o.id)}
              onClick={() => setConsiderations((l) => toggle(l, o.id))}
            />
          ))}
        </Question>
      )}

      {step === 5 && (
        <Question
          title={t("Three photos of your face")}
          hint={t("Bare skin, no filter, facing a window or bright even light. Hold the phone at arm's length.")}
        >
          <div className="grid grid-cols-3 gap-2.5">
            {VIEWS.map((v) => (
              <div key={v.id}>
                <button
                  type="button"
                  onClick={() => inputs.current[v.id]?.click()}
                  aria-label={`${t(photos[v.id] ? "Retake photo" : "Add photo")}: ${t(v.title)}. ${t(v.tip)}`}
                  className={cx(
                    "relative grid aspect-[3/4] w-full place-items-center overflow-hidden rounded-xl border bg-surface",
                    photos[v.id] ? "border-sage" : "border-dashed border-ink-soft/40 hover:border-sage",
                  )}
                >
                  {photos[v.id] ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photos[v.id]} alt="" className="size-full object-cover" />
                      <span className="absolute top-1.5 end-1.5 grid size-6 place-items-center rounded-full bg-sage">
                        <CheckIcon className="size-3.5 text-white" />
                      </span>
                    </>
                  ) : (
                    <CameraIcon className="size-7 text-ink-soft" />
                  )}
                </button>
                <input
                  ref={(el) => {
                    inputs.current[v.id] = el;
                  }}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/*"
                  className="sr-only"
                  tabIndex={-1}
                  onChange={(e) => {
                    void addPhoto(v.id, e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <p className="mt-1.5 text-center text-[13px] font-medium text-ink">{t(v.title)}</p>
              </div>
            ))}
          </div>

          {Object.keys(photos).length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPhotos({});
                setConsent(false);
                setRetake(null);
              }}
              className="flex min-h-10 items-center gap-2 text-sm font-medium text-ink-soft hover:text-ink"
            >
              <TrashIcon className="size-4" />{t("Delete these photos")}</button>
          )}

          {retake && (
            <WarnNote title={t("Please retake your photos")}>
              <ul className="list-disc ps-4">
                {retake.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </WarnNote>
          )}

          <label className="flex cursor-pointer gap-3 rounded-xl border border-line bg-surface p-3.5 text-sm leading-relaxed text-ink">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 size-5 shrink-0 accent-sage"
            />
            <span>{t("I agree to send these three photos to Anthropic's Claude vision service for a one-time assessment of visible skin traits. DermaTriage does not keep them. Anthropic may keep a copy for up to 30 days, or longer if the law or its safety rules require it.")}</span>
          </label>
        </Question>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-line bg-surface p-3.5 text-sm text-ink">
          <p>{errorText(error.message)}</p>
          {error.offerIntakeOnly && (
            <Button variant="ghost" className="mt-1 -ms-3 min-h-10" onClick={intakeOnly}>{t("Continue with my answers only")}</Button>
          )}
        </div>
      )}

      <div className="flex gap-2.5">
        {step > 0 && (
          <Button variant="secondary" disabled={busy} onClick={() => setStep((s) => s - 1)}>{t("Back")}</Button>
        )}
        {step < 5 ? (
          <Button className="flex-1" disabled={!canNext} onClick={next}>
            {t(step === 0 && redFlags.length > 0 ? "See what to do next" : "Continue")}
          </Button>
        ) : (
          <Button className="flex-1" disabled={!allPhotos || !consent || busy} onClick={analyse}>
            {t(busy ? "Reading your photos…" : "Analyse my skin")}
          </Button>
        )}
      </div>

      {step === 5 && !busy && (
        <button
          type="button"
          onClick={intakeOnly}
          className="mx-auto block min-h-10 text-sm font-medium text-ink-soft underline underline-offset-4 hover:text-ink"
        >{t("Skip photos and use my answers only")}</button>
      )}
    </div>
  );
}

function Question({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="space-y-2.5">
      <legend className="mb-3">
        <h1 className="text-[26px] leading-tight font-medium text-ink">{title}</h1>
        {hint && <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{hint}</p>}
      </legend>
      {children}
    </fieldset>
  );
}
