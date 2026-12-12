import type { JSONContent } from "@tiptap/core";
import { parseThreadPaste, THREAD_CONTEXT_MIME, threadMarkdown, type ThreadSummary } from "@workloom/contracts";

const webMime = "web " + THREAD_CONTEXT_MIME;

export async function copyThreadReference({ id: threadId, title, projectId }: ThreadSummary) {
  const record = { kind: "thread", threadId, title, projectId };
  const text = threadMarkdown(record);
  try {
    // Chromium requires the "web " prefix for unsanitized custom formats.
    const mime = typeof ClipboardItem.supports === "function" && ClipboardItem.supports(webMime) ? webMime : THREAD_CONTEXT_MIME;
    await navigator.clipboard.write([new ClipboardItem({
      [mime]: new Blob([JSON.stringify({ version: 1, records: [record] })], { type: THREAD_CONTEXT_MIME }),
      "text/plain": new Blob([text], { type: "text/plain" }),
    })]);
  } catch {
    await navigator.clipboard.writeText(text);
  }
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
