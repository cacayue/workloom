import { Component, type ReactNode, type RefObject } from "react";

type Props = { body: RefObject<HTMLElement | null>; transcript?: string; children: ReactNode };

// A tail can change from animated glyphs to native text in one commit.
// Offsets are local to this reply; never search for a matching phrase.
function capture(body: HTMLElement, previous?: string, current?: string) {
  const selection = body.ownerDocument.getSelection();
  if (!selection || selection.isCollapsed || !body.contains(selection.anchorNode) || !body.contains(selection.focusNode)) return;
  const range = selection.getRangeAt(0);
  const prefix = body.ownerDocument.createRange();
  prefix.selectNodeContents(body);
  prefix.setEnd(range.startContainer, range.startOffset);
  let start = prefix.toString().length;
  // A bounded command transcript can drop its leading bytes while appending.
  // Require the old suffix through the end to align with the new prefix.
  if (previous !== undefined && current !== undefined && !current.startsWith(previous)) {
    const suffix = previous.slice(start);
    const moved = current.indexOf(suffix);
    if (moved < 0 || moved > start || current.indexOf(suffix, moved + 1) >= 0 ||
      !current.startsWith(previous.slice(start - moved))) return;
    start = moved;
  }
  const top = current === undefined ? undefined : range.getBoundingClientRect().top - body.getBoundingClientRect().top;
  return { start, text: range.toString(), top,
    backward: selection.anchorNode === range.endContainer && selection.anchorOffset === range.endOffset };
}

export class ReadingSelection extends Component<Props> {
  override getSnapshotBeforeUpdate(previous: Props) {
    const body = this.props.body.current;
    return body ? capture(body, previous.transcript, this.props.transcript) ?? null : null;
  }

  override componentDidUpdate(_previous: Props, _state: unknown, saved: ReturnType<typeof capture> | null) {
    const body = this.props.body.current;
    const selection = body?.ownerDocument.getSelection();
    if (!saved?.text || !body || !selection?.isCollapsed || !body.contains(selection.anchorNode)) return;
    const walker = body.ownerDocument.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const range = body.ownerDocument.createRange();
    const end = saved.start + saved.text.length;
    let offset = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const next = offset + (node.textContent?.length ?? 0);
      if (saved.start >= offset && saved.start < next) range.setStart(node, saved.start - offset);
      if (end <= next) {
        range.setEnd(node, end - offset);
        if (range.toString() !== saved.text) return;
        const { startContainer, startOffset, endContainer, endOffset } = range;
        if (saved.backward) selection.setBaseAndExtent(endContainer, endOffset, startContainer, startOffset);
        else selection.setBaseAndExtent(startContainer, startOffset, endContainer, endOffset);
        if (saved.top !== undefined) {
          body.scrollTop += range.getBoundingClientRect().top - body.getBoundingClientRect().top - saved.top;
        }
        return;
      }
      offset = next;
    }
  }

  override render() {
    return this.props.children;
  }
}

export function ReplySelection({ body, growing, children }: {
  body: RefObject<HTMLDivElement | null>; growing: boolean; children: ReactNode;
}) {
  return <ReadingSelection body={body}>
    <div ref={body} data-stream-growth={growing ? "" : undefined} className="reply-prose reading-v1">{children}</div>
  </ReadingSelection>;
}
