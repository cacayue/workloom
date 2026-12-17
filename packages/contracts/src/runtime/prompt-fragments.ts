import { z } from "zod";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { executionTargetKey, type ExecutionMentionMarkerEntry, type ExecutionMentionRef } from "./execution-presets.ts";
import { threadMarkdown } from "./thread-reference.ts";

const nonBlank = z.string().regex(/\S/);

export function formatFileMentionToken(filePath: string): string {
  return /\s/.test(filePath) ? `@"${filePath}"` : `@${filePath}`;
}

export const promptFragmentSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("text"), text: z.string() }),
  z.strictObject({ kind: z.literal("preset"), presetId: nonBlank, label: z.string(), meta: z.string().exactOptional() }),
  z.strictObject({ kind: z.literal("crew"), crewId: nonBlank, label: z.string() }),
  z.strictObject({ kind: z.literal("child_thread"), childThreadId: nonBlank, label: z.string(), meta: z.string().exactOptional() }),
  z.strictObject({ kind: z.literal("target"), target: modelSelectionSchema, label: z.string(), meta: z.string().exactOptional() }),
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
      case "target":
        return `@${fragment.label || `${fragment.target.instanceId}/${fragment.target.model}`}`;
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
    } else if (fragment.kind === "target") {
      const key = `target:${executionTargetKey(fragment.target)}`;
      if (!seen.has(key)) {
        seen.add(key);
        refs.push({ kind: "target", target: fragment.target });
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
    case "target":
      return { kind: "target", target: entry.target };
  }
}

export function executionMentionKey(ref: ExecutionMentionRef | ExecutionMentionMarkerEntry): string {
  switch (ref.kind) {
    case "preset":
      return `preset:${ref.presetId}`;
    case "crew":
      return `crew:${ref.crewId}`;
    case "child_thread":
      return `child_thread:${ref.childThreadId}`;
    case "target":
      return `target:${executionTargetKey(ref.target)}`;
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
    const fragmentMentions = new Set(extractExecutionRefsFromFragments(input.promptFragments).map(executionMentionKey));
    const expectedMentions = new Set((input.executionMentions ?? []).map(executionMentionKey));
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
    } else if (ASCII_IDENT_AFTER.test(next)) {
      return false;
    }
  }
  return true;
}

/** Legacy fallback token finder used when reconstructing pre-fragment queued inputs. */
export function findMentionTokenMatches(
  haystack: string,
  token: string,
  kind: "file" | "skill" | "mention",
): number[] {
  if (!token) return [];
  const prefix = token[0]!;
  const hits: number[] = [];
  let cursor = 0;
  while (cursor <= haystack.length - token.length) {
    const idx = haystack.indexOf(token, cursor);
    if (idx < 0) break;
    if (isTokenBoundary(haystack, idx, token.length, prefix, kind)) {
      hits.push(idx);
      cursor = idx + token.length;
    } else {
      cursor = idx + 1;
    }
  }
  return hits;
}
