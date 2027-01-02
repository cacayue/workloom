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
  readonly originRunId?: string | undefined;
  readonly originTabId?: string | undefined;
  readonly staticPreview?: boolean | undefined;
  readonly revealLine?: number | undefined;
}

export function isDesktopHtml(tab: Pick<InspectorFileTab, "format" | "staticPreview" | "sourceThreadId" | "originRunId">) {
  return !!window.workloomDesktop && tab.format === "html" && !tab.staticPreview && !tab.sourceThreadId && !tab.originRunId;
}

interface InspectorMemberTab {
  readonly id: `member:${string}`;
  readonly kind: "member";
  readonly childThreadId: string;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly delegationId?: string | undefined;
}

interface OpenFileTabOptions {
  readonly originRunId?: string | undefined;
  readonly originTabId?: string | undefined;
  readonly staticPreview?: boolean | undefined;
  readonly title?: string | undefined;
}

interface OpenMemberTabOptions {
  readonly subtitle?: string | undefined;
  readonly delegationId?: string | undefined;
  readonly historical?: boolean | undefined;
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
  readonly turnNumber?: number | undefined;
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

export type InspectorTab = InspectorFileTab | InspectorBrowserTab | InspectorDiffTab | InspectorRunReviewTab | InspectorMemberTab;

export function memberTabId(childThreadId: string, delegationId?: string, historical?: boolean): `member:${string}` {
  return historical && delegationId ? `member:${childThreadId}:${delegationId}` : `member:${childThreadId}`;
}

export function resolveFileOriginTabId(key: string, tab: InspectorFileTab): string | null {
  if (tab.originTabId) return tab.originTabId;
  if (tab.originRunId) return `diff:turn:${tab.originRunId}`;
  if (tab.sourceThreadId && tab.sourceThreadId !== key) return memberTabId(tab.sourceThreadId);
  return null;
}

interface Panel { open: boolean; activeTabId: string | null; tabs: readonly InspectorTab[] }
export const emptyPanel: Panel = { open: false, activeTabId: null, tabs: [] };
// A fresh token distinguishes a later denial of the same source from the one being rechecked.
type RestrictedReads = ReadonlyMap<string, symbol>;
export const noRestrictedReads: RestrictedReads = new Map();
interface Store {
  byThreadId: Record<string, Panel>;
  restrictedReads: Readonly<Partial<Record<string, RestrictedReads>>>;
  inspection: { key: string; owner: string; returnToReview: boolean; memberTabId?: InspectorMemberTab["id"] | undefined } | null;
  reviewEntry: { key: string; sequence: number; runId: string | undefined } | null;
  openInspection(key: string, owner: string, returnToReview: boolean, memberTabId?: InspectorMemberTab["id"]): void;
  endInspection(key: string, owner: string): void;
  openRunReview(key: string, scope: InspectorRunReviewTab["scope"], runId?: string): void;
  setRunReviewView(key: string, scope: InspectorRunReviewTab["scope"], runId?: string): void;
  openDiffTab(key: string, scope: DiffScope, runId?: string, path?: string, turnNumber?: number): void;
  setDiffScope(key: string, id: string, scope: DiffScope): void;
  setDiffViewMode(key: string, id: string, mode: DiffViewMode): void;
  openFileTab(key: string, path: string, line?: number, sourceThreadId?: string, options?: OpenFileTabOptions): void;
  openMemberTab(key: string, childThreadId: string, title: string, options?: OpenMemberTabOptions): void;
  renameMemberTabs(key: string, labels: ReadonlyMap<string, Pick<InspectorMemberTab, "title" | "subtitle">>): void;
  selectTab(key: string, id: string): void;
  closeTab(key: string, id: string): void;
  revokeThreadRead(key: string, sourceId: string): void;
  restoreThreadReads(key: string, checked: RestrictedReads, restored: ReadonlySet<string>): void;
  setPanelOpen(key: string, open: boolean): void;
  togglePanel(key: string): void;
  setFileViewMode(key: string, id: string, mode: InspectorFileViewMode): void;
  removeThread(key: string): void;
}

// Persist navigation, never rendered content. Old windows may have stored whole tabs.
function tabReference(tab: InspectorTab): InspectorTab | undefined {
  if (!tab || typeof tab.id !== "string" || typeof tab.title !== "string") return;
  const { title } = tab;
  switch (tab.kind) {
    case "browser": {
      if (!tab.id.startsWith("browser:") || typeof tab.url !== "string" || !/^https?:\/\//i.test(tab.url)) return;
      return { kind: tab.kind, id: tab.id, title, url: tab.url };
    }
    case "file": {
      if (!tab.id.startsWith("file:") || typeof tab.path !== "string" || !tab.path) return;
      const { path, sourceThreadId, originRunId, originTabId, staticPreview, revealLine, viewMode } = tab;
      const format = inferInspectorFileFormat(path);
      return { kind: tab.kind, id: tab.id, title, path, sourceThreadId, originRunId, originTabId,
        staticPreview, revealLine, format, viewMode: isDesktopHtml({ ...tab, format }) ? "source" : viewMode };
    }
    case "member": {
      if (!tab.childThreadId || !tab.id.startsWith("member:")) return;
      const { childThreadId, delegationId, subtitle } = tab;
      return { kind: tab.kind, id: tab.id, title, childThreadId, delegationId, subtitle };
    }
    case "diff": {
      if (!tab.id.startsWith("diff:") || !["working", "branch", "turn"].includes(tab.scope) ||
          (tab.scope === "turn" && !tab.runId)) return;
      const { scope, runId, turnNumber, focusPath, viewMode } = tab;
      return { kind: tab.kind, id: tab.id, title, scope, runId, turnNumber, focusPath, viewMode, revealRequestId: 0 };
    }
    case "run-review":
      if (tab.id !== "run-review" || (tab.scope !== "thread" && !(tab.scope === "run" && tab.runId))) return;
      return { kind: tab.kind, id: tab.id, title, scope: tab.scope, runId: tab.runId };
  }
}

function panelReferences(byThreadId: Store["byThreadId"]) {
  const entries = Object.entries(byThreadId).filter(([, panel]) => Array.isArray(panel?.tabs)).slice(-30);
  return { byThreadId: Object.fromEntries(entries.map(([key, panel]) => {
    const tabs = panel.tabs.map(tabReference).filter(tab => tab !== undefined);
    const activeTabId = tabs.find(tab => tab.id === panel.activeTabId)?.id ?? tabs[0]?.id ?? null;
    return [key, { open: panel.open === true, tabs, activeTabId }];
  })) };
}

export const useRightPanelStore = create<Store>()(persist((set) => {
  const update = (key: string, change: (panel: Panel) => Panel) => set(state => {
    const entries = Object.entries(state.byThreadId).filter(([id]) => id !== key).slice(-29);
    return { byThreadId: Object.fromEntries([...entries, [key, change(state.byThreadId[key] ?? emptyPanel)]]) };
  });
  function openDiff(panel: Panel, scope: DiffScope, runId?: string, focusPath?: string, from?: InspectorDiffTab, turnNumber?: number) {
    const id: InspectorDiffTab["id"] = scope === "turn" ? `diff:turn:${runId}` : `diff:${scope}`;
    const old = panel.tabs.find((t): t is InspectorDiffTab => t.kind === "diff" && t.id === id);
    const tab: InspectorDiffTab = { id, scope, runId, focusPath,
      turnNumber: turnNumber ?? old?.turnNumber ?? from?.turnNumber, kind: "diff", title: "Diff",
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
    restrictedReads: {},
    inspection: null,
    reviewEntry: null,
    openInspection: (key, owner, returnToReview, memberTabId) => {
      set({ inspection: { key, owner, returnToReview, memberTabId } });
      // Changing tabs would unmount the member that owns this inspection.
      if (!memberTabId) update(key, panel => showReview(panel));
    },
    endInspection: (key, owner) => set(state =>
      state.inspection?.key === key && state.inspection.owner === owner ? { inspection: null } : state),
    openRunReview: (key, scope, runId) => {
      set(state => ({
        reviewEntry: { key, sequence: (state.reviewEntry?.sequence ?? 0) + 1, runId: scope === "run" ? runId : undefined },
        ...(state.inspection?.key === key && { inspection: null }),
      }));
      update(key, panel => showReview(panel, scope, runId));
    },
    setRunReviewView: (key, scope, runId) => update(key, panel => ({
      ...panel, tabs: panel.tabs.map(tab => tab.kind === "run-review" ? { ...tab, scope, runId } : tab),
    })),
    openDiffTab: (key, scope, runId, path, turnNumber) => update(key, p => openDiff(p, scope, runId, path, undefined, turnNumber)),
    setDiffScope: (key, id, scope) => update(key, p => {
      const from = p.tabs.find(t => t.id === id);
      return from?.kind === "diff" && (scope !== "turn" || from.runId) ? openDiff(p, scope, from.runId, undefined, from) : p;
    }),
    setDiffViewMode: (key, id, viewMode) => update(key, p => ({ ...p, tabs: p.tabs.map(t => t.id === id && t.kind === "diff" ? { ...t, viewMode } : t) })),
    openFileTab: (key, path, line, sourceThreadId, options) => update(key, panel => {
      const isMemberSource = !!sourceThreadId && sourceThreadId !== key;
      const originRunId = options?.originRunId;
      const id: InspectorFileTab["id"] = originRunId
        ? `file:turn:${JSON.stringify([sourceThreadId ?? key, originRunId, path])}`
        : isMemberSource
          ? `file:member:${JSON.stringify([sourceThreadId, path])}`
          : `file:${path}`;
      const format = inferInspectorFileFormat(path);
      const staticPreview = options?.staticPreview ?? (isMemberSource || !!originRunId ? true : undefined);
      const originTabId = options?.originTabId ?? (
        originRunId ? `diff:turn:${originRunId}` : isMemberSource ? memberTabId(sourceThreadId) : undefined
      );
      const title = options?.title ?? (path.split(/[\\/]/).pop() || path);
      const tabs: readonly InspectorTab[] = panel.tabs.some(t => t.id === id)
        ? panel.tabs.map(t => t.id === id && t.kind === "file" ? {
            ...t,
            revealLine: line,
            ...(originTabId && { originTabId }),
            ...(originRunId && { originRunId }),
            ...(staticPreview !== undefined && { staticPreview }),
            ...(options?.title && { title }),
          } : t)
        : [...panel.tabs, {
            kind: "file",
            id,
            path,
            sourceThreadId: isMemberSource ? sourceThreadId : undefined,
            originRunId,
            originTabId,
            staticPreview,
            title,
            format,
            viewMode: format === "code" || isDesktopHtml({ format, staticPreview, originRunId, sourceThreadId: isMemberSource ? sourceThreadId : undefined }) ? "source" : "preview",
            revealLine: line,
          }];
      return { open: true, activeTabId: id, tabs };
    }),
    openMemberTab: (key, childThreadId, title, options) => update(key, panel => {
      const id = memberTabId(childThreadId, options?.delegationId, options?.historical);
      const next: InspectorMemberTab = {
        id,
        kind: "member",
        childThreadId,
        title,
        ...(options?.subtitle && { subtitle: options.subtitle }),
        ...(options?.delegationId && { delegationId: options.delegationId }),
      };
      const exists = panel.tabs.some(t => t.id === id);
      const tabs: readonly InspectorTab[] = exists
        ? panel.tabs.map(t => (t.id === id ? next : t))
        : [...panel.tabs, next];
      return { open: true, activeTabId: id, tabs };
    }),
    renameMemberTabs: (key, labels) => update(key, panel => ({
      ...panel,
      tabs: panel.tabs.map(tab => {
        const label = tab.kind === "member" && labels.get(tab.id);
        return label ? { ...tab, ...label } : tab;
      }),
    })),
    selectTab: (key, id) => update(key, p => ({ ...p, activeTabId: id })),
    closeTab: (key, id) => update(key, p => {
      const index = p.tabs.findIndex(t => t.id === id);
      const closing = index >= 0 ? p.tabs[index] : undefined;
      const tabs = p.tabs.filter(t => t.id !== id);
      if (p.activeTabId !== id) return { ...p, tabs };
      const sourceId = closing?.kind === "file" ? resolveFileOriginTabId(key, closing) : null;
      const fallback = (sourceId ? tabs.find(t => t.id === sourceId) : undefined) ?? tabs[index] ?? tabs[index - 1] ?? null;
      return { ...p, tabs, activeTabId: fallback?.id ?? null };
    }),
    revokeThreadRead: (key, sourceId) => set(state => {
      const restricted = state.restrictedReads[key] ?? noRestrictedReads;
      const panel = state.byThreadId[key];
      // Remove the selection and all tabs for this source in one update; a file's origin tab can also be revoked.
      const tabs = sourceId === key ? panel?.tabs : panel?.tabs.filter(tab =>
        !(tab.kind === "member" && tab.childThreadId === sourceId) &&
        !(tab.kind === "file" && tab.sourceThreadId === sourceId));
      const removedTabs = panel && tabs && tabs.length < panel.tabs.length;
      if (!removedTabs && restricted.has(sourceId)) return state;
      const restrictedReads = { ...state.restrictedReads, [key]: new Map(restricted).set(sourceId, Symbol()) };
      const clearReviewEntry = sourceId === key && state.reviewEntry?.key === key ? { reviewEntry: null } : {};
      const clearInspection = sourceId === key && state.inspection?.key === key ? { inspection: null } : {};
      if (!removedTabs) return { restrictedReads, ...clearReviewEntry, ...clearInspection };
      const activeTab = tabs.find(tab => tab.id === panel.activeTabId) ?? tabs[0];
      return { restrictedReads, ...clearReviewEntry, ...clearInspection, byThreadId: { ...state.byThreadId, [key]: {
        ...panel, open: panel.open && tabs.length > 0, tabs, activeTabId: activeTab?.id ?? null,
      } } };
    }),
    restoreThreadReads: (key, checked, restored) => set(state => {
      const current = state.restrictedReads[key];
      if (!current) return state;
      const remaining = new Map(current);
      for (const id of restored) {
        if (current.get(id) === checked.get(id)) remaining.delete(id);
      }
      if (remaining.size === current.size) return state;
      const { [key]: _, ...rest } = state.restrictedReads;
      return { restrictedReads: remaining.size ? { ...rest, [key]: remaining } : rest };
    }),
    setPanelOpen: (key, open) => update(key, p => ({ ...p, open })),
    togglePanel: key => update(key, p => ({ ...p, open: !p.open })),
    setFileViewMode: (key, id, mode) => update(key, p => ({ ...p, tabs: p.tabs.map(t => t.id === id && t.kind === "file" ? { ...t, viewMode: mode } : t) })),
    removeThread: key => set(state => {
      const clearReviewEntry = state.reviewEntry?.key === key;
      const clearInspection = state.inspection?.key === key;
      if (!(key in state.byThreadId) && !(key in state.restrictedReads) && !clearReviewEntry && !clearInspection) return state;
      const { [key]: _, ...rest } = state.byThreadId;
      const { [key]: _restricted, ...restrictedReads } = state.restrictedReads;
      return {
        byThreadId: rest,
        restrictedReads,
        ...(clearReviewEntry && { reviewEntry: null }),
        ...(clearInspection && { inspection: null }),
      };
    }),
  };
}, {
  name: "workloom:right-panel:v1",
  version: 1,
  migrate(stored, version) {
    if (version !== 0) throw new Error("Unsupported right panel version");
    return panelReferences((stored as Partial<Store>)?.byThreadId ?? {});
  },
  partialize: state => panelReferences(state.byThreadId),
}));
