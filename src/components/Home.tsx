"use client";

import { useState } from "react";
import { REGION_LABELS } from "@/lib/rulesEngine";
import type { Store } from "@/lib/storage";
import { REGIONS, type Region } from "@/lib/types";
import type { Tab } from "./App";
import { ArrowIcon, Button, CameraIcon, Card, LeafIcon, LockIcon, ScanIcon, SectionTitle, TrashIcon } from "./ui";

const STEPS = [
  {
    Icon: ScanIcon,
    title: "Five quick questions",
    text: "Skin type, concerns, climate and a safety screen for symptoms a doctor should see.",
  },
  {
    Icon: CameraIcon,
    title: "Three photos",
    text: "Front, left and right. We check for signs a doctor should see, then map each area of your face.",
  },
  {
    Icon: LeafIcon,
    title: "A routine that fits",
    text: "Evidence-backed ingredients, checked for clashes, with shops in your region.",
  },
];

export function RegionSelect({ region, setRegion }: { region: Region; setRegion: (r: Region) => void }) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-medium text-ink">Where you shop</span>
      <select
        value={region}
        onChange={(e) => setRegion(e.target.value as Region)}
        className="h-12 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink"
      >
        {REGIONS.map((r) => (
          <option key={r} value={r}>
            {REGION_LABELS[r]}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Home({
  store,
  go,
  setRegion,
  deleteAll,
}: {
  store: Store;
  go: (t: Tab) => void;
  setRegion: (r: Region) => void;
  deleteAll: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const last = store.lastResult;

  return (
    <div className="space-y-6">
      <section className="pt-3">
        <h1 className="text-[34px] leading-[1.1] font-medium text-ink">
          Know what your skin needs, and when to see a doctor.
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">
          Brand-neutral skincare guidance from your photos and answers. No diagnosis, no sponsored picks.
        </p>
        <Button className="mt-5 w-full" onClick={() => go("scan")}>
          {last ? "Start a new check-in" : "Start your check-in"}
          <ArrowIcon className="size-5" />
        </Button>
        {last && (
          <Button variant="ghost" className="mt-2 w-full" onClick={() => go("results")}>
            View my routine
          </Button>
        )}
      </section>

      <Card>
        <SectionTitle>How it works</SectionTitle>
        <ol className="space-y-4">
          {STEPS.map(({ Icon, title, text }, i) => (
            <li key={title} className="flex gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sage-soft text-sage">
                <Icon className="size-5" />
              </span>
              <div>
                <p className="text-[15px] font-semibold text-ink">
                  {i + 1}. {title}
                </p>
                <p className="text-sm leading-relaxed text-ink-soft">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <Card>
        <SectionTitle>Your privacy</SectionTitle>
        <ul className="space-y-2.5 text-sm leading-relaxed text-ink">
          {[
            "Photos are sent for analysis only after you agree, over an encrypted connection.",
            "DermaTriage never saves your photos. Anthropic, which analyses them, may keep a copy for up to 30 days, or longer if the law or its safety rules require it.",
            "Location and device details are stripped from photos before they leave your phone.",
            "Your diary lives only in this browser. No account, no ad tracking.",
          ].map((t) => (
            <li key={t} className="flex gap-2.5">
              <LockIcon className="mt-0.5 size-4 shrink-0 text-sage" />
              {t}
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-4">
        <SectionTitle>Settings</SectionTitle>
        <RegionSelect region={store.region} setRegion={setRegion} />
        <div className="border-t border-line pt-4">
          {confirming ? (
            <div className="space-y-3">
              <p className="text-sm text-ink">
                This removes your routine and all {store.diary.length} diary{" "}
                {store.diary.length === 1 ? "entry" : "entries"} from this device. It cannot be undone.
              </p>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  className="flex-1"
                  onClick={() => {
                    deleteAll();
                    setConfirming(false);
                  }}
                >
                  Delete everything
                </Button>
                <Button variant="ghost" className="flex-1" onClick={() => setConfirming(false)}>
                  Keep my data
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="flex min-h-11 items-center gap-2 text-sm font-medium text-ink-soft hover:text-ink"
            >
              <TrashIcon className="size-4" />
              Delete all my data from this device
            </button>
          )}
        </div>
      </Card>

      <p className="pb-2 text-xs leading-relaxed text-ink-soft">
        DermaTriage offers cosmetic skincare information. It is not a medical device, does not diagnose or
        treat any condition, and does not replace advice from a licensed dermatologist.
      </p>
    </div>
  );
}
