"use client";

import { useState } from "react";
import { SIGNS, ZONE_LABELS, zoneScore, zoneTraits } from "@/lib/findings";
import { TRAIT_LABELS } from "@/lib/rulesEngine";
import type { MedicalFinding, Zone, ZoneReading } from "@/lib/types";
import { cx } from "./ui";
import { useT } from "./i18n";

/** Drawn like a mirror: the person's left is on the left of the picture. */
const SHAPES: Record<Zone, string> = {
  forehead: "M62 82 C66 46 92 26 120 26 C148 26 174 46 178 82 C160 74 140 71 120 71 C100 71 80 74 62 82 Z",
  eye_area:
    "M58 90 C76 81 96 78 120 78 C144 78 164 81 182 90 C184 101 184 111 182 121 C166 129 148 128 136 119 L133 100 L107 100 L104 119 C92 128 74 129 58 121 C56 111 56 101 58 90 Z",
  nose: "M111 106 L129 106 L133 134 C141 147 137 160 120 160 C103 160 99 147 107 134 Z",
  left_cheek: "M58 129 C74 136 90 135 101 128 C99 140 93 152 98 164 C88 173 83 186 84 203 C69 189 58 163 58 129 Z",
  right_cheek:
    "M182 129 C166 136 150 135 139 128 C141 140 147 152 142 164 C152 173 157 186 156 203 C171 189 182 163 182 129 Z",
  mouth_chin:
    "M104 168 C114 171 126 171 136 168 C146 177 151 191 149 210 C141 222 131 228 120 228 C109 228 99 222 91 210 C89 191 94 177 104 168 Z",
};
const FILL = ["#ffffff", "#dbe7df", "#9dbba8", "#5d8069"];
const LEVEL_TEXT = ["Clear", "Slight", "Moderate", "Strong"];

export function FaceMap({
  zones,
  findings,
  showNotes,
}: {
  zones: ZoneReading[];
  findings: MedicalFinding[];
  /** False when the notes were written in the other language. */
  showNotes: boolean;
}) {
  const t = useT();
  const flagged = new Set(findings.flatMap((f) => f.zones));
  const first =
    zones.find((z) => flagged.has(z.zone))?.zone ??
    [...zones].filter((z) => z.assessed).sort((a, b) => zoneScore(b) - zoneScore(a))[0]?.zone ?? zones[0].zone;
  const [active, setActive] = useState<Zone>(first);
  const byZone = new Map(zones.map((z) => [z.zone, z]));
  const current = byZone.get(active) ?? zones[0];
  const traits = zoneTraits(current);

  return (
    <div>
      <svg viewBox="30 10 180 232" className="mx-auto block h-72 max-w-full" style={{ direction: "ltr" }} aria-hidden>
        <path
          d="M50 100 C48 48 82 16 120 16 C158 16 192 48 190 100 C192 160 164 236 120 236 C76 236 48 160 50 100 Z"
          fill="#f8f9fa"
          stroke="#c9d1da"
          strokeWidth="1.5"
        />
        {zones.map((z) => (
          <path
            key={z.zone}
            d={SHAPES[z.zone]}
            fill={z.assessed ? FILL[zoneScore(z)] : "#ffffff"}
            stroke={flagged.has(z.zone) ? "#b45309" : z.zone === active ? "#3a5646" : "#c9d1da"}
            strokeWidth={flagged.has(z.zone) || z.zone === active ? 2.5 : 1}
            strokeDasharray={z.assessed ? undefined : "4 3"}
            className="cursor-pointer"
            onClick={() => setActive(z.zone)}
          />
        ))}
        <g fill="none" stroke="#1e293b" strokeOpacity=".45" strokeWidth="1.6" strokeLinecap="round" pointerEvents="none">
          <path d="M72 104 Q84 96 96 104 M144 104 Q156 96 168 104 M107 190 Q120 197 133 190" />
        </g>
        <g fontSize="9" fill="#5b6878" pointerEvents="none">
          <text x="32" y="236">{t("Your left")}</text>
          <text x="208" y="236" textAnchor="end">{t("Your right")}</text>
        </g>
      </svg>
      <ul className="mt-2 mb-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-ink-soft" aria-label={t("Colour key")}>
        {LEVEL_TEXT.map((level, i) => (
          <li key={level} className="flex items-center gap-1.5">
            <span className="size-3 rounded-full border border-ink-soft/40" style={{ background: FILL[i] }} />
            {t(level)}
          </li>
        ))}
        {flagged.size > 0 && (
          <li className="flex items-center gap-1.5">
            <span className="size-3 rounded-full border-2 border-warn" />{t("Medical check")}</li>
        )}
      </ul>

      <div className="flex flex-wrap gap-2" role="group" aria-label={t("Choose an area")}>
        {zones.map((z) => (
          <button
            key={z.zone}
            type="button"
            aria-pressed={z.zone === active}
            onClick={() => setActive(z.zone)}
            className={cx(
              "min-h-10 rounded-full border px-3 text-sm",
              z.zone === active
                ? "border-sage bg-sage-soft font-semibold text-sage-deep"
                : "border-line bg-surface text-ink hover:border-sage",
            )}
          >
            {t(ZONE_LABELS[z.zone])}
          </button>
        ))}
      </div>

      <div className="mt-4 rounded-xl bg-paper p-4" aria-live="polite">
        <p className="text-[15px] font-semibold text-ink">{t(ZONE_LABELS[current.zone])}</p>
        {findings
          .filter((f) => f.zones.includes(current.zone))
          .map((f) => (
            <p key={f.sign} className="mt-1 text-sm font-semibold text-warn">{t("Worth a doctor's look: {0}", [t(SIGNS[f.sign].label).toLowerCase()])}</p>
          ))}
        {!current.assessed ? (
          <p className="mt-1 text-sm text-ink-soft">{t("This area was not clear enough in your photos to assess.")}</p>
        ) : (
          <>
            {showNotes && current.note && <p className="mt-1 text-sm leading-relaxed text-ink">{current.note}</p>}
            {traits.length ? (
              <ul className="mt-2 space-y-1 text-sm">
                {traits.map((k) => (
                  <li key={k} className="flex justify-between gap-3">
                    <span className="text-ink">{t(TRAIT_LABELS[k])}</span>
                    <span className="text-ink-soft capitalize">{t(current.traits[k])}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-ink-soft">{t("Nothing stood out here.")}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
