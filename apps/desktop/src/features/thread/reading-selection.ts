import { useLayoutEffect, type RefObject } from "react";

type Bookmark = { run: string; start: number; top: number; text: string; backward: boolean };
const bookmarks = new Map<string, Bookmark>();

export function clearReadingSelection(id: string) {
  bookmarks.delete(id);
}

// A sidebar click collapses the browser selection before React changes threads.
// Store text offsets within the original turn, never detached DOM nodes.
function remember(id: string, view: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const turn = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>("[data-run-id]");
  if (!turn?.dataset.runId || !view.contains(turn)) return;
  const prefix = document.createRange();
  prefix.selectNodeContents(turn);
  prefix.setEnd(range.startContainer, range.startOffset);
  bookmarks.set(id, {
    run: turn.dataset.runId, start: prefix.toString().length, text: range.toString(),
    top: range.getBoundingClientRect().top - view.getBoundingClientRect().top,
    backward: selection.anchorNode === range.endContainer && selection.anchorOffset === range.endOffset,
  });
}

function restore(view: HTMLElement, mark: Bookmark) {
  const turn = view.querySelector<HTMLElement>(`[data-run-id="${CSS.escape(mark.run)}"]`);
  if (!turn || !mark.text || turn.textContent.slice(mark.start, mark.start + mark.text.length) !== mark.text) return;
  const walker = document.createTreeWalker(turn, NodeFilter.SHOW_TEXT);
  let offset = 0;
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const end = offset + (node.nodeValue?.length ?? 0);
    if (offset <= mark.start && mark.start < end) range.setStart(node, mark.start - offset);
    if (end >= mark.start + mark.text.length) {
      range.setEnd(node, mark.start + mark.text.length - offset);
      if (!range.getClientRects().length) return;
      const { startContainer: a, startOffset: x, endContainer: b, endOffset: y } = range;
      view.scrollBy({ top: range.getBoundingClientRect().top - view.getBoundingClientRect().top - mark.top, behavior: "instant" });
      const selection = window.getSelection();
      if (mark.backward) selection?.setBaseAndExtent(b, y, a, x);
      else selection?.setBaseAndExtent(a, x, b, y);
      return;
    }
    offset = end;
  }
}

export function useReadingSelection(ref: RefObject<HTMLElement | null>, id: string | undefined, ready: boolean) {
  useLayoutEffect(() => {
    const view = ref.current;
    if (!id || !view || !ready) return;
    const mark = bookmarks.get(id);
    if (mark) queueMicrotask(() => {
      if (!view.isConnected || bookmarks.get(id) !== mark) return;
      bookmarks.delete(id);
      if (!view.closest("[inert]") && !document.querySelector('[aria-modal="true"]')) restore(view, mark);
    });
    const capture = (event: Event) => {
      bookmarks.delete(id);
      if (event.target instanceof Element && event.target.closest("#thread-sidebar")) remember(id, view);
    };
    document.addEventListener("pointerdown", capture, true);
    document.addEventListener("keydown", capture, true);
    return () => {
      document.removeEventListener("pointerdown", capture, true);
      document.removeEventListener("keydown", capture, true);
    };
  }, [ref, id, ready]);
}
