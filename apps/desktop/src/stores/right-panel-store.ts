import { create } from "zustand";
import { persist } from "zustand/middleware";
import { inferInspectorFileFormat, type InspectorTab, type InspectorFileViewMode } from "@/features/inspector/types";

interface Panel { open: boolean; activeTabId: string | null; tabs: readonly InspectorTab[] }
export const emptyPanel: Panel = { open: false, activeTabId: null, tabs: [] };
interface Store {
  byThreadId: Record<string, Panel>;
  openFileTab(key: string, path: string, line?: number): void;
  selectTab(key: string, id: string): void;
  closeTab(key: string, id: string): void;
  setPanelOpen(key: string, open: boolean): void;
  togglePanel(key: string): void;
  setFileViewMode(key: string, id: string, mode: InspectorFileViewMode): void;
}

export const useRightPanelStore = create<Store>()(persist((set) => {
  const update = (key: string, change: (panel: Panel) => Panel) => set(state => {
    const entries = Object.entries(state.byThreadId).filter(([id]) => id !== key).slice(-29);
    return { byThreadId: Object.fromEntries([...entries, [key, change(state.byThreadId[key] ?? emptyPanel)]]) };
  });
  return {
    byThreadId: {},
    openFileTab: (key, path, line) => update(key, panel => {
      const id = `file:${path}` as const;
      const format = inferInspectorFileFormat(path);
      const tabs: readonly InspectorTab[] = panel.tabs.some(t => t.id === id)
        ? panel.tabs.map(t => t.id === id ? { ...t, revealLine: line } : t)
        : [...panel.tabs, { kind: "file", id, path, title: path.split(/[\\/]/).pop() || path, format,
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
  };
}, { name: "workloom:right-panel:v1", partialize: state => ({ byThreadId: state.byThreadId }) }));
