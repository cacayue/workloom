import { useCallback, useState } from "react";

export function useThreadTabs(initialId?: string) {
  const [view, setView] = useState(() => ({
    ids: initialId ? [initialId] : [],
    history: initialId ? [initialId] : [],
    cursor: initialId ? 0 : -1,
  }));

  const open = useCallback((id: string) => {
    setView(current => {
      if (current.history[current.cursor] === id) return current;
      const history = [...current.history.slice(0, current.cursor + 1), id];
      return { ids: current.ids.includes(id) ? current.ids : [...current.ids, id], history, cursor: history.length - 1 };
    });
  }, []);

  const replace = useCallback((oldId: string, newId: string) => {
    setView(current => {
      const ids = current.ids.includes(oldId)
        ? current.ids.map(tab => (tab === oldId ? newId : tab))
        : current.ids.includes(newId) ? current.ids : [...current.ids, newId];
      const uniqueIds = [...new Set(ids)];
      const history = [...current.history.filter(tab => tab !== oldId), newId];
      return { ids: uniqueIds, history, cursor: history.length - 1 };
    });
  }, []);

  const close = useCallback((id: string) => {
    setView(current => {
      const index = current.ids.indexOf(id);
      if (index < 0) return current;

      const ids = current.ids.filter(tab => tab !== id);
      const history = current.history.filter(tab => tab !== id);
      const cursor = current.history.slice(0, current.cursor + 1).filter(tab => tab !== id).length - 1;
      if (current.history[current.cursor] !== id || history[cursor]) return { ids, history, cursor };
      if (history.length) return { ids, history, cursor: 0 };
      const fallback = ids[Math.min(index, ids.length - 1)];
      return { ids, history: fallback ? [fallback] : [], cursor: fallback ? 0 : -1 };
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
    open, replace, close, travel,
  };
}
