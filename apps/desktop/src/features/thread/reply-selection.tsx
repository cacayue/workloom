import { Component, type ReactNode, type RefObject } from "react";

type Props = { body: RefObject<HTMLDivElement | null>; growing: boolean; children: ReactNode };

// A tail can change from animated glyphs to native text in one commit.
// Offsets are local to this reply; never search for a matching phrase.
function capture(body: HTMLElement) {
  const selection = body.ownerDocument.getSelection();
  if (!selection || selection.isCollapsed || !body.contains(selection.anchorNode) || !body.contains(selection.focusNode)) return;
  const range = selection.getRangeAt(0);
  const prefix = body.ownerDocument.createRange();
  prefix.selectNodeContents(body);
  prefix.setEnd(range.startContainer, range.startOffset);
  return { start: prefix.toString().length, text: range.toString(),
    backward: selection.anchorNode === range.endContainer && selection.anchorOffset === range.endOffset };
}

export class ReplySelection extends Component<Props> {
  override getSnapshotBeforeUpdate() {
    const body = this.props.body.current;
    return body ? capture(body) ?? null : null;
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
        return;
      }
      offset = next;
    }
  }

  override render() {
    return <div ref={this.props.body} data-stream-growth={this.props.growing ? "" : undefined}
      className="reply-prose">{this.props.children}</div>;
  }
}
