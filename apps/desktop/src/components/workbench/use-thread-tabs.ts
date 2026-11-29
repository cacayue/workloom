import { useCallback, useState } from "react";

export type WorkbenchTabId = `draft:${string}` | `thread:${string}`;

export function parseTabId(id: WorkbenchTabId): { readonly kind: "draft" | "thread"; readonly value: string } {
  return id.startsWith("draft:") ? { kind: "draft", value: id.slice(6) } : { kind: "thread", value: id.slice(7) };
}

export function useThreadTabs(initialId?: WorkbenchTabId) {
  const [view, setView] = useState(() => ({
    history: initialId ? [initialId] : [] as WorkbenchTabId[],
    cursor: initialId ? 0 : -1,
    handoffKeys: {} as Partial<Record<WorkbenchTabId, WorkbenchTabId>>,
  }));

  const open = useCallback((id: WorkbenchTabId) => {
    setView(current => {
      if (current.history[current.cursor] === id) return current;
      const history = [...current.history.slice(0, current.cursor + 1), id];
      return { ...current, history, cursor: history.length - 1 };
    });
  }, []);

  const replace = useCallback((oldId: WorkbenchTabId, newId: WorkbenchTabId) => {
    if (oldId === newId) return;
    setView(current => {
      const previous = current.history.slice(0, current.cursor + 1).filter(id => id !== oldId);
      const history = previous.filter((id, i) => id !== previous[i - 1]);
      if (history.at(-1) !== newId) history.push(newId);
      const handoffKeys = { ...current.handoffKeys };
      delete handoffKeys[oldId];
      return { history, cursor: history.length - 1, handoffKeys };
    });
  }, []);

  const promoteTab = useCallback((draftId: `draft:${string}`, threadId: `thread:${string}`) => {
    setView(current => {
      if (!current.history.includes(draftId)) return current;
      const history: WorkbenchTabId[] = [];
      let cursor = -1;
      current.history.forEach((id, i) => {
        const next = id === draftId ? threadId : id;
        if (history.at(-1) !== next) history.push(next);
        if (i === current.cursor) cursor = history.length - 1;
      });
      const handoffKeys = { ...current.handoffKeys };
      if (current.history[current.cursor] !== threadId) handoffKeys[threadId] = draftId;
      return { history, cursor, handoffKeys };
    });
  }, []);

  const remove = useCallback((id: WorkbenchTabId) => {
    setView(current => {
      const history: WorkbenchTabId[] = [];
      let cursor = -1;
      current.history.forEach((entry, i) => {
        if (entry === id) return;
        if (entry !== history.at(-1)) history.push(entry);
        if (i <= current.cursor) cursor = history.length - 1;
      });
      const handoffKeys = { ...current.handoffKeys };
      delete handoffKeys[id];
      return { history, cursor: history.length ? Math.max(cursor, 0) : -1, handoffKeys };
    });
  }, []);

  const travel = useCallback((offset: -1 | 1) => {
    setView(current => {
      const cursor = current.cursor + offset;
      return current.history[cursor] ? { ...current, cursor } : current;
    });
  }, []);

  return {
    activeId: view.history[view.cursor] ?? null,
    canGoBack: view.cursor > 0,
    canGoForward: view.cursor < view.history.length - 1,
    handoffKey: (id: WorkbenchTabId) => view.handoffKeys[id] ?? id,
    open, replace, promoteTab, remove, travel,
  };
}
