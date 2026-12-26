"use client";

import { useState } from "react";
import { INGREDIENT_LABELS, checkClashes, exfoliantOverload } from "@/lib/clashes";
import { INGREDIENTS, type IngredientId } from "@/lib/types";
import { Card, CheckIcon, Chip, SectionTitle, WarnNote } from "./ui";
import { useT } from "./i18n";

const SHORT: Record<IngredientId, string> = {
  ...INGREDIENT_LABELS,
  retinoid: "Retinoid",
  vitamin_c: "Vitamin C",
  aha: "AHA",
  salicylic_acid: "Salicylic acid",
  physical_scrub: "Scrub or brush",
  centella: "Centella",
};

/** Interactive pairwise check of everything the user already owns. */
export function ClashChecker({ preset = [] }: { preset?: IngredientId[] }) {
  const t = useT();
  const [selected, setSelected] = useState<IngredientId[]>(preset);
  const findings = checkClashes(selected);
  const problems = findings.filter((f) => f.severity !== "fine");
  const fine = findings.filter((f) => f.severity === "fine");

  return (
    <Card>
      <SectionTitle>{t("Ingredient clash checker")}</SectionTitle>
      <p className="mb-3 text-sm leading-relaxed text-ink-soft">{t("Tap everything in the products you already use. We will flag pairs that should not share a routine.")}</p>
      <div className="flex flex-wrap gap-2">
        {INGREDIENTS.map((id) => (
          <Chip
            key={id}
            selected={selected.includes(id)}
            onClick={() =>
              setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
            }
          >
            {t(SHORT[id])}
          </Chip>
        ))}
      </div>

      <div className="mt-4 space-y-2.5" aria-live="polite">
        {selected.length < 2 ? (
          <p className="text-sm text-ink-soft">{t("Select two or more ingredients to check them.")}</p>
        ) : (
          <>
            {exfoliantOverload(selected) && (
              <WarnNote title={t("Too many exfoliating products")}>{t("Three or more exfoliating or drying products is more than most skin tolerates. Keep one or two, and no more than three treatment nights a week.")}</WarnNote>
            )}
            {problems.map((f) => (
              <WarnNote key={f.title} title={t(f.severity === "avoid" ? "Avoid: {0}" : "Take care: {0}", [t(f.title)])}>
                {t(f.advice)}
              </WarnNote>
            ))}
            {fine.map((f) => (
              <p key={f.title} className="flex gap-2.5 rounded-xl bg-sage-soft p-3 text-sm leading-relaxed text-ink">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-sage" />
                <span>
                  <span className="font-semibold">{t(f.title)}:</span> {t(f.advice)}
                </span>
              </p>
            ))}
            {findings.length === 0 && !exfoliantOverload(selected) && (
              <p className="flex gap-2.5 rounded-xl bg-sage-soft p-3 text-sm text-ink">
                <CheckIcon className="mt-0.5 size-4 shrink-0 text-sage" />{t("No known clashes between these.")}</p>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
