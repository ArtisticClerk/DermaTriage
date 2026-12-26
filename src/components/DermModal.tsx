"use client";

import { useEffect, useRef, useState } from "react";
import partners from "@/lib/catalog/dermPartners.json";
import { ZONE_LABELS } from "@/lib/findings";
import { dateLocale, joinList, translator, type Lang } from "@/lib/i18n";
import { CONCERN_LABELS, TRAIT_LABELS } from "@/lib/rulesEngine";
import type { SavedResult } from "@/lib/storage";
import { TRAIT_KEYS, type Region } from "@/lib/types";
import { ArrowIcon, Button, CloseIcon } from "./ui";
import { useLang, useT } from "./i18n";

type Partner = { name: string; url: string; note?: string };
const PARTNERS = partners as unknown as Record<Region, { partners: Partner[] }>;

/** Plain-text summary the user can show or send to their own doctor. */
export function visitSummary(result: SavedResult | null, lang: Lang): string {
  const t = translator(lang);
  if (!result) return t("DermaTriage: no check-in recorded yet.");
  const { plan, vision, intake } = result;
  const line = (label: string, value: string) => `${t(label)}: ${value}`;
  const lines = [
    t("DermaTriage check-in, {0}", [new Date(result.date).toLocaleDateString(dateLocale(lang))]),
    t("(Cosmetic observations from an app. Not a diagnosis.)"),
    "",
  ];
  if (plan.triage.reasons.length) {
    lines.push(`${t("Reasons to be seen")}:`, ...plan.triage.reasons.map((r) => `- ${r}`), "");
  }
  const traits = vision?.visible_traits;
  if (traits) {
    lines.push(
      `${t("Visible traits in photos")}:`,
      ...TRAIT_KEYS.map((k) => `- ${t(TRAIT_LABELS[k])}: ${t(traits[k])}`),
      "",
    );
  }
  if ((vision?.lang ?? "en") === lang) {
    for (const z of vision?.zones ?? []) {
      if (z.assessed && z.note) lines.push(`- ${t(ZONE_LABELS[z.zone])}: ${z.note}`);
    }
  }
  lines.push(
    line("Skin type (self-reported)", t(intake.skinType)),
    line("Concerns", joinList(intake.concerns.map((c) => t(CONCERN_LABELS[c])), lang) || t("none given")),
    line("Notes", joinList(intake.considerations.map((c) => t(c)), lang) || t("none")),
  );
  if (plan.actives.length) {
    lines.push("", line("Suggested over-the-counter ingredients", joinList(plan.actives.map((a) => a.name), lang)));
  }
  return lines.join("\n");
}

export function DermModal({
  region,
  result,
  onClose,
}: {
  region: Region;
  result: SavedResult | null;
  onClose: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const list = PARTNERS[region]?.partners ?? [];
  const urgent = result?.plan.triage.urgent;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(visitSummary(result, lang));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="derm-title"
      className="m-auto mb-0 w-full max-w-md rounded-t-3xl bg-surface p-0 text-ink backdrop:bg-ink/40 sm:mb-auto sm:rounded-3xl"
    >
      <div className="space-y-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-3">
          <h2 id="derm-title" className="text-[22px] leading-tight font-medium">{t("See a dermatologist")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="grid size-10 place-items-center rounded-full hover:bg-paper">
            <CloseIcon className="size-5" />
          </button>
        </div>

        {urgent && (
          <p className="rounded-xl border border-warn/40 bg-warn-soft p-3 text-sm leading-relaxed">
            <span className="font-semibold text-warn">{t("Book this week.")}</span>{" "}{t("This should be examined in person, not over video.")}</p>
        )}

        {list.length > 0 && (
          <ul className="space-y-2">
            {list.map((p) => (
              <li key={p.url}>
                <a
                  href={p.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-xl border border-line p-3.5 hover:border-sage"
                >
                  <span>
                    <span className="block text-[15px] font-semibold">{p.name}</span>
                    {p.note && <span className="block text-[13px] text-ink-soft">{p.note}</span>}
                  </span>
                  <ArrowIcon className="size-5 text-sage" />
                </a>
              </li>
            ))}
          </ul>
        )}

        <a
          href={`https://www.google.com/maps/search/${encodeURIComponent(t("dermatologist near me"))}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-sage px-5 text-[15px] font-semibold text-white hover:bg-sage-deep"
        >{t("Find dermatologists near me")}{" "}<ArrowIcon className="size-5" />
        </a>

        <div className="rounded-xl bg-paper p-3.5">
          <p className="text-sm font-semibold">{t("Bring to your appointment")}</p>
          <ul className="mt-1.5 list-disc space-y-1 ps-5 text-sm leading-relaxed text-ink-soft">
            <li>{t("When it started and whether it is changing")}</li>
            <li>{t("Every product and medicine you use on your skin")}</li>
            <li>{t("Your own dated photos of the area")}</li>
          </ul>
          <Button variant="secondary" className="mt-3 w-full" onClick={copy}>
            {t(copied ? "Summary copied" : "Copy my check-in summary")}
          </Button>
        </div>

        <p className="text-xs leading-relaxed text-ink-soft">{t("For sudden swelling of the face or lips, trouble breathing, or a rapidly spreading rash with fever, seek emergency care.")}</p>
      </div>
    </dialog>
  );
}
