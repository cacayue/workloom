import { useCallback, useState } from "react";

export type WorkbenchTabId = `draft:${string}` | `thread:${string}`;

export function parseTabId(id: WorkbenchTabId): { readonly kind: "draft" | "thread"; readonly value: string } {
  return id.startsWith("draft:") ? { kind: "draft", value: id.slice(6) } : { kind: "thread", value: id.slice(7) };
}

export function useThreadTabs(initialId?: WorkbenchTabId) {
  const [view, setView] = useState(() => ({
    ids: initialId ? [initialId] : [] as WorkbenchTabId[],
    history: initialId ? [initialId] : [] as WorkbenchTabId[],
    cursor: initialId ? 0 : -1,
    handoffKeys: {} as Partial<Record<WorkbenchTabId, WorkbenchTabId>>,
  }));

  const open = useCallback((id: WorkbenchTabId) => {
    setView(current => {
      if (current.history[current.cursor] === id) return current;
      const history = [...current.history.slice(0, current.cursor + 1), id];
      return { ...current, ids: current.ids.includes(id) ? current.ids : [...current.ids, id], history, cursor: history.length - 1 };
    });
  }, []);

  const replace = useCallback((oldId: WorkbenchTabId, newId: WorkbenchTabId) => {
    if (oldId === newId) return;
    setView(current => {
      const ids = current.ids.includes(newId)
        ? current.ids.filter(tab => tab !== oldId)
        : current.ids.includes(oldId) ? current.ids.map(tab => tab === oldId ? newId : tab) : [...current.ids, newId];
      const history = [...current.history.filter(tab => tab !== oldId), newId];
      const handoffKeys = { ...current.handoffKeys };
      delete handoffKeys[oldId];
      return { ids, history, cursor: history.length - 1, handoffKeys };
    });
  }, []);

  const promoteTab = useCallback((draftId: `draft:${string}`, threadId: `thread:${string}`) => {
    setView(current => {
      if (!current.ids.includes(draftId)) return current;
      const history: WorkbenchTabId[] = [];
      let cursor = -1;
      current.history.forEach((id, i) => {
        const next = id === draftId ? threadId : id;
        if (history.at(-1) !== next) history.push(next);
        if (i === current.cursor) cursor = history.length - 1;
      });
      const handoffKeys = { ...current.handoffKeys };
      if (current.history[current.cursor] !== threadId) handoffKeys[threadId] = draftId;
      return { ids: current.ids.filter(id => id !== threadId).map(id => id === draftId ? threadId : id), history, cursor, handoffKeys };
    });
  }, []);

  const close = useCallback((id: WorkbenchTabId) => {
    setView(current => {
      const index = current.ids.indexOf(id);
      if (index < 0) return current;

      const ids = current.ids.filter(tab => tab !== id);
      const handoffKeys = { ...current.handoffKeys };
      delete handoffKeys[id];
      const history = current.history.filter(tab => tab !== id);
      const cursor = current.history.slice(0, current.cursor + 1).filter(tab => tab !== id).length - 1;
      if (current.history[current.cursor] !== id || history[cursor]) return { ids, history, cursor, handoffKeys };
      if (history.length) return { ids, history, cursor: 0, handoffKeys };
      const fallback = ids[Math.min(index, ids.length - 1)];
      return { ids, history: fallback ? [fallback] : [], cursor: fallback ? 0 : -1, handoffKeys };
    });
  }, []);

  const travel = useCallback((offset: -1 | 1) => {
    setView(current => {
      const cursor = current.cursor + offset;
      return current.history[cursor] ? { ...current, cursor } : current;
    });
  }, []);

  return {
    ids: view.ids,
    activeId: view.history[view.cursor] ?? null,
    canGoBack: view.cursor > 0,
    canGoForward: view.cursor < view.history.length - 1,
    handoffKey: (id: WorkbenchTabId) => view.handoffKeys[id] ?? id,
    open, replace, promoteTab, close, travel,
  };
}
