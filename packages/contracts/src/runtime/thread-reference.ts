import { z } from "zod";

const prefix = "workloom-thread://v1/";
export const THREAD_CONTEXT_MIME = "application/x-workloom-context";

const identity = z.strictObject({ kind: z.literal("thread"), threadId: z.string().min(1) });
export const threadReferencesSchema = z.array(identity);
export const threadClipboardSchema = z.strictObject({
  version: z.literal(1),
  records: z.array(identity.extend({ title: z.string(), projectId: z.string().nullable() })).min(1),
});

export const threadReferenceResultSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("unavailable") }),
  z.strictObject({
    status: z.enum(["active", "settled", "archived"]),
    threadId: z.string().min(1),
    title: z.string(),
    projectName: z.string().nullable().exactOptional(),
    grantedAt: z.string().exactOptional(),
    messages: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string() })).exactOptional(),
  }),
]);
export type ThreadReferenceResult = z.infer<typeof threadReferenceResultSchema>;

export function encodeThreadLink(threadId: string) {
  if (!threadId) throw new TypeError("Empty thread ID");
  return prefix + encodeURIComponent(threadId).replaceAll("(", "%28").replaceAll(")", "%29");
}

// Never pass an opaque ID through URL path normalization (including "." and "..").
export function decodeThreadLink(link: string) {
  if (!link.startsWith(prefix)) return null;
  const segment = link.slice(prefix.length);
  if (!segment || /[^a-zA-Z0-9_.!~*'%-]/.test(segment)) return null;
  try { return decodeURIComponent(segment); } catch { return null; }
}

export function threadMarkdown({ title, threadId }: { title: string; threadId: string }) {
  const label = title.replace(/[\r\n]+/g, " ").replace(/[!-/:-@[-`{-~]/g, "\\$&");
  return "[" + label + "](" + encodeThreadLink(threadId) + ")";
}

type Fragment = { kind: "text"; text: string } | { kind: "thread"; title: string; threadId: string };

interface ThreadLinkMatch {
  readonly start: number;
  readonly end: number;
  readonly raw: string;
  readonly threadId: string;
  readonly title: string;
}

function scanThreadLinks(text: string): ThreadLinkMatch[] {
  const links = /\[((?:\\.|[^[\]\\\r\n])*)\]\((workloom-thread:\/\/v1\/[^\s)]*)\)|(?<![\w:/])(workloom-thread:\/\/v1\/[^\s]+)/gu;
  const matches: ThreadLinkMatch[] = [];
  for (const match of text.matchAll(links)) {
    const threadId = decodeThreadLink(match[2] ?? match[3]!);
    if (!threadId) continue;
    matches.push({
      start: match.index,
      end: match.index + match[0].length,
      raw: match[0],
      threadId,
      title: match[1]?.replace(/\\(.)/g, "$1") ?? threadId,
    });
  }
  return matches;
}

export function parseThreadPaste(mime: string | undefined, text: string): Fragment[] {
  if (mime) {
    try {
      const parsed = threadClipboardSchema.safeParse(JSON.parse(mime));
      if (parsed.success) return parsed.data.records;
    } catch { /* Fall through to the portable clipboard representation. */ }
  }
  const fragments: Fragment[] = [];
  let offset = 0;
  for (const match of scanThreadLinks(text)) {
    if (match.start > offset) fragments.push({ kind: "text", text: text.slice(offset, match.start) });
    fragments.push({ kind: "thread", threadId: match.threadId, title: match.title });
    offset = match.end;
  }
  if (offset < text.length) fragments.push({ kind: "text", text: text.slice(offset) });
  return fragments;
}
