import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import type { ExecutionMentionMarkerEntry, ExecutionMentionRef } from "./execution-presets.ts";
import { scanThreadLinks, threadMarkdown } from "./thread-reference.ts";

const nonBlank = z.string().regex(/\S/);

export function formatFileMentionToken(filePath: string): string {
  return /\s/.test(filePath) ? `@"${filePath}"` : `@${filePath}`;
}

export const promptFragmentSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("text"), text: z.string() }),
  z.strictObject({ kind: z.literal("preset"), presetId: nonBlank, label: z.string(), meta: z.string().exactOptional() }),
  z.strictObject({ kind: z.literal("crew"), crewId: nonBlank, label: z.string() }),
  z.strictObject({ kind: z.literal("child_thread"), childThreadId: nonBlank, label: z.string(), meta: z.string().exactOptional() }),
  z.strictObject({ kind: z.literal("thread"), threadId: nonBlank, label: z.string() }),
  z.strictObject({ kind: z.literal("file"), path: nonBlank, label: z.string() }),
  z.strictObject({ kind: z.literal("skill"), name: nonBlank, path: z.string().exactOptional() }),
]);
export type PromptFragment = DeepReadonly<z.infer<typeof promptFragmentSchema>>;
export const promptFragmentsSchema = z.array(promptFragmentSchema).max(2048);

export function serializePromptFragments(fragments: readonly PromptFragment[]): string {
  return fragments.map(fragment => {
    switch (fragment.kind) {
      case "text":
        return fragment.text;
      case "preset":
        return `@${fragment.label || fragment.presetId}`;
      case "crew":
        return `@${fragment.label || fragment.crewId}`;
      case "child_thread":
        return `@${fragment.label || fragment.childThreadId}`;
      case "thread":
        return threadMarkdown({ threadId: fragment.threadId, title: fragment.label || fragment.threadId });
      case "file":
        return formatFileMentionToken(fragment.path);
      case "skill":
        return `$${fragment.name}`;
    }
  }).join("");
}

export function extractThreadRefsFromFragments(fragments: readonly PromptFragment[]): { kind: "thread"; threadId: string }[] {
  const ids = new Set<string>();
  for (const fragment of fragments) {
    if (fragment.kind === "thread") ids.add(fragment.threadId);
  }
  return Array.from(ids, threadId => ({ kind: "thread" as const, threadId }));
}

export function extractExecutionRefsFromFragments(fragments: readonly PromptFragment[]): ExecutionMentionRef[] {
  const refs: ExecutionMentionRef[] = [];
  const seen = new Set<string>();
  for (const fragment of fragments) {
    if (fragment.kind === "preset") {
      const key = `preset:${fragment.presetId}`;
      if (!seen.has(key)) {
        seen.add(key);
        refs.push({ kind: "preset", presetId: fragment.presetId });
      }
    } else if (fragment.kind === "crew") {
      const key = `crew:${fragment.crewId}`;
      if (!seen.has(key)) {
        seen.add(key);
        refs.push({ kind: "crew", crewId: fragment.crewId });
      }
    } else if (fragment.kind === "child_thread") {
      const key = `child_thread:${fragment.childThreadId}`;
      if (!seen.has(key)) {
        seen.add(key);
        refs.push({ kind: "child_thread", childThreadId: fragment.childThreadId });
      }
    }
  }
  return refs;
}

export function toExecutionMentionRef(entry: ExecutionMentionMarkerEntry): ExecutionMentionRef {
  switch (entry.kind) {
    case "preset":
      return { kind: "preset", presetId: entry.presetId };
    case "crew":
      return { kind: "crew", crewId: entry.crewId };
    case "child_thread":
      return { kind: "child_thread", childThreadId: entry.childThreadId };
  }
}

function executionKey(ref: ExecutionMentionRef | ExecutionMentionMarkerEntry): string {
  switch (ref.kind) {
    case "preset":
      return `preset:${ref.presetId}`;
    case "crew":
      return `crew:${ref.crewId}`;
    case "child_thread":
      return `child_thread:${ref.childThreadId}`;
  }
}

function sameKeySet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) return false;
  for (const key of left) {
    if (!right.has(key)) return false;
  }
  return true;
}

export function validatePromptFragmentsConsistency(input: {
  readonly prompt: string | undefined;
  readonly promptFragments?: readonly PromptFragment[] | undefined;
  readonly references?: readonly { readonly threadId: string }[] | undefined;
  readonly executionMentions?: readonly ExecutionMentionRef[] | undefined;
  readonly checkReferences?: boolean;
  readonly checkExecutionMentions?: boolean;
}): string | null {
  if (input.promptFragments === undefined) return null;
  if (input.promptFragments.length > 0) {
    if (input.prompt === undefined || serializePromptFragments(input.promptFragments) !== input.prompt) {
      return "promptFragments must serialize to the exact prompt text";
    }
  }
  if (input.checkReferences) {
    const fragmentThreads = new Set(extractThreadRefsFromFragments(input.promptFragments).map(ref => ref.threadId));
    const expectedThreads = new Set((input.references ?? []).map(ref => ref.threadId));
    if (!sameKeySet(fragmentThreads, expectedThreads)) {
      return "promptFragments thread references must match references";
    }
  }
  if (input.checkExecutionMentions) {
    const fragmentMentions = new Set(extractExecutionRefsFromFragments(input.promptFragments).map(executionKey));
    const expectedMentions = new Set((input.executionMentions ?? []).map(executionKey));
    if (!sameKeySet(fragmentMentions, expectedMentions)) {
      return "promptFragments execution mentions must match executionMentions";
    }
  }
  return null;
}

const ASCII_IDENT_BEFORE = /[A-Za-z0-9_.-]/;
const ASCII_IDENT_AFTER = /[A-Za-z0-9_-]/;
const FILE_IDENT_AFTER = /[A-Za-z0-9_/-]/;

function isTokenBoundary(
  haystack: string,
  start: number,
  length: number,
  prefix: string,
  kind: "file" | "skill" | "mention",
): boolean {
  if (start > 0) {
    const prev = haystack[start - 1]!;
    if (prev === prefix || ASCII_IDENT_BEFORE.test(prev)) return false;
  }
  const end = start + length;
  if (end < haystack.length) {
    const next = haystack[end]!;
    if (kind === "file") {
      if (FILE_IDENT_AFTER.test(next)) return false;
      if (next === "." && end + 1 < haystack.length && ASCII_IDENT_AFTER.test(haystack[end + 1]!)) return false;
    } else if (ASCII_IDENT_AFTER.test(next)) {
      return false;
    }
  }
  return true;
}

/** Finds non-overlapping boundary-aware start indices of a mention/file/skill token. */
export function findMentionTokenMatches(
  haystack: string,
  token: string,
  kind: "file" | "skill" | "mention" = "mention",
): number[] {
  if (!token) return [];
  const matches: number[] = [];
  const prefix = token[0]!;
  let offset = 0;
  while (offset <= haystack.length - token.length) {
    const idx = haystack.indexOf(token, offset);
    if (idx === -1) break;
    if (isTokenBoundary(haystack, idx, token.length, prefix, kind)) {
      matches.push(idx);
      offset = idx + token.length;
    } else {
      offset = idx + 1;
    }
  }
  return matches;
}

function pushCoalescedFragment(target: PromptFragment[], fragment: PromptFragment): void {
  if (fragment.kind === "text") {
    if (!fragment.text) return;
    const prev = target.at(-1);
    if (prev?.kind === "text") {
      target[target.length - 1] = { kind: "text", text: prev.text + fragment.text };
    } else {
      target.push(fragment);
    }
    return;
  }
  target.push(fragment);
}

function entryToFragment(entry: ExecutionMentionMarkerEntry, label: string): PromptFragment {
  switch (entry.kind) {
    case "preset":
      return { kind: "preset", presetId: entry.presetId, label };
    case "crew":
      return { kind: "crew", crewId: entry.crewId, label };
    case "child_thread":
      return { kind: "child_thread", childThreadId: entry.childThreadId, label };
  }
}

function spliceThreadLinksFromText(
  text: string,
  targetThreadIds: ReadonlySet<string>,
  counts: Map<string, number>,
): { readonly ok: boolean; readonly parts: readonly ({ kind: "text"; text: string } | { kind: "thread"; fragment: PromptFragment })[] } {
  const parts: ({ kind: "text"; text: string } | { kind: "thread"; fragment: PromptFragment })[] = [];
  let cursor = 0;
  for (const link of scanThreadLinks(text)) {
    if (!targetThreadIds.has(link.threadId)) continue;
    counts.set(link.threadId, (counts.get(link.threadId) ?? 0) + 1);
    const label = link.title || link.threadId;
    if (threadMarkdown({ threadId: link.threadId, title: label }) !== link.raw) {
      return { ok: false, parts: [] };
    }
    if (link.start > cursor) parts.push({ kind: "text", text: text.slice(cursor, link.start) });
    parts.push({ kind: "thread", fragment: { kind: "thread", threadId: link.threadId, label } });
    cursor = link.end;
  }
  if (cursor < text.length) parts.push({ kind: "text", text: text.slice(cursor) });
  return { ok: true, parts };
}

type TokenCandidate =
  | { readonly token: string; readonly matchKind: "mention"; readonly required: true; readonly fragment: PromptFragment }
  | { readonly token: string; readonly matchKind: "file" | "skill"; readonly required: false; readonly fragment: PromptFragment };

function spliceTokensInTextSegments(
  segments: readonly ({ kind: "text"; text: string } | { kind: "thread"; fragment: PromptFragment })[],
  candidates: readonly TokenCandidate[],
): PromptFragment[] | null {
  const activeCandidates: TokenCandidate[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i]!;
    const hitCount = segments.reduce((sum, seg) => (
      seg.kind === "text" ? sum + findMentionTokenMatches(seg.text, candidate.token, candidate.matchKind).length : sum
    ), 0);
    if (candidate.required) {
      if (hitCount !== 1) return null;
      activeCandidates.push(candidate);
    } else if (hitCount > 1) {
      return null;
    } else if (hitCount === 1) {
      activeCandidates.push(candidate);
    }
  }
  for (let i = 0; i < activeCandidates.length; i++) {
    for (let j = i + 1; j < activeCandidates.length; j++) {
      const a = activeCandidates[i]!.token;
      const b = activeCandidates[j]!.token;
      if (a === b || a.includes(b) || b.includes(a)) return null;
    }
  }
  const result: PromptFragment[] = [];
  for (const seg of segments) {
    if (seg.kind === "thread") {
      pushCoalescedFragment(result, seg.fragment);
      continue;
    }
    const placements: { start: number; end: number; fragment: PromptFragment }[] = [];
    for (const candidate of activeCandidates) {
      for (const start of findMentionTokenMatches(seg.text, candidate.token, candidate.matchKind)) {
        placements.push({ start, end: start + candidate.token.length, fragment: candidate.fragment });
      }
    }
    placements.sort((a, b) => a.start - b.start);
    let cursor = 0;
    for (const p of placements) {
      if (p.start < cursor) return null;
      if (p.start > cursor) pushCoalescedFragment(result, { kind: "text", text: seg.text.slice(cursor, p.start) });
      pushCoalescedFragment(result, p.fragment);
      cursor = p.end;
    }
    if (cursor < seg.text.length) pushCoalescedFragment(result, { kind: "text", text: seg.text.slice(cursor) });
  }
  return result;
}

export interface ReconcilePartialEditInput {
  readonly oldPrompt: string;
  readonly oldReferences: readonly { readonly kind: "thread"; readonly threadId: string }[];
  readonly oldMentions: readonly ExecutionMentionMarkerEntry[];
  readonly oldFragments: readonly PromptFragment[] | undefined;
  readonly nextPrompt: string;
  readonly nextReferences: readonly { readonly kind: "thread"; readonly threadId: string }[];
  readonly nextMentions: readonly ExecutionMentionMarkerEntry[];
}

export type ReconcilePartialEditResult =
  | { readonly kind: "keep"; readonly fragments: readonly PromptFragment[] | undefined }
  | { readonly kind: "update"; readonly fragments: readonly PromptFragment[] }
  | { readonly kind: "conflict"; readonly reason: string };

/** Reconciles structured promptFragments on a partial queue edit without guessing or rewriting prompt text. */
export function reconcilePromptFragmentsForPartialEdit(input: ReconcilePartialEditInput): ReconcilePartialEditResult {
  const validOldFragments =
    input.oldFragments?.length &&
    validatePromptFragmentsConsistency({
      prompt: input.oldPrompt,
      promptFragments: input.oldFragments,
      references: input.oldReferences,
      executionMentions: input.oldMentions.map(toExecutionMentionRef),
      checkReferences: true,
      checkExecutionMentions: true,
    }) === null
      ? input.oldFragments
      : undefined;

  const oldLabelByKey = new Map<string, string>();
  for (const frag of validOldFragments ?? []) {
    if (frag.kind === "preset" || frag.kind === "crew" || frag.kind === "child_thread") {
      if (frag.label) oldLabelByKey.set(executionKey(frag), frag.label);
    }
  }
  for (const m of input.oldMentions) {
    const key = executionKey(m);
    if (m.label && !oldLabelByKey.has(key)) oldLabelByKey.set(key, m.label);
  }

  const nextMentionByKey = new Map<string, ExecutionMentionMarkerEntry>();
  for (const m of input.nextMentions) {
    const key = executionKey(m);
    if (nextMentionByKey.has(key)) continue;
    const label = m.label || oldLabelByKey.get(key);
    nextMentionByKey.set(key, label ? { ...m, label } : m);
  }
  const nextMentionList = [...nextMentionByKey.values()];

  const oldThreadIds = new Set(input.oldReferences.map(ref => ref.threadId));
  const newThreadIds = new Set(input.nextReferences.map(ref => ref.threadId));
  const oldMentionKeys = new Set(input.oldMentions.map(executionKey));
  const newMentionKeys = new Set(nextMentionByKey.keys());

  const finalize = (fragments: PromptFragment[]): ReconcilePartialEditResult => {
    const normalized = fragments.some(f => f.kind !== "text") ? fragments : [];
    const issue = validatePromptFragmentsConsistency({
      prompt: input.nextPrompt,
      promptFragments: normalized,
      references: input.nextReferences,
      executionMentions: nextMentionList.map(toExecutionMentionRef),
      checkReferences: true,
      checkExecutionMentions: true,
    });
    return issue ? { kind: "conflict", reason: issue } : { kind: "update", fragments: normalized };
  };

  if (input.nextPrompt === input.oldPrompt && sameKeySet(oldThreadIds, newThreadIds) && sameKeySet(oldMentionKeys, newMentionKeys)) {
    return { kind: "keep", fragments: validOldFragments };
  }

  if (input.nextPrompt === input.oldPrompt && validOldFragments) {
    const addedThreadIds = new Set([...newThreadIds].filter(id => !oldThreadIds.has(id)));
    const removedMentionKeys = [...oldMentionKeys].filter(key => !newMentionKeys.has(key));
    const addedMentions = nextMentionList.filter(m => !oldMentionKeys.has(executionKey(m)));
    const replacementByRemovedKey = new Map<string, ExecutionMentionMarkerEntry>();

    if (addedMentions.length > 0) {
      const removedByToken = new Map<string, string[]>();
      for (const key of removedMentionKeys) {
        const tokens = new Set(
          validOldFragments
            .filter(f => (f.kind === "preset" || f.kind === "crew" || f.kind === "child_thread") && executionKey(f) === key)
            .map(f => serializePromptFragments([f])),
        );
        if (tokens.size !== 1) return { kind: "conflict", reason: "Ambiguous removed mention token" };
        const token = [...tokens][0]!;
        const list = removedByToken.get(token);
        if (list) list.push(key);
        else removedByToken.set(token, [key]);
      }
      const addedByToken = new Map<string, ExecutionMentionMarkerEntry[]>();
      for (const entry of addedMentions) {
        if (!entry.label) return { kind: "conflict", reason: "Missing label for added execution mention" };
        const token = `@${entry.label}`;
        const list = addedByToken.get(token);
        if (list) list.push(entry);
        else addedByToken.set(token, [entry]);
      }
      for (const [token, addedList] of addedByToken) {
        const removedList = removedByToken.get(token) ?? [];
        if (addedList.length !== 1 || removedList.length !== 1) {
          return { kind: "conflict", reason: "Cannot unambiguously map added execution mention without promptFragments" };
        }
        replacementByRemovedKey.set(removedList[0]!, addedList[0]!);
      }
    }

    const addedThreadCounts = new Map<string, number>();
    const transformed: PromptFragment[] = [];
    for (const frag of validOldFragments) {
      if (frag.kind === "text") {
        if (addedThreadIds.size === 0) {
          pushCoalescedFragment(transformed, frag);
        } else {
          const spliced = spliceThreadLinksFromText(frag.text, addedThreadIds, addedThreadCounts);
          if (!spliced.ok) return { kind: "conflict", reason: "Non-canonical added thread link" };
          for (const part of spliced.parts) {
            pushCoalescedFragment(transformed, part.kind === "thread" ? part.fragment : { kind: "text", text: part.text });
          }
        }
      } else if (frag.kind === "thread") {
        if (newThreadIds.has(frag.threadId)) {
          pushCoalescedFragment(transformed, frag);
        } else {
          pushCoalescedFragment(transformed, { kind: "text", text: serializePromptFragments([frag]) });
        }
      } else if (frag.kind === "preset" || frag.kind === "crew" || frag.kind === "child_thread") {
        const key = executionKey(frag);
        if (nextMentionByKey.has(key)) {
          pushCoalescedFragment(transformed, frag);
        } else if (replacementByRemovedKey.has(key)) {
          const rep = replacementByRemovedKey.get(key)!;
          pushCoalescedFragment(transformed, entryToFragment(rep, rep.label!));
        } else {
          pushCoalescedFragment(transformed, { kind: "text", text: serializePromptFragments([frag]) });
        }
      } else {
        pushCoalescedFragment(transformed, frag);
      }
    }
    for (const id of addedThreadIds) {
      if (addedThreadCounts.get(id) !== 1) {
        return { kind: "conflict", reason: "Cannot unambiguously map added thread reference without promptFragments" };
      }
    }
    return finalize(transformed);
  }

  // Reconstruct unambiguously from nextPrompt when prompt changed or no valid old fragments exist.
  const mediaChips = new Map<string, Extract<PromptFragment, { kind: "file" | "skill" }>>();
  for (const frag of validOldFragments ?? []) {
    if (frag.kind === "file") {
      mediaChips.set(`file:${formatFileMentionToken(frag.path)}`, frag);
    } else if (frag.kind === "skill") {
      mediaChips.set(`skill:$${frag.name}`, frag);
    }
  }

  if (newThreadIds.size === 0 && nextMentionList.length === 0 && mediaChips.size === 0) {
    return { kind: "update", fragments: [] };
  }

  for (const m of nextMentionList) {
    if (!m.label) return { kind: "conflict", reason: "Missing label for execution mention" };
  }

  const threadCounts = new Map<string, number>();
  const spliced = spliceThreadLinksFromText(input.nextPrompt, newThreadIds, threadCounts);
  if (!spliced.ok) return { kind: "conflict", reason: "Non-canonical thread reference link" };
  for (const id of newThreadIds) {
    if (threadCounts.get(id) !== 1) {
      return { kind: "conflict", reason: "Cannot unambiguously locate thread reference in prompt" };
    }
  }

  const candidates: TokenCandidate[] = [
    ...nextMentionList.map(m => ({
      token: `@${m.label!}`,
      matchKind: "mention" as const,
      required: true as const,
      fragment: entryToFragment(m, m.label!),
    })),
    ...[...mediaChips.values()].map(frag => ({
      token: frag.kind === "file" ? formatFileMentionToken(frag.path) : `$${frag.name}`,
      matchKind: frag.kind,
      required: false as const,
      fragment: frag,
    })),
  ];

  const reconstructed = spliceTokensInTextSegments(spliced.parts, candidates);
  if (!reconstructed) {
    return { kind: "conflict", reason: "Cannot unambiguously locate mentions or chips in prompt without promptFragments" };
  }
  return finalize(reconstructed);
}
