import { themeStorageKey } from "./theme-key";
import type { LocalePreference } from "@/i18n/locale";
import { create } from "zustand";

import type { SettingsSectionId } from "@/components/workbench/settings-types";
type SettingsTarget = { section?: SettingsSectionId; providerId?: string; projectId?: string };
type Theme = "dark" | "light";
let themeTransitionFrame = 0;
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
const collapsedKey = "workloom:collapsed-projects:v1";
const pinnedProjectsKey = "workloom:pinned-projects:v1";
function readIds(key: string): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === "string"))] : [];
  } catch { return []; }
}
function saveId(key: string, ids: readonly string[], id: string, include: boolean) {
  if (ids.includes(id) === include) return ids;
  const next = include ? [id, ...ids] : ids.filter(value => value !== id);
  try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep the in-memory state. */ }
  return next;
}
interface UiState {
  localePreference: LocalePreference;
  pinnedThreadIds: readonly string[];
  collapsedProjectIds: readonly string[];
  pinnedProjectIds: readonly string[];
  setProjectCollapsed(id: string, collapsed: boolean): void;
  setProjectPinned(id: string, pinned: boolean): void;
  togglePinThread(id: string): void;
  unpinThread(id: string): void;
  threadLastVisitedAt: Visits;
  markThreadUnread(threadId: string, completedAt: string): void;
  markThreadVisited(threadId: string, visitedAt?: string): void;
  seedVisitedThreads(threads: readonly { id: string; updatedAt: string }[]): void;
  theme: Theme;
  setTheme(theme: Theme): void;
  toggleTheme(): void;
  rightSurfaceWidth: number;
  setRightSurfaceWidth(width: number): void;
  settingsTarget: SettingsTarget | null;
  openSettings(target?: SettingsTarget): void;
  settingsOpen: boolean;
  setSettingsOpen(open: boolean): void;
}

export const useUiStore = create<UiState>((set, get) => ({
  localePreference: "system",
  pinnedThreadIds: readIds(pinsKey),
  togglePinThread(id) {
    const pins = get().pinnedThreadIds;
    set({ pinnedThreadIds: saveId(pinsKey, pins, id, !pins.includes(id)) });
  },
  unpinThread: id => set(state => ({ pinnedThreadIds: saveId(pinsKey, state.pinnedThreadIds, id, false) })),
  collapsedProjectIds: readIds(collapsedKey),
  pinnedProjectIds: readIds(pinnedProjectsKey),
  setProjectCollapsed: (id, collapsed) => set(state => ({ collapsedProjectIds: saveId(collapsedKey, state.collapsedProjectIds, id, collapsed) })),
  setProjectPinned: (id, pinned) => set(state => ({ pinnedProjectIds: saveId(pinnedProjectsKey, state.pinnedProjectIds, id, pinned) })),
  threadLastVisitedAt: readVisits(),
  markThreadUnread(id, completedAt) {
    set(saveVisits({ ...get().threadLastVisitedAt, [id]: new Date(Date.parse(completedAt) - 1).toISOString() }));
  },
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
    if (themeTransitionFrame) {
      window.cancelAnimationFrame(themeTransitionFrame);
      themeTransitionFrame = 0;
    }
    const root = document.documentElement;
    root.classList.add("no-transitions");
    root.dataset.theme = theme;
    document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme);
    try { localStorage.setItem(themeStorageKey, theme); } catch { /* Storage may be unavailable. */ }
    void root.offsetHeight;
    themeTransitionFrame = window.requestAnimationFrame(() => {
      themeTransitionFrame = 0;
      root.classList.remove("no-transitions");
    });
    set({ theme });
  },
  toggleTheme: () => get().setTheme(get().theme === "dark" ? "light" : "dark"),
  rightSurfaceWidth: 400,
  setRightSurfaceWidth: width => set({ rightSurfaceWidth: Math.max(320, Math.min(680, width)) }),
  settingsTarget: null,
  openSettings: target => set({ settingsOpen: true, settingsTarget: target ?? null }),
  settingsOpen: false,
  setSettingsOpen: settingsOpen => set({ settingsOpen, settingsTarget: null }),
}));

export function mergeSidebarPreferences(pinned: string[], projects: string[], collapsed: string[]) {
  const current = useUiStore.getState();
  function append(key: string, saved: readonly string[], incoming: string[]) {
    if (!incoming.length) return saved;
    const ids = [...new Set([...saved, ...incoming])];
    localStorage.setItem(key, JSON.stringify(ids));
    return ids;
  }
  useUiStore.setState({
    pinnedThreadIds: append(pinsKey, current.pinnedThreadIds, pinned),
    pinnedProjectIds: append(pinnedProjectsKey, current.pinnedProjectIds, projects),
    collapsedProjectIds: append(collapsedKey, current.collapsedProjectIds, collapsed),
  });
}
