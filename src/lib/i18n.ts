/** Interface languages. English text is the lookup key, so a missing entry falls back to English. */
import { AR } from "./ar";

export const LANGS = ["en", "ar"] as const;
export type Lang = (typeof LANGS)[number];
export type Translate = (text: string, vars?: (string | number)[]) => string;

/** Keeps "PA++++", "SPF 50" and "5%" from being reordered inside right-to-left text. */
const isolate = (s: string) => s.replace(/PA\+{4}|SPF \d+|\d[\d.]*%/g, "\u2066$&\u2069");

export function translator(lang: Lang): Translate {
  return (text, vars = []) => {
    const found = lang === "ar" && text in AR ? isolate(AR[text]) : text;
    return found.replace(/\{(\d)\}/g, (_, i) => String(vars[Number(i)] ?? ""));
  };
}

/** "a, b and c" in either language. */
export function joinList(items: string[], lang: Lang): string {
  if (items.length < 2) return items[0] ?? "";
  const last = items[items.length - 1];
  const rest = items.slice(0, -1);
  return lang === "ar" ? `${rest.join("، ")} و${last}` : `${rest.join(", ")} and ${last}`;
}

/** Western digits and the Gregorian calendar in both languages. */
export const dateLocale = (lang: Lang) => (lang === "ar" ? "ar-u-ca-gregory-nu-latn" : "en");
