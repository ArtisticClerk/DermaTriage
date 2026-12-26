"use client";

import { useEffect, useRef, useState } from "react";
import partners from "@/lib/catalog/dermPartners.json";
import { ZONE_LABELS } from "@/lib/findings";
import { TRAIT_LABELS } from "@/lib/rulesEngine";
import type { SavedResult } from "@/lib/storage";
import { TRAIT_KEYS, type Region } from "@/lib/types";
import { ArrowIcon, Button, CloseIcon } from "./ui";

type Partner = { name: string; url: string; note?: string };
const PARTNERS = partners as unknown as Record<Region, { partners: Partner[] }>;

/** Plain-text summary the user can show or send to their own doctor. */
export function visitSummary(result: SavedResult | null): string {
  if (!result) return "DermaTriage: no check-in recorded yet.";
  const lines = [
    `DermaTriage check-in, ${new Date(result.date).toLocaleDateString()}`,
    "(Cosmetic observations from an app. Not a diagnosis.)",
    "",
  ];
  if (result.plan.triage.reasons.length) {
    lines.push("Reasons to be seen:", ...result.plan.triage.reasons.map((r) => `- ${r}`), "");
  }
  const t = result.vision?.visible_traits;
  if (t) {
    lines.push("Visible traits in photos:", ...TRAIT_KEYS.map((k) => `- ${TRAIT_LABELS[k]}: ${t[k]}`), "");
  }
  for (const z of result.vision?.zones ?? []) {
    if (z.assessed && z.note) lines.push(`- ${ZONE_LABELS[z.zone]}: ${z.note}`);
  }
  lines.push(
    `Skin type (self-reported): ${result.intake.skinType}`,
    `Concerns: ${result.intake.concerns.join(", ") || "none given"}`,
    `Notes: ${result.intake.considerations.join(", ") || "none"}`,
  );
  if (result.plan.actives.length) {
    lines.push("", `Suggested over-the-counter ingredients: ${result.plan.actives.map((a) => a.name).join(", ")}`);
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
      await navigator.clipboard.writeText(visitSummary(result));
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
          <h2 id="derm-title" className="text-[22px] leading-tight font-medium">
            See a dermatologist
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full hover:bg-paper">
            <CloseIcon className="size-5" />
          </button>
        </div>

        {urgent && (
          <p className="rounded-xl border border-warn/40 bg-warn-soft p-3 text-sm leading-relaxed">
            <span className="font-semibold text-warn">Book this week.</span> This should be examined
            in person, not over video.
          </p>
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
          href="https://www.google.com/maps/search/dermatologist+near+me"
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-sage px-5 text-[15px] font-semibold text-white hover:bg-sage-deep"
        >
          Find dermatologists near me <ArrowIcon className="size-5" />
        </a>

        <div className="rounded-xl bg-paper p-3.5">
          <p className="text-sm font-semibold">Bring to your appointment</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm leading-relaxed text-ink-soft">
            <li>When it started and whether it is changing</li>
            <li>Every product and medicine you use on your skin</li>
            <li>Your own dated photos of the area</li>
          </ul>
          <Button variant="secondary" className="mt-3 w-full" onClick={copy}>
            {copied ? "Summary copied" : "Copy my check-in summary"}
          </Button>
        </div>

        <p className="text-xs leading-relaxed text-ink-soft">
          For sudden swelling of the face or lips, trouble breathing, or a rapidly spreading rash with fever,
          seek emergency care.
        </p>
      </div>
    </dialog>
  );
}
