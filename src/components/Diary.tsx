"use client";

import { useState } from "react";
import { dateLocale } from "@/lib/i18n";
import { summaryFromTraits } from "@/lib/vision";
import { TRAIT_LABELS, levelValue } from "@/lib/rulesEngine";
import { TRAIT_KEYS, type DiaryEntry, type TraitKey } from "@/lib/types";
import type { Tab } from "./App";
import { ArrowIcon, Button, Card, Chip, SectionTitle, TrashIcon } from "./ui";
import { useLang, useT } from "./i18n";

type Series = "overall" | TraitKey;



export function Diary({
  entries,
  go,
  onNote,
  onDelete,
}: {
  entries: DiaryEntry[];
  go: (t: Tab) => void;
  onNote: (id: string, note: string) => void;
  onDelete: (id: string) => void;
}) {
  const t = useT();
  const lang = useLang();
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString(dateLocale(lang), { day: "numeric", month: "short" });
  const summaryOf = (e: DiaryEntry) => {
    if (e.escalated) return t("Advised to see a dermatologist. Product suggestions paused.");
    if (e.traits && (e.lang ?? "en") !== lang) return summaryFromTraits(e.traits, lang);
    return t(e.summary);
  };
  const [series, setSeries] = useState<Series>("overall");
  const scans = entries.filter((e) => e.traits && e.index !== null);

  if (entries.length === 0) {
    return (
      <div className="pt-10 text-center">
        <h1 className="text-[26px] font-medium text-ink">{t("Your diary is empty")}</h1>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-ink-soft">{t("Each check-in is saved here on your device so you can see how your skin changes over weeks.")}</p>
        <Button className="mt-6" onClick={() => go("scan")}>{t("Start your check-in")}{" "}<ArrowIcon className="size-5" />
        </Button>
      </div>
    );
  }

  const points = scans.map((e) => ({
    label: fmt(e.date),
    value: series === "overall" ? e.index! : levelValue(e.traits![series]),
  }));
  const max = series === "overall" ? 100 : 3;
  const first = points[0]?.value;
  const last = points[points.length - 1]?.value;
  const delta = points.length >= 2 ? last - first : null;

  return (
    <div className="space-y-5">
      <h1 className="text-[28px] leading-tight font-medium text-ink">{t("Progress diary")}</h1>

      <Card>
        <SectionTitle hint={t("Lower is calmer")}>{t("Trend")}</SectionTitle>
        <div className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1">
          <Chip selected={series === "overall"} onClick={() => setSeries("overall")}>{t("Overall")}</Chip>
          {TRAIT_KEYS.map((k) => (
            <span key={k} className="shrink-0">
              <Chip selected={series === k} onClick={() => setSeries(k)}>
                {t(TRAIT_LABELS[k])}
              </Chip>
            </span>
          ))}
        </div>
        {points.length >= 2 ? (
          <>
            <TrendChart points={points} max={max} levels={series !== "overall"} />
            <p className="mt-2 text-sm text-ink">
              {delta === 0
                ? t("No change since your first photo check-in.")
                : t(
                    delta! < 0
                      ? "Calmer than your first photo check-in."
                      : "More visible than your first photo check-in.",
                  )}
              {delta !== 0 && series === "overall" && ` ${t("Change: {0} points.", [Math.abs(delta!)])}`}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">{t("Lighting changes readings. Take photos in the same spot and light each time. Most ingredients need 8 to 12 weeks to show.")}</p>
          </>
        ) : (
          <p className="rounded-xl bg-paper p-4 text-sm leading-relaxed text-ink-soft">
            {t(
              points.length === 1
                ? "One photo check-in recorded. Add another in two to four weeks to see a trend."
                : "The trend uses photo check-ins. Complete one with photos to begin.",
            )}
          </p>
        )}
      </Card>

      <section>
        <SectionTitle hint={t("{0} saved on this device", [entries.length])}>{t("Check-ins")}</SectionTitle>
        <ul className="space-y-3">
          {[...entries].reverse().map((e) => (
            <li key={e.id} className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[15px] font-semibold text-ink">
                    {new Date(e.date).toLocaleDateString(dateLocale(lang), {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </p>
                  <p className="text-[13px] text-ink-soft">
                    {t(e.mode === "photo+intake" ? "Photos and answers" : "Answers only")}
                    {e.index !== null && ` · ${t("Index {0}", [e.index])}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(e.id)}
                  aria-label={t("Delete check-in from {0}", [fmt(e.date)])}
                  className="grid size-10 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-paper hover:text-ink"
                >
                  <TrashIcon className="size-5" />
                </button>
              </div>
              <p className={`mt-2 text-sm leading-relaxed ${e.escalated ? "font-medium text-warn" : "text-ink"}`}>
                {summaryOf(e)}
              </p>
              <label className="mt-3 block">
                <span className="sr-only">{t("Note for {0}", [fmt(e.date)])}</span>
                <textarea
                  defaultValue={e.note}
                  onBlur={(ev) => ev.target.value !== e.note && onNote(e.id, ev.target.value.slice(0, 500))}
                  rows={2}
                  maxLength={500}
                  placeholder={t("Add a note: new product, travel, sleep, stress…")}
                  className="w-full resize-none rounded-xl border border-line bg-paper p-3 text-sm text-ink placeholder:text-ink-soft/80"
                />
              </label>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function TrendChart({
  points,
  max,
  levels,
}: {
  points: { label: string; value: number }[];
  max: number;
  levels: boolean;
}) {
  const t = useT();
  const W = 320;
  const H = 150;
  const pad = { l: 34, r: 10, t: 10, b: 24 };
  const x = (i: number) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1).toFixed(1)},${y(0)} L${x(0)},${y(0)} Z`;
  const ticks = levels
    ? [
        { v: 0, t: t("None") },
        { v: 1, t: t("Low") },
        { v: 2, t: t("Mod") },
        { v: 3, t: t("High") },
      ]
    : [0, 50, 100].map((v) => ({ v, t: String(v) }));
  const labelIdx = points.length <= 4 ? points.map((_, i) => i) : [0, points.length - 1];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full"
      style={{ direction: "ltr" }}
      role="img"
      aria-label={t("Trend across {0} check-ins, from {1} to {2}", [
        points.length,
        points[0].value,
        points[points.length - 1].value,
      ])}
    >
      {ticks.map((tick) => (
        <g key={tick.v}>
          <line x1={pad.l} x2={W - pad.r} y1={y(tick.v)} y2={y(tick.v)} stroke="var(--color-line)" strokeWidth="1" />
          <text x={pad.l - 6} y={y(tick.v) + 3.5} textAnchor="end" fontSize="10" fill="var(--color-ink-soft)">
            {tick.t}
          </text>
        </g>
      ))}
      <path d={area} fill="var(--color-sage)" opacity="0.1" />
      <path d={line} fill="none" stroke="var(--color-sage)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.value)} r="3.6" fill="var(--color-surface)" stroke="var(--color-sage)" strokeWidth="2" />
      ))}
      {labelIdx.map((i) => (
        <text
          key={i}
          x={x(i)}
          y={H - 6}
          fontSize="10"
          fill="var(--color-ink-soft)"
          textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
        >
          {points[i].label}
        </text>
      ))}
    </svg>
  );
}
