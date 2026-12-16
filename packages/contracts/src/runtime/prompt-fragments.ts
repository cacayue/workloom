import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";
import type { ExecutionMentionRef } from "./execution-presets.ts";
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

function executionKey(ref: ExecutionMentionRef): string {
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
