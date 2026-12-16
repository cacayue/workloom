import type { JSONContent } from "@tiptap/core";
import { parseThreadPaste, THREAD_CONTEXT_MIME, threadMarkdown, type ExecutionMentionMarkerEntry, type ThreadSummary } from "@workloom/contracts";

const webMime = "web " + THREAD_CONTEXT_MIME;

export async function copyThreadReference({ id: threadId, title, projectId }: ThreadSummary) {
  const record = { kind: "thread", threadId, title, projectId };
  const text = threadMarkdown(record);
  // Async Clipboard's "web " formats are not exposed to Chromium paste events.
  let written = false;
  function copy(event: ClipboardEvent) {
    if (!event.clipboardData) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    event.clipboardData.setData("text/plain", text);
    event.clipboardData.setData(THREAD_CONTEXT_MIME, JSON.stringify({ version: 1, records: [record] }));
    written = event.clipboardData.types.includes(THREAD_CONTEXT_MIME);
  }
  document.addEventListener("copy", copy, { capture: true, once: true });
  try {
    if (document.execCommand("copy") && written) return;
  } catch {
    // Some embedded browsers prohibit scripted copy but allow plain text.
  } finally {
    document.removeEventListener("copy", copy, true);
  }
  await navigator.clipboard.writeText(text);
}

export function pastedContent(data: DataTransfer) {
  const mime = data.getData(THREAD_CONTEXT_MIME) || data.getData(webMime);
  const fragments = parseThreadPaste(mime, data.getData("text/plain"));
  if (!fragments.some(fragment => fragment.kind === "thread")) return;
  return fragments.map(fragment => fragment.kind === "thread"
    ? { type: "composerChip", attrs: { kind: "thread", value: fragment.threadId, label: fragment.title || fragment.threadId } }
    : { type: "text", text: fragment.text });
}

export function chipReferences(doc?: JSONContent) {
  const ids = new Set<string>();
  for (const paragraph of doc?.content ?? []) {
    for (const node of paragraph.content ?? []) {
      if (node.type === "composerChip" && node.attrs?.kind === "thread") ids.add(node.attrs.value);
    }
  }
  return Array.from(ids, threadId => ({ kind: "thread" as const, threadId }));
}

// A queue edit can only restore identities already accepted for that input.
export function queuedDocument(
  prompt: string,
  references?: readonly { threadId: string }[],
  executionMentions?: readonly ExecutionMentionMarkerEntry[],
): JSONContent | undefined {
  if (!references?.length && !executionMentions?.length) return;
  const ids = new Set(references?.map(ref => ref.threadId));
  const pendingMentions = (executionMentions ?? []).map(entry => ({
    kind: entry.kind,
    value: entry.kind === "preset" ? entry.presetId : entry.kind === "crew" ? entry.crewId : entry.childThreadId,
    label: entry.label || (entry.kind === "preset" ? entry.presetId : entry.kind === "crew" ? entry.crewId : entry.childThreadId),
  }));
  const content = prompt.split("\n").map(line => {
    const lineNodes: JSONContent[] = [];
    for (const fragment of parseThreadPaste(undefined, line)) {
      if (fragment.kind === "text") {
        let rest = fragment.text;
        while (rest.length > 0 && pendingMentions.length > 0) {
          let earliestIdx = -1;
          let matchedToken = "";
          let matchedPos = -1;
          for (let i = 0; i < pendingMentions.length; i++) {
            const m = pendingMentions[i]!;
            const token = `@${m.label}`;
            const idx = rest.indexOf(token);
            if (idx >= 0 && (earliestIdx === -1 || idx < earliestIdx)) {
              earliestIdx = idx;
              matchedToken = token;
              matchedPos = i;
            }
          }
          if (earliestIdx === -1) break;
          if (earliestIdx > 0) lineNodes.push({ type: "text", text: rest.slice(0, earliestIdx) });
          const [matched] = pendingMentions.splice(matchedPos, 1);
          lineNodes.push({ type: "composerChip", attrs: { kind: matched!.kind, value: matched!.value, label: matched!.label, status: "active" } });
          rest = rest.slice(earliestIdx + matchedToken.length);
        }
        if (rest) lineNodes.push({ type: "text", text: rest });
      } else if (!ids.has(fragment.threadId)) {
        lineNodes.push({ type: "text", text: threadMarkdown(fragment) });
      } else {
        lineNodes.push({ type: "composerChip", attrs: { kind: "thread", value: fragment.threadId, label: fragment.title } });
      }
    }
    return { type: "paragraph", content: lineNodes };
  });
  if (pendingMentions.length > 0 && content[0]) {
    const prefix: JSONContent[] = pendingMentions.flatMap(m => [
      { type: "composerChip", attrs: { kind: m.kind, value: m.value, label: m.label, status: "active" } },
      { type: "text", text: " " },
    ]);
    content[0] = { ...content[0], content: [...prefix, ...(content[0].content ?? [])] };
  }
  return { type: "doc", content };
}
