import { z } from "zod";
import type { DeepReadonly } from "../shared/primitives.ts";

export const CITATION_VERSION = 1 as const;
const id = z.string().regex(/\S/);
const sourceFields = { threadId: id, inputId: id, representationVersion: z.int().positive() };

// inputId is the actual input for a question, and the root input for an answer.
export const citationSourceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...sourceFields, kind: z.literal("user") }),
  z.strictObject({
    ...sourceFields, kind: z.literal("assistant"), messageId: id, revision: z.int().positive(),
    identity: z.enum(["stable", "weak"]),
  }),
]);
export type CitationSource = DeepReadonly<z.infer<typeof citationSourceSchema>>;

const anchor = z.strictObject({
  start: z.int().nonnegative(), end: z.int().positive(),
  before: z.string().max(64), after: z.string().max(64),
});
export type CitationAnchor = DeepReadonly<z.infer<typeof anchor>>;

export const citationFragmentSchema = z.strictObject({
  kind: z.literal("citation"), id, source: citationSourceSchema,
  excerpt: z.string().regex(/\S/), anchor, note: z.string().regex(/\S/).exactOptional(),
}).refine(({ anchor, excerpt }) => anchor.end - anchor.start === excerpt.length, {
  path: ["anchor"], message: "Citation range must match the excerpt's UTF-16 length",
});
export type CitationFragment = DeepReadonly<z.infer<typeof citationFragmentSchema>>;

/** V1 uses the exact visible-message source string: stored user prompt or recorded assistant Markdown. */
export function captureCitationAnchor(body: string, start: number, end: number): CitationAnchor | null {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > body.length ||
      !body.slice(start, end).trim() || !utf16Boundary(body, start) || !utf16Boundary(body, end)) return null;
  return { start, end, before: body.slice(Math.max(0, start - 64), start), after: body.slice(end, end + 64) };
}

function utf16Boundary(body: string, offset: number): boolean {
  const left = body.charCodeAt(offset - 1);
  const right = body.charCodeAt(offset);
  return !(left >= 0xd800 && left <= 0xdbff && right >= 0xdc00 && right <= 0xdfff);
}

export type CitationLocation = { readonly kind: "located"; readonly start: number; readonly end: number }
  | { readonly kind: "unavailable" | "weak_identity" | "not_found" | "ambiguous" };

export function resolveCitationAnchor(
  fragment: CitationFragment, current: CitationSource | undefined, body: string,
): CitationLocation {
  const { source, excerpt, anchor } = fragment;
  if (source.kind === "assistant" && source.identity === "weak") return { kind: "weak_identity" };
  if (!current || source.threadId !== current.threadId || source.inputId !== current.inputId || source.kind !== current.kind)
    return { kind: "unavailable" };
  if (source.kind === "assistant" && current.kind === "assistant") {
    if (source.messageId !== current.messageId) return { kind: "unavailable" };
    if (current.identity === "weak") return { kind: "weak_identity" };
  }
  if (source.representationVersion === current.representationVersion &&
      (source.kind === "user" || (current.kind === "assistant" && source.revision === current.revision)) &&
      body.slice(anchor.start, anchor.end) === excerpt &&
      utf16Boundary(body, anchor.start) && utf16Boundary(body, anchor.end))
    return { kind: "located", start: anchor.start, end: anchor.end };

  let start: number | undefined;
  for (let index = body.indexOf(excerpt); index >= 0; index = body.indexOf(excerpt, index + 1)) {
    const end = index + excerpt.length;
    if (body.slice(Math.max(0, index - anchor.before.length), index) !== anchor.before ||
        body.slice(end, end + anchor.after.length) !== anchor.after ||
        !utf16Boundary(body, index) || !utf16Boundary(body, end)) continue;
    if (start !== undefined) return { kind: "ambiguous" };
    start = index;
  }
  return start === undefined ? { kind: "not_found" } : { kind: "located", start, end: start + excerpt.length };
}
