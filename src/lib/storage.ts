/**
 * Everything DermaTriage remembers lives in this browser's localStorage.
 * Photos are never stored: they exist in memory during a scan and are
 * discarded when the scan finishes or is cancelled.
 */
import type { Lang } from "./i18n";
import type { DiaryEntry, Intake, Plan, Region, VisionResult } from "./types";

const KEY = "dermatriage:v1";

export interface SavedResult {
  date: string;
  intake: Intake;
  vision: VisionResult | null;
  plan: Plan;
  mock?: boolean;
}

export interface Store {
  region: Region;
  /** Unset until chosen, so a first visit can follow the browser language. */
  lang?: Lang;
  lastResult: SavedResult | null;
  diary: DiaryEntry[];
}

export const EMPTY_STORE: Store = { region: "global", lastResult: null, diary: [] };

export function loadStore(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY_STORE;
    return { ...EMPTY_STORE, ...(JSON.parse(raw) as Partial<Store>) };
  } catch {
    return EMPTY_STORE;
  }
}

export function saveStore(store: Store): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Storage full or blocked (private mode): the app still works for this session.
  }
}

export function clearStore(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
