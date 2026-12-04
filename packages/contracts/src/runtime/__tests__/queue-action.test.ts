import { threadChangesPageSchema } from "../thread-read.ts";
import { expect, it } from "vitest";
import { queueActionSchema, resumeResultSchema } from "../thread-contract.ts";

it("accepts editable input fields and only nonnegative integral queue positions", () => {
  const edit = { kind: "edit", prompt: "next", attachments: [{ id: "file", kind: "file", source: "pasted-text", name: "paste.txt", mimeType: "text/plain", sizeBytes: 8, sha256: "0".repeat(64) }], policy: { runtimeMode: "read-only" } };
  expect(queueActionSchema.parse(edit)).toEqual(edit);
  for (const position of [-1, 0.5]) expect(queueActionSchema.safeParse({ kind: "reorder", position }).success).toBe(false);
  for (const kind of ["cancel", "promote_to_steer"]) expect(queueActionSchema.parse({ kind })).toEqual({ kind });
});

it("distinguishes released input, new continuation, refusal, and command conflict", () => {
  for (const kind of ["manual_resume", "resumed_queue"]) {
    expect(resumeResultSchema.safeParse({ kind, inputId: "i" }).success).toBe(true);
    expect(resumeResultSchema.safeParse({ kind }).success).toBe(false);
  }
  expect(resumeResultSchema.safeParse({ kind: "blocked", reason: "busy" }).success).toBe(true);
  expect(resumeResultSchema.safeParse({ kind: "commandConflict" }).success).toBe(true);
  expect(resumeResultSchema.safeParse({ kind: "blocked", reason: "command_conflict" }).success).toBe(false);
});

it("exposes only causal metadata for timeline anchors", () => {
  const at = "2026-12-02T00:00:00Z";
  const item = { seq: 1, kind: "tool_call", refId: "tool", startedAt: at };
  const change = { kind: "timelineItemRecorded", runId: "run", item };
  const event = { threadId: "thread", seq: 5, at, change };
  expect(threadChangesPageSchema.parse({ resyncRequired: false, nextAfterSeq: 5,
    events: [{ ...event, change: { ...change, item: { ...item, output: "private" } } }] }))
    .toEqual({ resyncRequired: false, nextAfterSeq: 5, events: [event] });
});
