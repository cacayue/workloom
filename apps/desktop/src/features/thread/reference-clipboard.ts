import type { JSONContent } from "@tiptap/core";
import {
  executionTargetKey,
  extractThreadRefsFromFragments,
  findMentionTokenMatches,
  parseThreadPaste,
  serializePromptFragments,
  THREAD_CONTEXT_MIME,
  threadMarkdown,
  type ExecutionMentionMarkerEntry,
  type PromptFragment,
  type ThreadSummary,
} from "@workloom/contracts";
import { extractPromptFragments } from "./composer-ergonomics";

const webMime = "web " + THREAD_CONTEXT_MIME;

export async function copyThreadReference({ id: threadId, title, projectId }: Pick<ThreadSummary, "id" | "title" | "projectId">, projectName?: string) {
  if (projectName) title = projectName + " · " + title;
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
  return extractThreadRefsFromFragments(extractPromptFragments(doc));
}

function mentionKeyAndMeta(entry: ExecutionMentionMarkerEntry) {
  if (entry.kind === "target") {
    const value = executionTargetKey(entry.target);
    return {
      key: `target:${value}`,
      kind: "target" as const,
      value,
      target: JSON.stringify(entry.target),
      label: entry.label || `${entry.target.instanceId}/${entry.target.model}`,
    };
  }
  const value = entry.kind === "preset" ? entry.presetId : entry.kind === "crew" ? entry.crewId : entry.childThreadId;
  return {
    key: `${entry.kind}:${value}`,
    kind: entry.kind,
    value,
    target: undefined as string | undefined,
    label: entry.label || value,
  };
}

function pushTextLines(paragraphs: JSONContent[][], text: string) {
  if (!text) return;
  const parts = text.split("\n");
  for (let i = 0; i < parts.length; i++) {
    if (i > 0) paragraphs.push([]);
    if (parts[i]) paragraphs.at(-1)!.push({ type: "text", text: parts[i] });
  }
}

function prependPrefixNodes(paragraphs: JSONContent[][], prefix: JSONContent[]) {
  if (!prefix.length) return;
  const first = paragraphs[0] ?? [];
  paragraphs[0] = [...prefix, ...first];
}

// A queue edit can only restore identities already accepted for that input.
export function queuedDocument(
  prompt: string,
  references?: readonly { threadId: string }[],
  executionMentions?: readonly ExecutionMentionMarkerEntry[],
  promptFragments?: readonly PromptFragment[],
): JSONContent | undefined {
  if (!references?.length && !executionMentions?.length && !promptFragments?.length) return;
  const acceptedThreadIds = new Set(references?.map(ref => ref.threadId));
  const acceptedMentions = new Map((executionMentions ?? []).map(entry => {
    const meta = mentionKeyAndMeta(entry);
    return [meta.key, meta] as const;
  }));

  if (promptFragments?.length && serializePromptFragments(promptFragments) === prompt) {
    const paragraphs: JSONContent[][] = [[]];
    const placedMentions = new Set<string>();
    const placedThreads = new Set<string>();
    for (const fragment of promptFragments) {
      if (fragment.kind === "text") {
        pushTextLines(paragraphs, fragment.text);
      } else if (fragment.kind === "preset" || fragment.kind === "crew" || fragment.kind === "child_thread") {
        const value = fragment.kind === "preset" ? fragment.presetId : fragment.kind === "crew" ? fragment.crewId : fragment.childThreadId;
        const key = `${fragment.kind}:${value}`;
        const accepted = acceptedMentions.get(key);
        if (accepted) {
          placedMentions.add(key);
          paragraphs.at(-1)!.push({
            type: "composerChip",
            attrs: {
              kind: fragment.kind,
              value,
              label: fragment.label || accepted.label,
              ...("meta" in fragment && fragment.meta && { meta: fragment.meta }),
              status: "active",
            },
          });
        } else {
          pushTextLines(paragraphs, `@${fragment.label || value}`);
        }
      } else if (fragment.kind === "target") {
        const value = executionTargetKey(fragment.target);
        const key = `target:${value}`;
        const accepted = acceptedMentions.get(key);
        if (accepted) {
          placedMentions.add(key);
          paragraphs.at(-1)!.push({
            type: "composerChip",
            attrs: {
              kind: "target",
              value,
              target: JSON.stringify(fragment.target),
              label: fragment.label || accepted.label,
              ...(fragment.meta && { meta: fragment.meta }),
              status: "active",
            },
          });
        } else {
          pushTextLines(paragraphs, `@${fragment.label || value}`);
        }
      } else if (fragment.kind === "thread") {
        if (acceptedThreadIds.has(fragment.threadId)) {
          placedThreads.add(fragment.threadId);
          paragraphs.at(-1)!.push({
            type: "composerChip",
            attrs: { kind: "thread", value: fragment.threadId, label: fragment.label || fragment.threadId },
          });
        } else {
          pushTextLines(paragraphs, threadMarkdown({ threadId: fragment.threadId, title: fragment.label || fragment.threadId }));
        }
      } else if (fragment.kind === "file") {
        paragraphs.at(-1)!.push({
          type: "composerChip",
          attrs: { kind: "file", value: fragment.path, label: fragment.label },
        });
      } else if (fragment.kind === "skill") {
        paragraphs.at(-1)!.push({
          type: "composerChip",
          attrs: { kind: "skill", value: fragment.name, label: fragment.name, ...(fragment.path && { skillPath: fragment.path }) },
        });
      }
    }
    const missingPrefix: JSONContent[] = [];
    for (const [key, meta] of acceptedMentions) {
      if (!placedMentions.has(key)) {
        missingPrefix.push(
          { type: "composerChip", attrs: { kind: meta.kind, value: meta.value, ...(meta.target && { target: meta.target }), label: meta.label, status: "active" } },
          { type: "text", text: " " },
        );
      }
    }
    for (const threadId of acceptedThreadIds) {
      if (!placedThreads.has(threadId)) {
        missingPrefix.push(
          { type: "composerChip", attrs: { kind: "thread", value: threadId, label: threadId } },
          { type: "text", text: " " },
        );
      }
    }
    prependPrefixNodes(paragraphs, missingPrefix);
    return { type: "doc", content: paragraphs.map(content => ({ type: "paragraph", content })) };
  }

  // Legacy data fallback (no structured fragments): never guess when a label or link is ambiguous.
  const parsedPromptFragments = parseThreadPaste(undefined, prompt);
  const threadCounts = new Map<string, number>();
  for (const fragment of parsedPromptFragments) {
    if (fragment.kind === "thread" && acceptedThreadIds.has(fragment.threadId)) {
      threadCounts.set(fragment.threadId, (threadCounts.get(fragment.threadId) ?? 0) + 1);
    }
  }
  const unambiguousThreadIds = new Set(
    Array.from(acceptedThreadIds).filter(id => threadCounts.get(id) === 1),
  );

  const mentionList = [...acceptedMentions.values()];
  const labelCounts = new Map<string, number>();
  for (const m of mentionList) labelCounts.set(m.label, (labelCounts.get(m.label) ?? 0) + 1);
  const unambiguousMentions: typeof mentionList = [];
  const ambiguousMentions: typeof mentionList = [];
  for (const m of mentionList) {
    const token = `@${m.label}`;
    const hasDuplicateLabel = (labelCounts.get(m.label) ?? 0) > 1;
    const hasOverlappingLabel = mentionList.some(other => {
      if (other.key === m.key) return false;
      const otherToken = `@${other.label}`;
      return otherToken.includes(token) || token.includes(otherToken);
    });
    const plainTextHits = parsedPromptFragments.reduce((sum, fragment) => (
      fragment.kind === "text" ? sum + findMentionTokenMatches(fragment.text, token, "mention").length : sum
    ), 0);
    if (!hasDuplicateLabel && !hasOverlappingLabel && plainTextHits === 1) {
      unambiguousMentions.push(m);
    } else {
      ambiguousMentions.push(m);
    }
  }

  const remainingInlineMentions = [...unambiguousMentions];
  const paragraphs: JSONContent[][] = prompt.split("\n").map(line => {
    const lineNodes: JSONContent[] = [];
    for (const fragment of parseThreadPaste(undefined, line)) {
      if (fragment.kind === "text") {
        let rest = fragment.text;
        while (rest.length > 0 && remainingInlineMentions.length > 0) {
          let earliestIdx = -1;
          let matchedToken = "";
          let matchedPos = -1;
          for (let i = 0; i < remainingInlineMentions.length; i++) {
            const m = remainingInlineMentions[i]!;
            const token = `@${m.label}`;
            const idx = findMentionTokenMatches(rest, token, "mention")[0] ?? -1;
            if (idx >= 0 && (earliestIdx === -1 || idx < earliestIdx)) {
              earliestIdx = idx;
              matchedToken = token;
              matchedPos = i;
            }
          }
          if (earliestIdx === -1) break;
          if (earliestIdx > 0) lineNodes.push({ type: "text", text: rest.slice(0, earliestIdx) });
          const [matched] = remainingInlineMentions.splice(matchedPos, 1);
          lineNodes.push({ type: "composerChip", attrs: { kind: matched!.kind, value: matched!.value, ...(matched!.target && { target: matched!.target }), label: matched!.label, status: "active" } });
          rest = rest.slice(earliestIdx + matchedToken.length);
        }
        if (rest) lineNodes.push({ type: "text", text: rest });
      } else if (!unambiguousThreadIds.has(fragment.threadId)) {
        lineNodes.push({ type: "text", text: threadMarkdown(fragment) });
      } else {
        lineNodes.push({ type: "composerChip", attrs: { kind: "thread", value: fragment.threadId, label: fragment.title } });
      }
    }
    return lineNodes;
  });

  const prefix: JSONContent[] = [
    ...ambiguousMentions,
    ...remainingInlineMentions,
  ].flatMap(m => [
    { type: "composerChip", attrs: { kind: m.kind, value: m.value, ...(m.target && { target: m.target }), label: m.label, status: "active" } },
    { type: "text", text: " " },
  ]);
  for (const threadId of acceptedThreadIds) {
    if (!unambiguousThreadIds.has(threadId)) {
      prefix.push(
        { type: "composerChip", attrs: { kind: "thread", value: threadId, label: threadId } },
        { type: "text", text: " " },
      );
    }
  }
  prependPrefixNodes(paragraphs, prefix);
  return { type: "doc", content: paragraphs.map(content => ({ type: "paragraph", content })) };
}
