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
  const label = title.replace(/[\r\n]+/g, " ").replace(/[!-/:-@\[-`{-~]/g, "\\$&");
  return "[" + label + "](" + encodeThreadLink(threadId) + ")";
}

type Fragment = { kind: "text"; text: string } | { kind: "thread"; title: string; threadId: string };

export function parseThreadPaste(mime: string | undefined, text: string): Fragment[] {
  if (mime) {
    try {
      const parsed = threadClipboardSchema.safeParse(JSON.parse(mime));
      if (parsed.success) return parsed.data.records;
    } catch { /* Fall through to the portable clipboard representation. */ }
  }
  const fragments: Fragment[] = [];
  const links = /\[((?:\\.|[^\[\]\\\r\n])*)\]\((workloom-thread:\/\/v1\/[^\s)]*)\)|(?<![\w:/])(workloom-thread:\/\/v1\/[^\s]+)/gu;
  let offset = 0;
  for (const match of text.matchAll(links)) {
    const threadId = decodeThreadLink(match[2] ?? match[3]!);
    if (!threadId) continue;
    if (match.index > offset) fragments.push({ kind: "text", text: text.slice(offset, match.index) });
    fragments.push({ kind: "thread", threadId, title: match[1]?.replace(/\\(.)/g, "$1") ?? threadId });
    offset = match.index + match[0].length;
  }
  if (offset < text.length) fragments.push({ kind: "text", text: text.slice(offset) });
  return fragments;
}
