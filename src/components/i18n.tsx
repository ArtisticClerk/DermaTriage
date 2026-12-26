"use client";

import { createContext, useContext, useMemo } from "react";
import { translator, type Lang } from "@/lib/i18n";

export const LangContext = createContext<Lang>("en");
export const useLang = () => useContext(LangContext);
export function useT() {
  const lang = useLang();
  return useMemo(() => translator(lang), [lang]);
}
