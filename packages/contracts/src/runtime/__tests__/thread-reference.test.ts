import { expect, it } from "vitest";
import { decodeThreadLink, encodeThreadLink, parseThreadPaste, threadClipboardSchema, threadMarkdown } from "../thread-reference.ts";
import { sendCommandBodySchema } from "../send-command.ts";

it.each(["t-replay", "T-REPLAY", ".", "..", "a/b?#(%2F)", " 中文 😀 ", "x".repeat(1024)])("round trips opaque ID %s", id => {
  const link = encodeThreadLink(id);
  expect(link.slice("workloom-thread://v1/".length)).not.toMatch(/[()/?#]/);
  expect(decodeThreadLink(link)).toBe(id);
});
it.each(["", "bad%", "%FF", "a/b", "a?b", "a#b", "a(b)", "a\n"])("rejects invalid segment %j", segment => {
  expect(decodeThreadLink("workloom-thread://v1/" + segment)).toBeNull();
});
it("keeps surrounding text and only upgrades recognized clipboard fragments", () => {
  const record = { kind: "thread", threadId: "T/%2f", title: "a[b]\\*", projectId: null };
  const link = threadMarkdown(record);
  const mime = { version: 1, records: [record] };
  expect(parseThreadPaste(JSON.stringify(mime), "ignored")).toEqual([record]);
  expect(threadClipboardSchema.safeParse({ ...mime, records: [{ ...record, path: "/secret" }] }).success).toBe(false);
  for (const invalid of [undefined, "{", JSON.stringify({ ...mime, version: 2 })]) {
    expect(parseThreadPaste(invalid, "前 " + link + " 后")).toEqual([
      { kind: "text", text: "前 " }, { kind: "thread", title: record.title, threadId: record.threadId }, { kind: "text", text: " 后" },
    ]);
  }
  expect(parseThreadPaste(undefined, encodeThreadLink(record.threadId))).toMatchObject([{ threadId: record.threadId }]);
  for (const text of ["javascript:x", "file:///tmp", "data:,x", "workloom-thread://v2/t", "WORKLOOM-thread://v1/T"]) {
    expect(parseThreadPaste(undefined, text)).toEqual([{ kind: "text", text }]);
  }
});
it("does not promote prompt links or allow metadata in reference identities", () => {
  const body = { commandId: "old", prompt: encodeThreadLink("source") };
  expect(sendCommandBodySchema.parse(body)).toEqual(body);
  const reference = { kind: "thread", threadId: "x" };
  expect(sendCommandBodySchema.parse({ ...body, references: [reference] }).references).toEqual([reference]);
  expect(sendCommandBodySchema.safeParse({ ...body, references: [{ kind: "thread", threadId: "x", title: "fake" }] }).success).toBe(false);
});

it("rejects an empty thread ID during encoding", () => {
  expect(() => encodeThreadLink("")).toThrow("Empty thread ID");
});
