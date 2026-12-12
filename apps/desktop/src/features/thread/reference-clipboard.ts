import type { JSONContent } from "@tiptap/core";
import { parseThreadPaste, THREAD_CONTEXT_MIME, threadMarkdown, type ThreadSummary } from "@workloom/contracts";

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
export function queuedDocument(prompt: string, references?: readonly { threadId: string }[]): JSONContent | undefined {
  if (!references?.length) return;
  const ids = new Set(references.map(ref => ref.threadId));
  return { type: "doc", content: prompt.split("\n").map(line => ({
    type: "paragraph", content: parseThreadPaste(undefined, line).map(fragment => {
      if (fragment.kind === "text") return { type: "text", text: fragment.text };
      if (!ids.has(fragment.threadId)) return { type: "text", text: threadMarkdown(fragment) };
      return { type: "composerChip", attrs: { kind: "thread", value: fragment.threadId, label: fragment.title } };
    }),
  })) };
}
