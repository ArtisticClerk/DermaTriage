"use client";

import { useCallback, useEffect, useState } from "react";
import { buildPlan, concernIndex } from "@/lib/rulesEngine";
import { EMPTY_STORE, clearStore, loadStore, saveStore, type SavedResult, type Store } from "@/lib/storage";
import type { DiaryEntry, Region } from "@/lib/types";
import { translator, type Lang } from "@/lib/i18n";
import { Diary } from "./Diary";
import { DermModal } from "./DermModal";
import { Home } from "./Home";
import { LangContext } from "./i18n";
import { Results } from "./Results";
import { ScanWizard } from "./ScanWizard";
import { ChartIcon, HomeIcon, LeafIcon, ScanIcon, cx } from "./ui";

export type Tab = "home" | "scan" | "results" | "diary";

const TABS: { id: Tab; label: string; Icon: typeof HomeIcon }[] = [
  { id: "home", label: "Home", Icon: HomeIcon },
  { id: "scan", label: "Check-in", Icon: ScanIcon },
  { id: "results", label: "Routine", Icon: LeafIcon },
  { id: "diary", label: "Diary", Icon: ChartIcon },
];

export function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [store, setStore] = useState<Store>(EMPTY_STORE);
  const [ready, setReady] = useState(false);
  const [dermOpen, setDermOpen] = useState(false);

  useEffect(() => {
    // localStorage is only available after mount.
    const saved = loadStore();
    // First visit: follow the browser. After that, the saved choice wins.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStore({ ...saved, lang: saved.lang ?? (navigator.language.startsWith("ar") ? "ar" : "en") });
    setReady(true);
  }, []);

  const update = useCallback((fn: (s: Store) => Store) => {
    setStore((prev) => {
      const next = fn(prev);
      saveStore(next);
      return next;
    });
  }, []);

  const go = useCallback((t: Tab) => {
    setTab(t);
    window.scrollTo({ top: 0 });
  }, []);

  const onResult = useCallback(
    (result: SavedResult) => {
      const traits = result.vision?.visible_traits ?? null;
      const entry: DiaryEntry = {
        id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        date: result.date,
        mode: result.plan.mode,
        traits,
        index: traits ? concernIndex(traits) : null,
        summary: result.plan.triage.escalate
          ? "Advised to see a dermatologist. Product suggestions paused."
          : (result.vision?.observational_summary ?? "Check-in from answers only."),
        lang: result.vision?.lang,
        escalated: result.plan.triage.escalate,
        note: "",
      };
      update((s) => ({ ...s, lastResult: result, diary: [...s.diary, entry] }));
      go("results");
    },
    [update, go],
  );

  /** The engine is deterministic, so a new region or language is a local recompute. */
  const change = useCallback(
    (next: { region?: Region; lang?: Lang }) =>
      update((s) => {
        const region = next.region ?? s.region;
        const lang = next.lang ?? s.lang ?? "en";
        const r = s.lastResult;
        const lastResult = r && {
          ...r,
          plan: buildPlan(r.intake, r.vision?.visible_traits ?? null, region, r.vision ?? undefined, lang),
        };
        return { ...s, region, lang, lastResult };
      }),
    [update],
  );
  const setRegion = useCallback((region: Region) => change({ region }), [change]);

  const deleteAll = useCallback(() => {
    clearStore();
    update((s) => ({ ...EMPTY_STORE, lang: s.lang }));
    go("home");
  }, [go, update]);

  const lang: Lang = store.lang ?? "en";
  const t = translator(lang);
  const dir = lang === "ar" ? "rtl" : "ltr";
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang, dir]);

  return (
    <LangContext value={lang}>
    <div lang={lang} dir={dir} className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper sm:border-x sm:border-line">
      <header className="flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-2">
        <button type="button" onClick={() => go("home")} className="display text-[22px] font-medium text-ink">
          <span dir="ltr">
            Derma<span className="text-sage">Triage</span>
          </span>
        </button>
        <button
          type="button"
          lang={lang === "ar" ? "en" : "ar"}
          onClick={() => change({ lang: lang === "ar" ? "en" : "ar" })}
          className="min-h-10 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-sage hover:border-sage"
        >
          {lang === "ar" ? "English" : "العربية"}
        </button>
      </header>

      <main className="flex-1 px-5 pt-2 pb-28" aria-busy={!ready}>
        {tab === "home" && (
          <Home store={store} go={go} setRegion={setRegion} deleteAll={deleteAll} />
        )}
        {tab === "scan" && <ScanWizard region={store.region} onResult={onResult} onCancel={() => go("home")} />}
        {tab === "results" && (
          <Results
            result={store.lastResult}
            region={store.region}
            setRegion={setRegion}
            go={go}
            openDerm={() => setDermOpen(true)}
          />
        )}
        {tab === "diary" && (
          <Diary
            entries={store.diary}
            go={go}
            onNote={(id, note) =>
              update((s) => ({ ...s, diary: s.diary.map((e) => (e.id === id ? { ...e, note } : e)) }))
            }
            onDelete={(id) => update((s) => ({ ...s, diary: s.diary.filter((e) => e.id !== id) }))}
          />
        )}
      </main>

      <nav
        aria-label={t("Sections")}
        className="fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-md border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:border-x"
      >
        <ul className="grid grid-cols-4">
          {TABS.map(({ id, label, Icon }) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => go(id)}
                aria-current={tab === id ? "page" : undefined}
                className={cx(
                  "flex w-full flex-col items-center gap-1 py-2.5 text-[11px] font-medium",
                  tab === id ? "text-sage" : "text-ink-soft",
                )}
              >
                <Icon className="size-6" />
                {t(label)}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {dermOpen && (
        <DermModal
          region={store.region}
          result={store.lastResult}
          onClose={() => setDermOpen(false)}
        />
      )}
    </div>
    </LangContext>
  );
}
