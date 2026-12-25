import { create } from "zustand";
import { persist } from "zustand/middleware";
import { inferInspectorFileFormat, type InspectorFileFormat } from "@/lib/workspace-links";

import type { DiffScope, DiffViewMode } from "@/lib/diff-tree";

export type InspectorFileViewMode = "preview" | "source";

export interface InspectorFileTab {
  readonly id: `file:${string}`;
  readonly kind: "file";
  readonly path: string;
  readonly title: string;
  readonly format: InspectorFileFormat;
  readonly viewMode: InspectorFileViewMode;
  readonly sourceThreadId?: string | undefined;
  readonly revealLine?: number | undefined;
}

export interface InspectorBrowserTab {
  readonly id: `browser:${string}`;
  readonly kind: "browser";
  readonly url: string;
  readonly title: string;
  readonly previewHtml?: string;
}

export interface InspectorDiffTab {
  readonly id: `diff:${string}`;
  readonly kind: "diff";
  readonly title: string;
  readonly scope: DiffScope;
  readonly runId?: string | undefined;
  readonly focusPath?: string | undefined;
  readonly revealRequestId: number;
  readonly viewMode: DiffViewMode;
}

interface InspectorRunReviewTab {
  readonly id: "run-review";
  readonly kind: "run-review";
  readonly title: string;
  readonly scope: "thread" | "run";
  readonly runId?: string | undefined;
}

export type InspectorTab = InspectorFileTab | InspectorBrowserTab | InspectorDiffTab | InspectorRunReviewTab;

interface Panel { open: boolean; activeTabId: string | null; tabs: readonly InspectorTab[] }
export const emptyPanel: Panel = { open: false, activeTabId: null, tabs: [] };
interface Store {
  byThreadId: Record<string, Panel>;
  inspection: { key: string; owner: string; returnToReview: boolean } | null;
  openInspection(key: string, owner: string, returnToReview: boolean): void;
  endInspection(key: string, owner: string): void;
  openRunReview(key: string, scope: InspectorRunReviewTab["scope"], runId?: string): void;
  openDiffTab(key: string, scope: DiffScope, runId?: string, path?: string): void;
  setDiffScope(key: string, id: string, scope: DiffScope): void;
  setDiffViewMode(key: string, id: string, mode: DiffViewMode): void;
  openFileTab(key: string, path: string, line?: number, sourceThreadId?: string): void;
  selectTab(key: string, id: string): void;
  closeTab(key: string, id: string): void;
  setPanelOpen(key: string, open: boolean): void;
  togglePanel(key: string): void;
  setFileViewMode(key: string, id: string, mode: InspectorFileViewMode): void;
  removeThread(key: string): void;
}

export const useRightPanelStore = create<Store>()(persist((set) => {
  const update = (key: string, change: (panel: Panel) => Panel) => set(state => {
    const entries = Object.entries(state.byThreadId).filter(([id]) => id !== key).slice(-29);
    return { byThreadId: Object.fromEntries([...entries, [key, change(state.byThreadId[key] ?? emptyPanel)]]) };
  });
  function openDiff(panel: Panel, scope: DiffScope, runId?: string, focusPath?: string, from?: InspectorDiffTab) {
    const id: InspectorDiffTab["id"] = scope === "turn" ? `diff:turn:${runId}` : `diff:${scope}`;
    const old = panel.tabs.find((t): t is InspectorDiffTab => t.kind === "diff" && t.id === id);
    const tab: InspectorDiffTab = { id, scope, runId, focusPath, kind: "diff", title: "Diff",
      revealRequestId: (old?.revealRequestId ?? 0) + 1, viewMode: old?.viewMode ?? from?.viewMode ?? "unified" };
    const tabs = panel.tabs.filter(t => t.id !== from?.id || from.id === id);
    return { open: true, activeTabId: id, tabs: old ? tabs.map(t => t.id === id ? tab : t) : [...tabs, tab] };
  }
  function showReview(panel: Panel, scope?: InspectorRunReviewTab["scope"], runId?: string): Panel {
    const previous = panel.tabs.find(tab => tab.kind === "run-review");
    const tab: InspectorRunReviewTab = { id: "run-review", kind: "run-review", title: "Insights",
      scope: scope ?? previous?.scope ?? "thread", runId: runId ?? previous?.runId };
    return { open: true, activeTabId: tab.id,
      tabs: previous ? panel.tabs.map(item => item.id === tab.id ? tab : item) : [...panel.tabs, tab] };
  }
  return {
    byThreadId: {},
    inspection: null,
    openInspection: (key, owner, returnToReview) => {
      set({ inspection: { key, owner, returnToReview } });
      update(key, panel => showReview(panel));
    },
    endInspection: (key, owner) => set(state =>
      state.inspection?.key === key && state.inspection.owner === owner ? { inspection: null } : state),
    openRunReview: (key, scope, runId) => {
      set(state => state.inspection?.key === key ? { inspection: null } : state);
      update(key, panel => showReview(panel, scope, runId));
    },
    openDiffTab: (key, scope, runId, path) => update(key, p => openDiff(p, scope, runId, path)),
    setDiffScope: (key, id, scope) => update(key, p => {
      const from = p.tabs.find(t => t.id === id);
      return from?.kind === "diff" && (scope !== "turn" || from.runId) ? openDiff(p, scope, from.runId, undefined, from) : p;
    }),
    setDiffViewMode: (key, id, viewMode) => update(key, p => ({ ...p, tabs: p.tabs.map(t => t.id === id && t.kind === "diff" ? { ...t, viewMode } : t) })),
    openFileTab: (key, path, line, sourceThreadId) => update(key, panel => {
      const id: InspectorFileTab["id"] = sourceThreadId ? `file:member:${JSON.stringify([sourceThreadId, path])}` : `file:${path}`;
      const format = inferInspectorFileFormat(path);
      const tabs: readonly InspectorTab[] = panel.tabs.some(t => t.id === id)
        ? panel.tabs.map(t => t.id === id ? { ...t, revealLine: line } : t)
        : [...panel.tabs, { kind: "file", id, path, sourceThreadId, title: path.split(/[\\/]/).pop() || path, format,
          viewMode: format === "code" ? "source" : "preview", revealLine: line }];
      return { open: true, activeTabId: id, tabs };
    }),
    selectTab: (key, id) => update(key, p => ({ ...p, activeTabId: id })),
    closeTab: (key, id) => update(key, p => {
      const index = p.tabs.findIndex(t => t.id === id);
      const tabs = p.tabs.filter(t => t.id !== id);
      return { ...p, tabs, activeTabId: p.activeTabId === id ? (tabs[index] ?? tabs[index-1])?.id ?? null : p.activeTabId };
    }),
    setPanelOpen: (key, open) => update(key, p => ({ ...p, open })),
    togglePanel: key => update(key, p => ({ ...p, open: !p.open })),
    setFileViewMode: (key, id, mode) => update(key, p => ({ ...p, tabs: p.tabs.map(t => t.id === id && t.kind === "file" ? { ...t, viewMode: mode } : t) })),
    removeThread: key => set(state => {
      if (!(key in state.byThreadId)) return state;
      const { [key]: _, ...rest } = state.byThreadId;
      return { byThreadId: rest };
    }),
  };
}, { name: "workloom:right-panel:v1", partialize: state => ({ byThreadId: state.byThreadId }) }));
