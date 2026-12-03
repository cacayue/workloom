import { themeStorageKey } from "./theme-key";
import type { LocalePreference } from "@/i18n/locale";
import { create } from "zustand";

type Theme = "dark" | "light";
const visitedKey = "workloom:thread-visited:v1";
type Visits = Readonly<Record<string, string>>;
function readVisits(): Visits {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(visitedKey) ?? "{}");
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    return Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === "string" && Number.isFinite(Date.parse(v))));
  } catch { return {}; }
}
function saveVisits(threadLastVisitedAt: Visits) {
  try { localStorage.setItem(visitedKey, JSON.stringify(threadLastVisitedAt)); } catch { /* Keep the in-memory state. */ }
  return { threadLastVisitedAt };
}
const pinsKey = "workloom:pinned-threads:v1";
function readPins(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(pinsKey) ?? "[]");
    return Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === "string"))] : [];
  } catch { return []; }
}
function savePins(pinnedThreadIds: readonly string[]) {
  try { localStorage.setItem(pinsKey, JSON.stringify(pinnedThreadIds)); } catch { /* Keep in-memory pins. */ }
  return { pinnedThreadIds };
}
interface UiState {
  localePreference: LocalePreference;
  pinnedThreadIds: readonly string[];
  togglePinThread(id: string): void;
  unpinThread(id: string): void;
  threadLastVisitedAt: Visits;
  markThreadVisited(threadId: string, visitedAt?: string): void;
  seedVisitedThreads(threads: readonly { id: string; updatedAt: string }[]): void;
  theme: Theme;
  setTheme(theme: Theme): void;
  toggleTheme(): void;
  rightSurfaceOpen: boolean;
  setRightSurfaceOpen(open: boolean): void;
  toggleRightSurface(): void;
  rightSurfaceWidth: number;
  setRightSurfaceWidth(width: number): void;
  settingsOpen: boolean;
  setSettingsOpen(open: boolean): void;
}

export const useUiStore = create<UiState>((set, get) => ({
  localePreference: "system",
  pinnedThreadIds: readPins(),
  togglePinThread(id) {
    const pins = get().pinnedThreadIds;
    if (pins.includes(id)) get().unpinThread(id);
    else set(savePins([id, ...pins]));
  },
  unpinThread(id) {
    const pins = get().pinnedThreadIds;
    if (pins.includes(id)) set(savePins(pins.filter(pin => pin !== id)));
  },
  threadLastVisitedAt: readVisits(),
  markThreadVisited(id, next = new Date().toISOString()) {
    const visits = get().threadLastVisitedAt;
    if (!Number.isFinite(Date.parse(next)) || Date.parse(visits[id]) >= Date.parse(next)) return;
    set(saveVisits({ ...visits, [id]: next }));
  },
  seedVisitedThreads(threads) {
    const visits = get().threadLastVisitedAt;
    const missing = threads.filter(thread => !Object.hasOwn(visits, thread.id));
    if (missing.length) set(saveVisits({ ...visits, ...Object.fromEntries(missing.map(t => [t.id, t.updatedAt])) }));
  },
  theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
  setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme);
    try { localStorage.setItem(themeStorageKey, theme); } catch { /* Storage may be unavailable. */ }
    set({ theme });
  },
  toggleTheme: () => get().setTheme(get().theme === "dark" ? "light" : "dark"),
  rightSurfaceOpen: false,
  setRightSurfaceOpen: rightSurfaceOpen => set({ rightSurfaceOpen }),
  toggleRightSurface: () => set(state => ({ rightSurfaceOpen: !state.rightSurfaceOpen })),
  rightSurfaceWidth: 400,
  setRightSurfaceWidth: width => set({ rightSurfaceWidth: Math.max(320, Math.min(680, width)) }),
  settingsOpen: false,
  setSettingsOpen: settingsOpen => set({ settingsOpen }),
}));
