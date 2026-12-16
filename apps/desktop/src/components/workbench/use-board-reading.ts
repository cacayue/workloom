import type { BoardBlock, BoardView } from "@workloom/contracts";
import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";

export function sourceKey({ threadId, inputId, acceptedSeq }: BoardBlock["sources"][number]) {
  return JSON.stringify([threadId, inputId, acceptedSeq]);
}

type Disclosure = { keys: string[]; changed: boolean };
type Position = { previous: Set<string>; scrollTop: number; focus?: { block: string; source: string } };
type Projection = BoardView | "refreshing" | "loading" | "error";

// Retain only disclosure keys during online invalidation. Never carry a quote or name into a new projection.
export function useBoardReading(view: Projection, close: RefObject<HTMLButtonElement | null>) {
  const position = useRef<Position>({ previous: new Set(), scrollTop: 0 });
  const [rows, setRows] = useState(() => new Map<string, Disclosure>());
  if (rows.size && view !== "refreshing") {
    const next = new Map(rows);
    let dirty = false;
    for (const [id, row] of rows) {
      const block = typeof view !== "string" && view.blocks.find(item => item.blockId === id);
      if (!block) {
        next.delete(id);
        dirty = true;
        continue;
      }
      // Membership can change without a new block revision.
      const keys = row.keys.filter(key => block.sources.some(source => sourceKey(source) === key));
      if (keys.length !== row.keys.length) {
        next.set(id, { keys, changed: true });
        dirty = true;
      }
    }
    if (dirty) setRows(next);
  }
  useLayoutEffect(() => {
    if (view !== "loading" && view !== "error") return;
    if (position.current.focus && document.activeElement === document.body) close.current?.focus();
    position.current = { previous: new Set(), scrollTop: 0 };
  }, [view, close]);
  function toggle(id: string, key: string) {
    setRows(current => {
      const next = new Map(current);
      const old = current.get(id)?.keys ?? [];
      const keys = old.includes(key) ? old.filter(item => item !== key) : [...old, key];
      if (keys.length) next.set(id, { keys, changed: false });
      else next.delete(id);
      return next;
    });
  }
  const article = useCallback((node: HTMLElement | null) => {
    const scroller = node?.parentElement;
    if (!node || !scroller) return;
    const saved = position.current;
    for (const item of node.querySelectorAll<HTMLDetailsElement>("details[data-previous]")) {
      item.open = saved.previous.has(item.dataset.previous!);
    }
    scroller.scrollTop = saved.scrollTop;
    const target = saved.focus;
    if (target && document.activeElement === document.body) {
      const row = [...node.querySelectorAll<HTMLElement>("[data-board-references]")]
        .find(item => item.dataset.boardReferences === target.block);
      const button = row && [...row.querySelectorAll<HTMLElement>("[data-board-key]")]
        .find(item => item.dataset.boardKey === target.source);
      (button ?? (row?.textContent ? row : scroller)).focus({ preventScroll: true });
    }
    return () => {
      const previous = new Set([...node.querySelectorAll<HTMLDetailsElement>("details[data-previous][open]")]
        .map(item => item.dataset.previous!));
      const active = document.activeElement?.closest<HTMLElement>("[data-board-key], [data-board-references]");
      const focus = active && node.contains(active)
        ? { block: active.dataset.boardSource ?? active.dataset.boardReferences!, source: active.dataset.boardKey ?? "" }
        : undefined;
      position.current = { previous, scrollTop: scroller.scrollTop, ...(focus && { focus }) };
    };
  }, []);
  return { rows, toggle, article };
}

export type BoardReading = ReturnType<typeof useBoardReading>;
