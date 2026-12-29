import {
  serializePromptFragments,
  summarizePromptFragmentsTitle,
  type PromptFragment,
} from "./prompt-fragments.ts";
import { delegationModeSchema } from "./delegation.ts";
import type { DomainId } from "../shared/primitives.ts";
import { queueStateSchema, queuePauseReasonSchema } from "./thread-input.ts";
import { z } from "zod";

export type ThreadId = DomainId<"ThreadId">;

export const DEFAULT_THREAD_TITLE = "新对话";

function firstLineTitle(excerpt: string): string {
  const line = excerpt.split(/\r\n?|\n|\u2028|\u2029/).map(part => part.trim()).find(Boolean);
  return line ? [...line.replace(/\s+/g, " ")].slice(0, 80).join("").trimEnd() : DEFAULT_THREAD_TITLE;
}

/** Raw first-line excerpt with portable thread links replaced by labels (preserves leading tokens). */
export function deriveRawThreadTitle(prompt: string, fragments?: readonly PromptFragment[]): string {
  // Display the copied label, not the portable link. Typed text is not a grant.
  const excerpt = fragments?.some(part => part.kind === "thread")
    ? serializePromptFragments(fragments.map(part => part.kind === "thread" ? { kind: "text", text: part.label } : part))
    : prompt;
  return firstLineTitle(excerpt);
}

export function deriveThreadTitle(
  prompt: string,
  fragments?: readonly PromptFragment[],
  options?: { readonly formatMore?: (name: string, remaining: number) => string },
): string {
  if (fragments?.length && serializePromptFragments(fragments) === prompt) {
    const summary = summarizePromptFragmentsTitle(fragments, options?.formatMore);
    if (summary) return firstLineTitle(summary);
  }
  return deriveRawThreadTitle(prompt, fragments);
}

const threadFields = {
  queueState: queueStateSchema,
  queuePauseReason: queuePauseReasonSchema,
  id: z.string(),
  title: z.string().min(1),
  // Historical threadUpdated events predate archiving; current Host summaries always include this field.
  archivedAt: z.iso.datetime({ offset: true }).nullable().exactOptional(),
  runtimeMode: delegationModeSchema.exactOptional(),
  canFollowUp: z.boolean().exactOptional(),
  collaborationEnabled: z.boolean().exactOptional(),
  readOnly: z.boolean().exactOptional(),
  parentThreadId: z.string().nullable().exactOptional(),
  settledAt: z.iso.datetime({ offset: true }).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
};

export const threadSchema = z.union([
  z.object({ ...threadFields, projectId: z.null(), worktreeId: z.null() }),
  z.object({ ...threadFields, projectId: z.string(), worktreeId: z.string().nullable() }),
]);
