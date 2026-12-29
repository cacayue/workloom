import type { BoardBlock, BoardView } from "@workloom/contracts";
import { type RefObject, useLayoutEffect, useState } from "react";

export function sourceKey({ threadId, inputId, acceptedSeq }: BoardBlock["sources"][number]) {
  return JSON.stringify([threadId, inputId, acceptedSeq]);
}

type Disclosure = { keys: string[]; changed: boolean };
type Projection = BoardView | "loading" | "error";

// Retain only disclosure keys and superseded fold state across atomic online replacements.
// Clear all reading state immediately on loading/error (e.g. collaboration revocation or archive).
export function useBoardReading(view: Projection, close: RefObject<HTMLButtonElement | null>) {
  const [rows, setRows] = useState(() => new Map<string, Disclosure>());
  const [openPrevious, setOpenPrevious] = useState<ReadonlySet<string>>(() => new Set());

  if (typeof view === "string") {
    if (rows.size) setRows(new Map());
    if (openPrevious.size) setOpenPrevious(new Set());
  } else {
    if (rows.size) {
      const next = new Map(rows);
      let dirty = false;
      for (const [id, row] of rows) {
        const block = view.blocks.find(item => item.blockId === id);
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
    if (openPrevious.size) {
      const validIds = new Set(view.blocks.filter(block => block.superseded).map(block => block.blockId));
      let dirty = false;
      const next = new Set<string>();
      for (const id of openPrevious) {
        if (validIds.has(id)) next.add(id);
        else dirty = true;
      }
      if (dirty) setOpenPrevious(next);
    }
  }

  useLayoutEffect(() => {
    if ((view === "loading" || view === "error") && document.activeElement === document.body) {
      close.current?.focus();
    }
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

  function togglePrevious(blockId: string) {
    setOpenPrevious(current => {
      const next = new Set(current);
      if (next.has(blockId)) next.delete(blockId);
      else next.add(blockId);
      return next;
    });
  }

  return { rows, toggle, openPrevious, togglePrevious };
}

export type BoardReading = ReturnType<typeof useBoardReading>;
