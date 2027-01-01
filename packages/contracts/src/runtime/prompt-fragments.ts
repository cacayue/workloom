import { z } from "zod";
import { modelSelectionSchema } from "../provider/model-selection.ts";
import type { DeepReadonly } from "../shared/primitives.ts";
import { executionTargetKey, type ExecutionMentionMarkerEntry, type ExecutionMentionRef } from "./execution-presets.ts";
import { citationFragmentSchema, type CitationFragment } from "./citation.ts";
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
  citationFragmentSchema,
]);
export type PromptFragment = DeepReadonly<z.infer<typeof promptFragmentSchema>>;
export const promptFragmentsSchema = z.array(promptFragmentSchema).max(2048);

export function serializePromptFragments(fragments: readonly PromptFragment[]): string {
  return withCitationBoundaries(fragments, fragments.map(serializeFragment)).join("");
}

function serializeFragment(fragment: PromptFragment): string {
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
    case "citation":
      return formatCitationText(fragment);
  }
}

function formatCitationText(fragment: CitationFragment): string {
  const quote = fragment.excerpt.split(/\r\n?|\n/).map(line => `> ${line}`).join("\n");
  return fragment.note === undefined ? quote : `${quote}\n\n批注：${fragment.note}`;
}

function withCitationBoundaries(fragments: readonly PromptFragment[], parts: string[]): string[] {
  let previous = -1;
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index]!;
    if (!part) continue;
    if (previous !== -1 && (fragments[previous]!.kind === "citation" || fragments[index]!.kind === "citation")) {
      const trailing = parts[previous]!.match(/\n*$/)![0].length;
      const leading = part.match(/^\n*/)![0].length;
      if (trailing + leading < 2) parts[index] = "\n".repeat(2 - trailing - leading) + part;
    }
    previous = index;
  }
  return parts;
}

/** Render citations as inert text for legacy clients and cross-thread projections. */
export function projectCitationFragments(fragments: readonly PromptFragment[]): readonly PromptFragment[] {
  if (!fragments.some(fragment => fragment.kind === "citation")) return fragments;
  const tokens = fragments.map(serializeFragment);
  const projected: PromptFragment[] = [];
  withCitationBoundaries(fragments, [...tokens]).forEach((text, index) => {
    const fragment = fragments[index]!;
    if (fragment.kind === "citation") {
      projected.push({ kind: "text", text });
      return;
    }
    const prefix = text.slice(0, text.length - tokens[index]!.length);
    if (prefix) {
      const previous = projected.at(-1);
      // A boundary before a non-citation can only follow a projected citation.
      if (previous?.kind === "text") projected[projected.length - 1] = { kind: "text", text: previous.text + prefix };
    }
    projected.push(fragment);
  });
  return projected;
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
  const citationIds = new Set<string>();
  for (const fragment of input.promptFragments) {
    if (fragment.kind !== "citation") continue;
    if (citationIds.has(fragment.id)) return "Citation IDs must be unique within the prompt";
    citationIds.add(fragment.id);
  }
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

type NonTextPromptFragment = Exclude<PromptFragment, { readonly kind: "text" }>;

function splitPathParts(rawPath: string): { clean: string; parts: string[]; isDir: boolean } {
  const isDir = rawPath.endsWith("/");
  const clean = isDir ? rawPath.replace(/\/+$/, "") : rawPath;
  const parts = clean.split("/").filter(Boolean);
  return { clean, parts, isDir };
}

export function shortestUniqueSuffixes(paths: readonly string[]): Map<string, string> {
  const result = new Map<string, string>();
  const unique = Array.from(new Set(paths));
  const parsed = unique.map(raw => ({ raw, ...splitPathParts(raw) }));
  const groups = new Map<string, typeof parsed>();

  for (const item of parsed) {
    const base = item.parts.at(-1) ?? item.raw;
    const list = groups.get(base);
    if (list) list.push(item);
    else groups.set(base, [item]);
  }

  for (const [base, items] of groups) {
    if (items.length === 1) {
      result.set(items[0]!.raw, base);
      continue;
    }
    for (const item of items) {
      let depth = 1;
      let candidate = base;
      while (depth < item.parts.length) {
        candidate = item.parts.slice(-depth).join("/");
        const collision = items.some(
          other => other.raw !== item.raw && other.parts.slice(-depth).join("/") === candidate,
        );
        if (!collision) break;
        depth += 1;
      }
      if (depth >= item.parts.length) {
        candidate = item.parts.length > 0 ? item.parts.join("/") : item.raw;
      }
      result.set(item.raw, candidate);
    }
  }
  return result;
}

function fallbackFileLabel(path: string): string {
  const clean = path.endsWith("/") ? path.replace(/\/+$/, "") : path;
  return clean.split("/").filter(Boolean).at(-1) || path;
}

function recordedBaseLabel(part: NonTextPromptFragment): string {
  switch (part.kind) {
    case "citation":
      return formatCitationText(part);
    case "file":
      return part.label || fallbackFileLabel(part.path);
    case "skill":
      return part.name;
    case "target":
      return part.label || `${part.target.instanceId} / ${part.target.model}`;
    case "preset":
    case "crew":
    case "child_thread":
    case "thread":
      return part.label;
  }
}

/** Disambiguate colliding recorded file labels strictly from this message's own paths. */
export function computeRecordedFileLabels(parts: readonly PromptFragment[]): Map<string, string> {
  const pathsByLabel = new Map<string, Set<string>>();
  for (const part of parts) {
    if (part.kind !== "file") continue;
    const label = recordedBaseLabel(part);
    const set = pathsByLabel.get(label) ?? new Set<string>();
    set.add(part.path);
    pathsByLabel.set(label, set);
  }
  const result = new Map<string, string>();
  for (const [label, paths] of pathsByLabel) {
    if (paths.size <= 1) {
      for (const path of paths) result.set(path, label);
      continue;
    }
    const suffixes = shortestUniqueSuffixes(Array.from(paths));
    for (const path of paths) {
      result.set(path, suffixes.get(path) ?? label);
    }
  }
  return result;
}

export function formatPromptFragmentLabel(
  part: PromptFragment,
  fileLabels?: ReadonlyMap<string, string>,
): string {
  if (part.kind === "text") return part.text;
  if (part.kind === "citation") return formatCitationText(part);
  if (part.kind === "skill") return `$${part.name}`;
  if (part.kind === "file") return fileLabels?.get(part.path) ?? recordedBaseLabel(part);
  if (part.kind === "thread") return part.label;
  const base = recordedBaseLabel(part);
  return base ? `@${base}` : "";
}

function formatPromptFragmentSummaryName(
  part: NonTextPromptFragment,
  fileLabels?: ReadonlyMap<string, string>,
): string {
  if (part.kind === "skill") return `$${part.name}`;
  if (part.kind === "file") return fileLabels?.get(part.path) ?? recordedBaseLabel(part);
  return recordedBaseLabel(part);
}

/** Readable plain-text projection in inline order with no internal IDs or portable links. */
export function formatPromptFragmentsText(parts: readonly PromptFragment[]): string {
  const fileLabels = computeRecordedFileLabels(parts);
  return withCitationBoundaries(parts, parts.map(part => formatPromptFragmentLabel(part, fileLabels))).join("");
}

/** Derive a readable title excerpt from structured fragments, omitting leading refs when prose exists. */
export function summarizePromptFragmentsTitle(
  parts: readonly PromptFragment[],
  formatMore: (name: string, remaining: number) => string = (name, remaining) => `${name} +${remaining}`,
): string | undefined {
  const refs = parts.filter((part): part is NonTextPromptFragment => part.kind !== "text");
  const first = refs[0];
  if (!first) return undefined;
  const fileLabels = computeRecordedFileLabels(parts);
  const start = parts.findIndex(part => part.kind === "text" && part.text.trim());
  const summary = start < 0 ? "" : parts.slice(start).map(part =>
    part.kind === "text" ? part.text : formatPromptFragmentSummaryName(part, fileLabels),
  ).join("").trim();
  if (summary) return summary;
  const name = formatPromptFragmentSummaryName(first, fileLabels);
  if (!name) return undefined;
  return refs.length > 1 ? formatMore(name, refs.length - 1) : name;
}
